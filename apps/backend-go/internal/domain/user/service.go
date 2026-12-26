package user

import (
	"context"
	"crypto/subtle"
	"errors"
	"fmt"
	"log/slog"
	"net/mail"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/lib/pq"

	"codeberg.org/gmhafiz/go8/config"
	"codeberg.org/gmhafiz/go8/internal/domain/email"
	"codeberg.org/gmhafiz/go8/internal/middleware"
	"codeberg.org/gmhafiz/go8/internal/utility/security"
)

var (
	ErrInvalidCredentials  = errors.New("incorrect email or password")
	ErrInactiveUser        = errors.New("inactive user")
	ErrForbidden           = errors.New("the user doesn't have enough privileges")
	ErrInvalidPassword     = errors.New("password must be between 8 and 128 characters")
	ErrInvalidEmail        = errors.New("invalid email address")
	ErrSamePassword        = errors.New("new password cannot be the same as the current one")
	ErrSuperuserSelfDelete = errors.New("super users are not allowed to delete themselves")
	ErrInvalidResetToken   = errors.New("invalid or expired password reset token")
	ErrNotLocalUser        = errors.New("account uses external sign-in and has no local password")
)

// MediaCleaner deletes stored media files belonging to a user before user deletion.
type MediaCleaner interface {
	DeleteAllByOwner(ctx context.Context, ownerID uuid.UUID) error
}

type Service struct {
	repo          Repository
	refreshRepo   RefreshTokenRepository
	confirmRepo   ConfirmationTokenRepository
	identityRepo  IdentityRepository
	oauthRegistry *OAuthRegistry
	oauthStates   OAuthStateStore
	denylist      middleware.TokenDenylist
	cooldown      CooldownStore
	cfg           config.Auth
	mailer        email.Sender
	mediaCleaner  MediaCleaner
}

func NewService(repo Repository, cfg config.Auth, mailer email.Sender, cleaners ...MediaCleaner) *Service {
	var mc MediaCleaner
	if len(cleaners) > 0 {
		mc = cleaners[0]
	}
	return &Service{
		repo:         repo,
		cfg:          cfg,
		mailer:       mailer,
		mediaCleaner: mc,
	}
}

// WithRefreshTokens attaches a RefreshTokenRepository to enable opaque refresh token issuance, rotation, and revocation.
func (s *Service) WithRefreshTokens(repo RefreshTokenRepository) *Service {
	s.refreshRepo = repo
	return s
}

// WithConfirmationTokens attaches a ConfirmationTokenRepository to enable email verification flows.
func (s *Service) WithConfirmationTokens(repo ConfirmationTokenRepository) *Service {
	s.confirmRepo = repo
	return s
}

// WithIdentityRepository attaches an IdentityRepository for external OAuth2/OIDC account links.
func (s *Service) WithIdentityRepository(repo IdentityRepository) *Service {
	s.identityRepo = repo
	return s
}

// WithOAuth attaches an OAuthRegistry and OAuthStateStore for multi-provider OAuth2+PKCE login.
func (s *Service) WithOAuth(registry *OAuthRegistry, states OAuthStateStore) *Service {
	s.oauthRegistry = registry
	s.oauthStates = states
	return s
}

// WithTokenDenylist attaches a TokenDenylist for immediate access JWT revocation on logout/password change.
func (s *Service) WithTokenDenylist(denylist middleware.TokenDenylist) *Service {
	s.denylist = denylist
	return s
}

// WithCooldownStore attaches a CooldownStore for per-account password-reset debounce.
func (s *Service) WithCooldownStore(store CooldownStore) *Service {
	s.cooldown = store
	return s
}

func (s *Service) defaultScopes() pq.StringArray {
	if len(s.cfg.DefaultScopes) > 0 {
		out := make(pq.StringArray, len(s.cfg.DefaultScopes))
		copy(out, s.cfg.DefaultScopes)
		return out
	}
	return pq.StringArray{"app"}
}

func (s *Service) confirmationTTL() time.Duration {
	if s.cfg.ConfirmationTokenExpire > 0 {
		return s.cfg.ConfirmationTokenExpire
	}
	return 24 * time.Hour
}

func (s *Service) issueTokens(ctx context.Context, u *User) (*Token, error) {
	now := time.Now().UTC()
	_ = s.repo.UpdateLastAuthenticatedAt(ctx, u.ID, now)

	tokenStr, err := security.CreateToken(
		u.ID.String(),
		security.TokenTypeAccess,
		s.cfg.SecretKey,
		s.cfg.AccessTokenExpire,
	)
	if err != nil {
		return nil, err
	}

	var refreshPlain string
	if s.refreshRepo != nil {
		plain, hash, err := security.GenerateOpaqueToken()
		if err != nil {
			return nil, err
		}
		if err := s.refreshRepo.Create(ctx, &RefreshToken{
			ID:        uuid.New(),
			UserID:    u.ID,
			TokenHash: hash,
			FamilyID:  uuid.New(),
			ExpiresAt: now.Add(s.refreshTTL()),
			CreatedAt: now,
		}); err != nil {
			return nil, err
		}
		refreshPlain = plain
	}

	return &Token{
		AccessToken:  tokenStr,
		RefreshToken: refreshPlain,
		TokenType:    "bearer",
	}, nil
}

func (s *Service) refreshTTL() time.Duration {
	if s.cfg.RefreshTokenExpire > 0 {
		return s.cfg.RefreshTokenExpire
	}
	return 7 * 24 * time.Hour
}

func validateEmail(raw string) (string, error) {
	trimmed := strings.TrimSpace(strings.ToLower(raw))
	if len(trimmed) == 0 || len(trimmed) > 255 {
		return "", ErrInvalidEmail
	}
	addr, err := mail.ParseAddress(trimmed)
	if err != nil || !strings.EqualFold(addr.Address, trimmed) {
		return "", ErrInvalidEmail
	}
	return trimmed, nil
}

func validatePassword(password string) error {
	if len(password) < 8 || len(password) > 128 {
		return ErrInvalidPassword
	}
	return nil
}

// Login authenticates by email & password, upgrades legacy bcrypt hashes, and returns a Bearer JWT.
func (s *Service) Login(ctx context.Context, emailAddr, password string) (*Token, error) {
	u, err := s.repo.GetByEmail(ctx, emailAddr)
	if err != nil || u.HashedPassword == "" {
		security.VerifyDummy(password)
		return nil, ErrInvalidCredentials
	}

	valid, upgraded, err := security.VerifyAndUpdatePassword(password, u.HashedPassword)
	if err != nil || !valid {
		return nil, ErrInvalidCredentials
	}
	if upgraded != "" {
		_ = s.repo.UpdatePasswordHash(ctx, u.ID, upgraded)
	}
	if !u.IsActive {
		return nil, ErrInactiveUser
	}

	return s.issueTokens(ctx, u)
}

// Refresh validates an opaque refresh token, detects reuse attacks (revoking the entire family),
// rotates the token, and returns a new short-lived access token + fresh refresh token.
func (s *Service) Refresh(ctx context.Context, rawRefreshToken string) (*Token, error) {
	if s.refreshRepo == nil {
		return nil, ErrInvalidRefreshToken
	}
	raw := strings.TrimSpace(rawRefreshToken)
	if raw == "" {
		return nil, ErrInvalidRefreshToken
	}

	hash := security.HashOpaqueToken(raw)
	rec, err := s.refreshRepo.GetByHash(ctx, hash)
	if err != nil {
		return nil, ErrInvalidRefreshToken
	}

	// Reuse detection: a previously revoked/rotated token was replayed -> revoke entire family.
	if rec.RevokedAt != nil {
		slog.WarnContext(ctx, "refresh_token_reuse_detected",
			"user_id", rec.UserID.String(),
			"family_id", rec.FamilyID.String(),
		)
		_ = s.refreshRepo.RevokeFamily(ctx, rec.FamilyID)
		return nil, ErrInvalidRefreshToken
	}

	now := time.Now().UTC()
	if now.After(rec.ExpiresAt) {
		_ = s.refreshRepo.RevokeByHash(ctx, hash)
		return nil, ErrInvalidRefreshToken
	}

	u, err := s.repo.GetByID(ctx, rec.UserID)
	if err != nil {
		return nil, ErrInvalidRefreshToken
	}
	if !u.IsActive {
		_ = s.refreshRepo.RevokeAllByUser(ctx, u.ID)
		return nil, ErrInactiveUser
	}

	nextPlain, nextHash, err := security.GenerateOpaqueToken()
	if err != nil {
		return nil, err
	}
	nextRec := &RefreshToken{
		ID:        uuid.New(),
		UserID:    u.ID,
		TokenHash: nextHash,
		FamilyID:  rec.FamilyID,
		ExpiresAt: now.Add(s.refreshTTL()),
		CreatedAt: now,
	}
	if err := s.refreshRepo.Rotate(ctx, rec.ID, nextHash, nextRec); err != nil {
		if errors.Is(err, ErrInvalidRefreshToken) {
			_ = s.refreshRepo.RevokeFamily(ctx, rec.FamilyID)
		}
		return nil, err
	}

	accessTok, err := security.CreateToken(
		u.ID.String(),
		security.TokenTypeAccess,
		s.cfg.SecretKey,
		s.cfg.AccessTokenExpire,
	)
	if err != nil {
		return nil, err
	}
	return &Token{
		AccessToken:  accessTok,
		RefreshToken: nextPlain,
		TokenType:    "bearer",
	}, nil
}

// Logout revokes the active access JWT (via denylist) and the supplied refresh token
// (or all refresh tokens for the authenticated user if none is provided).
func (s *Service) Logout(ctx context.Context, actor *middleware.AuthUser, rawRefreshToken string) error {
	if s.denylist != nil && actor != nil && actor.TokenJTI != "" {
		_ = s.denylist.Revoke(ctx, actor.TokenJTI, actor.TokenExp)
	}
	if s.refreshRepo == nil {
		return nil
	}
	if raw := strings.TrimSpace(rawRefreshToken); raw != "" {
		return s.refreshRepo.RevokeByHash(ctx, security.HashOpaqueToken(raw))
	}
	if actor != nil {
		return s.refreshRepo.RevokeAllByUser(ctx, actor.ID)
	}
	return nil
}

// RecoverPassword dispatches a single-use password reset email if the user exists.
// Always returns nil for unknown emails or debounced requests to prevent account enumeration.
func (s *Service) RecoverPassword(ctx context.Context, rawEmail string) error {
	u, err := s.repo.GetByEmail(ctx, rawEmail)
	if err != nil || !u.IsActive || u.HashedPassword == "" {
		return nil
	}
	if s.mailer == nil || !s.mailer.Enabled() {
		return nil
	}
	if s.cooldown != nil && s.cfg.PasswordResetDebounce > 0 {
		allowed, err := s.cooldown.Acquire(ctx, "pwdreset:"+u.ID.String(), s.cfg.PasswordResetDebounce)
		if err == nil && !allowed {
			return nil
		}
	}

	resetToken, err := security.CreatePasswordResetToken(
		u.Email,
		u.HashedPassword,
		s.cfg.SecretKey,
		s.cfg.PasswordResetTokenExpire,
	)
	if err != nil {
		return err
	}
	validHours := int(s.cfg.PasswordResetTokenExpire.Hours())
	if validHours < 1 {
		validHours = 1
	}
	msg, err := s.mailer.BuildResetPasswordEmail(u.Email, u.Email, resetToken, validHours)
	if err != nil {
		return err
	}
	s.mailer.SendAsync(u.Email, msg)
	return nil
}

// RecoverPasswordHTML returns rendered reset email HTML (superuser preview endpoint).
func (s *Service) RecoverPasswordHTML(ctx context.Context, rawEmail string) (email.Message, error) {
	u, err := s.repo.GetByEmail(ctx, rawEmail)
	if err != nil {
		return email.Message{}, ErrNotFound
	}
	if s.mailer == nil {
		return email.Message{}, errors.New("email service unavailable")
	}
	resetToken, err := security.CreatePasswordResetToken(
		u.Email,
		u.HashedPassword,
		s.cfg.SecretKey,
		s.cfg.PasswordResetTokenExpire,
	)
	if err != nil {
		return email.Message{}, err
	}
	validHours := int(s.cfg.PasswordResetTokenExpire.Hours())
	if validHours < 1 {
		validHours = 1
	}
	return s.mailer.BuildResetPasswordEmail(u.Email, u.Email, resetToken, validHours)
}

// ResetPassword validates a single-use password_reset JWT and updates the user's password.
func (s *Service) ResetPassword(ctx context.Context, req ResetPasswordRequest) error {
	if err := validatePassword(req.NewPassword); err != nil {
		return err
	}
	claims, err := security.VerifyToken(req.Token, security.TokenTypePasswordReset, s.cfg.SecretKey)
	if err != nil {
		return ErrInvalidResetToken
	}

	u, err := s.repo.GetByEmail(ctx, claims.Sub)
	if err != nil {
		return ErrNotFound
	}
	if !u.IsActive {
		return ErrInactiveUser
	}

	// Single-use check: verify token fingerprint matches current password hash.
	if claims.Pwf != "" {
		expectedPwf := security.PasswordFingerprint(u.HashedPassword)
		if subtle.ConstantTimeCompare([]byte(claims.Pwf), []byte(expectedPwf)) != 1 {
			return ErrInvalidResetToken
		}
	}

	hashed, err := security.HashPassword(req.NewPassword)
	if err != nil {
		return err
	}
	if err := s.repo.UpdatePasswordHash(ctx, u.ID, hashed); err != nil {
		return err
	}
	if s.refreshRepo != nil {
		_ = s.refreshRepo.RevokeAllByUser(ctx, u.ID)
	}
	return nil
}

// Signup creates a standard non-superuser account. When RequireEmailVerification is enabled,
// the account starts inactive until verified via VerifyEmail.
func (s *Service) Signup(ctx context.Context, req RegisterRequest) (*UserPublic, error) {
	emailAddr, err := validateEmail(req.Email)
	if err != nil {
		return nil, err
	}
	if err := validatePassword(req.Password); err != nil {
		return nil, err
	}
	hashed, err := security.HashPassword(req.Password)
	if err != nil {
		return nil, err
	}
	isActive := !s.cfg.RequireEmailVerification
	created, err := s.repo.Create(ctx, &User{
		ID:             uuid.New(),
		Email:          emailAddr,
		FullName:       req.FullName,
		HashedPassword: hashed,
		IsActive:       isActive,
		IsSuperuser:    false,
		Scopes:         s.defaultScopes(),
	})
	if err != nil {
		return nil, err
	}
	if s.cfg.RequireEmailVerification {
		_ = s.dispatchConfirmationEmail(ctx, created)
	}
	pub := ToPublic(created)
	return &pub, nil
}

func (s *Service) dispatchConfirmationEmail(ctx context.Context, u *User) error {
	if s.confirmRepo == nil {
		return nil
	}
	plain, hash, err := security.GenerateOpaqueToken()
	if err != nil {
		return err
	}
	ttl := s.confirmationTTL()
	now := time.Now().UTC()
	if err := s.confirmRepo.Create(ctx, &ConfirmationToken{
		ID:        uuid.New(),
		UserID:    u.ID,
		TokenHash: hash,
		ExpiresAt: now.Add(ttl),
		CreatedAt: now,
	}); err != nil {
		return err
	}
	if s.mailer != nil && s.mailer.Enabled() {
		validHours := int(ttl.Hours())
		if validHours < 1 {
			validHours = 1
		}
		if msg, err := s.mailer.BuildVerificationEmail(u.Email, u.Email, plain, validHours); err == nil {
			s.mailer.SendAsync(u.Email, msg)
		}
	}
	return nil
}

// VerifyEmail validates a single-use opaque confirmation token, activates/verifies the user,
// and returns fresh auth tokens.
func (s *Service) VerifyEmail(ctx context.Context, rawToken string) (*Token, error) {
	if s.confirmRepo == nil {
		return nil, ErrInvalidConfirmationToken
	}
	raw := strings.TrimSpace(rawToken)
	if raw == "" {
		return nil, ErrInvalidConfirmationToken
	}
	rec, err := s.confirmRepo.GetByHash(ctx, security.HashOpaqueToken(raw))
	if err != nil {
		return nil, ErrInvalidConfirmationToken
	}
	if rec.ConsumedAt != nil || time.Now().UTC().After(rec.ExpiresAt) {
		return nil, ErrInvalidConfirmationToken
	}
	if err := s.confirmRepo.Consume(ctx, rec.ID); err != nil {
		return nil, ErrInvalidConfirmationToken
	}
	if err := s.repo.MarkEmailVerified(ctx, rec.UserID, time.Now().UTC()); err != nil {
		return nil, err
	}
	u, err := s.repo.GetByID(ctx, rec.UserID)
	if err != nil {
		return nil, err
	}
	return s.issueTokens(ctx, u)
}

// ResendVerification issues a new confirmation email for unverified accounts, respecting debounce.
// Always returns nil for unknown or already-verified emails to prevent account enumeration.
func (s *Service) ResendVerification(ctx context.Context, rawEmail string) error {
	if s.confirmRepo == nil {
		return nil
	}
	u, err := s.repo.GetByEmail(ctx, rawEmail)
	if err != nil || u.EmailVerifiedAt != nil {
		return nil
	}
	if s.cfg.ConfirmationDebounce > 0 {
		recent, err := s.confirmRepo.HasRecent(ctx, u.ID, time.Now().UTC().Add(-s.cfg.ConfirmationDebounce))
		if err == nil && recent {
			return nil
		}
	}
	return s.dispatchConfirmationEmail(ctx, u)
}

// CreatePrivateUser creates a user directly (development-only endpoint for E2E tests).
func (s *Service) CreatePrivateUser(ctx context.Context, req PrivateCreateRequest) (*UserPublic, error) {
	emailAddr, err := validateEmail(req.Email)
	if err != nil {
		return nil, err
	}
	if err := validatePassword(req.Password); err != nil {
		return nil, err
	}
	hashed, err := security.HashPassword(req.Password)
	if err != nil {
		return nil, err
	}
	var fullName *string
	if trimmed := strings.TrimSpace(req.FullName); trimmed != "" {
		fullName = &trimmed
	}
	created, err := s.repo.Create(ctx, &User{
		ID:             uuid.New(),
		Email:          emailAddr,
		FullName:       fullName,
		HashedPassword: hashed,
		IsActive:       true,
		IsSuperuser:    false,
	})
	if err != nil {
		return nil, err
	}
	pub := ToPublic(created)
	return &pub, nil
}

// CreateUser allows a superuser to create a user and optionally send a welcome email (never plaintext password).
func (s *Service) CreateUser(ctx context.Context, req CreateRequest) (*UserPublic, error) {
	emailAddr, err := validateEmail(req.Email)
	if err != nil {
		return nil, err
	}
	if err := validatePassword(req.Password); err != nil {
		return nil, err
	}
	hashed, err := security.HashPassword(req.Password)
	if err != nil {
		return nil, err
	}
	isActive := true
	if req.IsActive != nil {
		isActive = *req.IsActive
	}
	isSuperuser := false
	if req.IsSuperuser != nil {
		isSuperuser = *req.IsSuperuser
	}
	scopes := s.defaultScopes()
	if len(req.Scopes) > 0 {
		scopes = pq.StringArray(req.Scopes)
	}
	created, err := s.repo.Create(ctx, &User{
		ID:             uuid.New(),
		Email:          emailAddr,
		FullName:       req.FullName,
		HashedPassword: hashed,
		IsActive:       isActive,
		IsSuperuser:    isSuperuser,
		Scopes:         scopes,
	})
	if err != nil {
		return nil, err
	}
	if s.mailer != nil && s.mailer.Enabled() {
		if msg, err := s.mailer.BuildNewAccountEmail(created.Email, created.Email); err == nil {
			s.mailer.SendAsync(created.Email, msg)
		}
	}
	pub := ToPublic(created)
	return &pub, nil
}

func (s *Service) GetByID(ctx context.Context, actor *middleware.AuthUser, targetID uuid.UUID) (*UserPublic, error) {
	if actor.ID != targetID && !actor.IsSuperuser {
		return nil, ErrForbidden
	}
	u, err := s.repo.GetByID(ctx, targetID)
	if err != nil {
		return nil, err
	}
	pub := ToPublic(u)
	return &pub, nil
}

func (s *Service) List(ctx context.Context, skip, limit int) (*UsersPublic, error) {
	users, count, err := s.repo.List(ctx, skip, limit)
	if err != nil {
		return nil, err
	}
	out := make([]UserPublic, 0, len(users))
	for _, u := range users {
		out = append(out, ToPublic(u))
	}
	return &UsersPublic{Data: out, Count: count}, nil
}

func (s *Service) UpdateMe(ctx context.Context, actor *middleware.AuthUser, req UpdateMeRequest) (*UserPublic, error) {
	u, err := s.repo.GetByID(ctx, actor.ID)
	if err != nil {
		return nil, err
	}
	if req.Email != nil {
		emailAddr, err := validateEmail(*req.Email)
		if err != nil {
			return nil, err
		}
		u.Email = emailAddr
	}
	if req.FullName != nil {
		u.FullName = req.FullName
	}
	updated, err := s.repo.Update(ctx, u)
	if err != nil {
		return nil, err
	}
	pub := ToPublic(updated)
	return &pub, nil
}

func (s *Service) UpdateMyPassword(ctx context.Context, actor *middleware.AuthUser, req UpdatePasswordRequest) error {
	if err := validatePassword(req.NewPassword); err != nil {
		return err
	}
	u, err := s.repo.GetByID(ctx, actor.ID)
	if err != nil {
		return err
	}
	if u.HashedPassword == "" {
		return ErrNotLocalUser
	}
	valid, _, err := security.VerifyAndUpdatePassword(req.CurrentPassword, u.HashedPassword)
	if err != nil || !valid {
		return fmt.Errorf("%w: incorrect current password", ErrInvalidCredentials)
	}
	if req.CurrentPassword == req.NewPassword {
		return ErrSamePassword
	}
	hashed, err := security.HashPassword(req.NewPassword)
	if err != nil {
		return err
	}
	if err := s.repo.UpdatePasswordHash(ctx, u.ID, hashed); err != nil {
		return err
	}
	_ = s.repo.UpdateLastAuthenticatedAt(ctx, u.ID, time.Now().UTC())
	if s.denylist != nil && actor.TokenJTI != "" {
		_ = s.denylist.Revoke(ctx, actor.TokenJTI, actor.TokenExp)
	}
	if s.refreshRepo != nil {
		_ = s.refreshRepo.RevokeAllByUser(ctx, u.ID)
	}
	return nil
}

func (s *Service) DeleteMe(ctx context.Context, actor *middleware.AuthUser) error {
	if actor.IsSuperuser {
		return ErrSuperuserSelfDelete
	}
	if s.refreshRepo != nil {
		_ = s.refreshRepo.RevokeAllByUser(ctx, actor.ID)
	}
	if s.mediaCleaner != nil {
		_ = s.mediaCleaner.DeleteAllByOwner(ctx, actor.ID)
	}
	return s.repo.Delete(ctx, actor.ID)
}

func (s *Service) UpdateUser(ctx context.Context, targetID uuid.UUID, req UpdateUserRequest) (*UserPublic, error) {
	u, err := s.repo.GetByID(ctx, targetID)
	if err != nil {
		return nil, err
	}
	if req.Email != nil {
		emailAddr, err := validateEmail(*req.Email)
		if err != nil {
			return nil, err
		}
		u.Email = emailAddr
	}
	if req.FullName != nil {
		u.FullName = req.FullName
	}
	if req.IsActive != nil {
		u.IsActive = *req.IsActive
	}
	if req.IsSuperuser != nil {
		u.IsSuperuser = *req.IsSuperuser
	}
	if len(req.Scopes) > 0 {
		u.Scopes = pq.StringArray(req.Scopes)
	}
	if req.Password != nil {
		if err := validatePassword(*req.Password); err != nil {
			return nil, err
		}
		hashed, err := security.HashPassword(*req.Password)
		if err != nil {
			return nil, err
		}
		u.HashedPassword = hashed
	}
	updated, err := s.repo.Update(ctx, u)
	if err != nil {
		return nil, err
	}
	if s.refreshRepo != nil && (req.Password != nil || (req.IsActive != nil && !*req.IsActive)) {
		_ = s.refreshRepo.RevokeAllByUser(ctx, u.ID)
	}
	pub := ToPublic(updated)
	return &pub, nil
}

func (s *Service) DeleteUser(ctx context.Context, actor *middleware.AuthUser, targetID uuid.UUID) error {
	if actor.ID == targetID {
		return ErrSuperuserSelfDelete
	}
	if s.refreshRepo != nil {
		_ = s.refreshRepo.RevokeAllByUser(ctx, targetID)
	}
	if s.mediaCleaner != nil {
		_ = s.mediaCleaner.DeleteAllByOwner(ctx, targetID)
	}
	return s.repo.Delete(ctx, targetID)
}
