package user

import (
	"context"
	"errors"
	"fmt"
	"net/mail"
	"strconv"
	"strings"

	"codeberg.org/gmhafiz/go8/config"
	"codeberg.org/gmhafiz/go8/internal/domain/email"
	"codeberg.org/gmhafiz/go8/internal/middleware"
	"codeberg.org/gmhafiz/go8/internal/utility/security"
)

var (
	ErrInvalidCredentials   = errors.New("incorrect email or password")
	ErrInactiveUser         = errors.New("inactive user")
	ErrForbidden            = errors.New("the user doesn't have enough privileges")
	ErrInvalidPassword      = errors.New("password must be between 8 and 128 characters")
	ErrInvalidEmail         = errors.New("invalid email address")
	ErrSamePassword         = errors.New("new password cannot be the same as the current one")
	ErrSuperuserSelfDelete  = errors.New("super users are not allowed to delete themselves")
	ErrInvalidResetToken    = errors.New("invalid or expired password reset token")
)

type Service struct {
	repo   Repository
	cfg    config.Auth
	mailer email.Sender
}

func NewService(repo Repository, cfg config.Auth, mailer email.Sender) *Service {
	return &Service{
		repo:   repo,
		cfg:    cfg,
		mailer: mailer,
	}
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
	if err != nil {
		// Constant-cost dummy check to mitigate user enumeration timing attacks.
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

	tokenStr, err := security.CreateToken(
		strconv.FormatUint(u.ID, 10),
		security.TokenTypeAccess,
		s.cfg.SecretKey,
		s.cfg.AccessTokenExpire,
	)
	if err != nil {
		return nil, err
	}
	return &Token{AccessToken: tokenStr, TokenType: "bearer"}, nil
}

// RecoverPassword dispatches a password reset email if the user exists.
// Always returns nil for unknown emails to prevent account enumeration.
func (s *Service) RecoverPassword(ctx context.Context, rawEmail string) error {
	u, err := s.repo.GetByEmail(ctx, rawEmail)
	if err != nil || !u.IsActive {
		return nil
	}
	if s.mailer == nil || !s.mailer.Enabled() {
		return nil
	}

	resetToken, err := security.CreateToken(
		u.Email,
		security.TokenTypePasswordReset,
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
	resetToken, err := security.CreateToken(
		u.Email,
		security.TokenTypePasswordReset,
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

// ResetPassword validates a password_reset JWT and updates the user's password.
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

	hashed, err := security.HashPassword(req.NewPassword)
	if err != nil {
		return err
	}
	return s.repo.UpdatePasswordHash(ctx, u.ID, hashed)
}

// Signup creates a standard active non-superuser account.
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
	created, err := s.repo.Create(ctx, &User{
		Email:          emailAddr,
		FullName:       req.FullName,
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

// CreateUser allows a superuser to create a user and optionally send a welcome email.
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
	created, err := s.repo.Create(ctx, &User{
		Email:          emailAddr,
		FullName:       req.FullName,
		HashedPassword: hashed,
		IsActive:       isActive,
		IsSuperuser:    isSuperuser,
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

func (s *Service) GetByID(ctx context.Context, actor *middleware.AuthUser, targetID uint64) (*UserPublic, error) {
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
	return s.repo.UpdatePasswordHash(ctx, u.ID, hashed)
}

func (s *Service) DeleteMe(ctx context.Context, actor *middleware.AuthUser) error {
	if actor.IsSuperuser {
		return ErrSuperuserSelfDelete
	}
	return s.repo.Delete(ctx, actor.ID)
}

func (s *Service) UpdateUser(ctx context.Context, targetID uint64, req UpdateUserRequest) (*UserPublic, error) {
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
	pub := ToPublic(updated)
	return &pub, nil
}

func (s *Service) DeleteUser(ctx context.Context, actor *middleware.AuthUser, targetID uint64) error {
	if actor.ID == targetID {
		return ErrSuperuserSelfDelete
	}
	return s.repo.Delete(ctx, targetID)
}
