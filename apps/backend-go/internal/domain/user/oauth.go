package user

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"

	"codeberg.org/gmhafiz/go8/config"
	"codeberg.org/gmhafiz/go8/internal/middleware"
	"codeberg.org/gmhafiz/go8/internal/utility/security"
)

var (
	ErrOAuthProviderNotConfigured = errors.New("oauth provider is not configured")
	ErrInvalidOAuthState          = errors.New("invalid or expired oauth state")
	ErrOAuthExchangeFailed        = errors.New("oauth token exchange failed")
	ErrOAuthEmailMissing          = errors.New("oauth provider did not return an email address")
)

// OAuthUserInfo is the normalized identity returned by an external OAuth2/OIDC provider.
type OAuthUserInfo struct {
	Provider       string
	ProviderUserID string
	Email          string
	EmailVerified  bool
	FullName       string
}

// OAuthProvider abstracts an OAuth2/OIDC identity provider (Google, GitHub, or custom).
type OAuthProvider interface {
	Name() string
	AuthCodeURL(state, codeChallenge, redirectURI string) string
	ExchangeAndFetchUser(ctx context.Context, code, codeVerifier, redirectURI string) (*OAuthUserInfo, error)
}

// OAuthState holds transient PKCE + CSRF state between /login and /callback.
type OAuthState struct {
	Provider     string    `json:"provider"`
	CodeVerifier string    `json:"code_verifier"`
	RedirectURI  string    `json:"redirect_uri"`
	ExpiresAt    time.Time `json:"expires_at"`
}

// OAuthStateStore persists single-use OAuth states (Redis or in-memory).
type OAuthStateStore interface {
	Save(ctx context.Context, state string, data OAuthState, ttl time.Duration) error
	Consume(ctx context.Context, state string) (*OAuthState, error)
}

// MemoryOAuthStateStore is a thread-safe in-memory OAuthStateStore.
type MemoryOAuthStateStore struct {
	mu     sync.Mutex
	states map[string]OAuthState
}

func NewMemoryOAuthStateStore() *MemoryOAuthStateStore {
	return &MemoryOAuthStateStore{states: make(map[string]OAuthState)}
}

func (m *MemoryOAuthStateStore) Save(_ context.Context, state string, data OAuthState, ttl time.Duration) error {
	now := time.Now().UTC()
	if data.ExpiresAt.IsZero() {
		data.ExpiresAt = now.Add(ttl)
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if len(m.states) > 10000 {
		for k, v := range m.states {
			if !v.ExpiresAt.After(now) {
				delete(m.states, k)
			}
		}
	}
	m.states[state] = data
	return nil
}

func (m *MemoryOAuthStateStore) Consume(_ context.Context, state string) (*OAuthState, error) {
	now := time.Now().UTC()
	m.mu.Lock()
	defer m.mu.Unlock()
	v, ok := m.states[state]
	if !ok {
		return nil, ErrInvalidOAuthState
	}
	delete(m.states, state)
	if !v.ExpiresAt.After(now) {
		return nil, ErrInvalidOAuthState
	}
	return &v, nil
}

// RedisOAuthStateStore stores single-use OAuth states in Redis via GetDel.
type RedisOAuthStateStore struct {
	client redis.Cmdable
	prefix string
}

func NewRedisOAuthStateStore(client redis.Cmdable, prefix string) *RedisOAuthStateStore {
	if prefix == "" {
		prefix = "auth:oauth_state:"
	}
	return &RedisOAuthStateStore{client: client, prefix: prefix}
}

func (r *RedisOAuthStateStore) Save(ctx context.Context, state string, data OAuthState, ttl time.Duration) error {
	if r.client == nil {
		return ErrInvalidOAuthState
	}
	raw, err := json.Marshal(data)
	if err != nil {
		return err
	}
	return r.client.Set(ctx, r.prefix+state, raw, ttl).Err()
}

func (r *RedisOAuthStateStore) Consume(ctx context.Context, state string) (*OAuthState, error) {
	if r.client == nil || state == "" {
		return nil, ErrInvalidOAuthState
	}
	raw, err := r.client.GetDel(ctx, r.prefix+state).Bytes()
	if err != nil {
		return nil, ErrInvalidOAuthState
	}
	var data OAuthState
	if err := json.Unmarshal(raw, &data); err != nil {
		return nil, ErrInvalidOAuthState
	}
	if !data.ExpiresAt.IsZero() && !data.ExpiresAt.After(time.Now().UTC()) {
		return nil, ErrInvalidOAuthState
	}
	return &data, nil
}

// OAuthRegistry holds configured external OAuth2/OIDC providers keyed by lowercase name.
type OAuthRegistry struct {
	providers map[string]OAuthProvider
}

func NewOAuthRegistry(providers ...OAuthProvider) *OAuthRegistry {
	reg := &OAuthRegistry{providers: make(map[string]OAuthProvider)}
	for _, p := range providers {
		if p != nil {
			reg.Register(p)
		}
	}
	return reg
}

// NewOAuthRegistryFromConfig initializes built-in providers (Google, GitHub) that have credentials configured.
func NewOAuthRegistryFromConfig(cfg config.Auth) *OAuthRegistry {
	reg := NewOAuthRegistry()
	if cfg.GoogleClientID != "" && cfg.GoogleClientSecret != "" {
		reg.Register(NewGoogleOAuthProvider(cfg.GoogleClientID, cfg.GoogleClientSecret))
	}
	if cfg.GitHubClientID != "" && cfg.GitHubClientSecret != "" {
		reg.Register(NewGitHubOAuthProvider(cfg.GitHubClientID, cfg.GitHubClientSecret))
	}
	return reg
}

func (r *OAuthRegistry) Register(p OAuthProvider) {
	if p == nil {
		return
	}
	r.providers[strings.ToLower(strings.TrimSpace(p.Name()))] = p
}

func (r *OAuthRegistry) Get(name string) (OAuthProvider, bool) {
	if r == nil {
		return nil, false
	}
	p, ok := r.providers[strings.ToLower(strings.TrimSpace(name))]
	return p, ok
}

func (r *OAuthRegistry) Names() []string {
	if r == nil || len(r.providers) == 0 {
		return []string{}
	}
	names := make([]string, 0, len(r.providers))
	for name := range r.providers {
		names = append(names, name)
	}
	sort.Strings(names)
	return names
}

// GenericOAuthProvider implements OAuth2 Authorization Code + PKCE (S256) for Google, GitHub,
// or any standard OIDC/OAuth2 provider. Endpoints are configurable for custom IdPs and tests.
type GenericOAuthProvider struct {
	ProviderName string
	ClientID     string
	ClientSecret string
	AuthURL      string
	TokenURL     string
	UserInfoURL  string
	Scopes       []string
	HTTPClient   *http.Client
	ParseUser    func(ctx context.Context, client *http.Client, accessToken string, rawBody []byte) (*OAuthUserInfo, error)
}

func NewGoogleOAuthProvider(clientID, clientSecret string) *GenericOAuthProvider {
	return &GenericOAuthProvider{
		ProviderName: "google",
		ClientID:     clientID,
		ClientSecret: clientSecret,
		AuthURL:      "https://accounts.google.com/o/oauth2/v2/auth",
		TokenURL:     "https://oauth2.googleapis.com/token",
		UserInfoURL:  "https://openidconnect.googleapis.com/v1/userinfo",
		Scopes:       []string{"openid", "email", "profile"},
		HTTPClient:   &http.Client{Timeout: 10 * time.Second},
		ParseUser: func(_ context.Context, _ *http.Client, _ string, raw []byte) (*OAuthUserInfo, error) {
			var payload struct {
				Sub           string `json:"sub"`
				Email         string `json:"email"`
				EmailVerified bool   `json:"email_verified"`
				Name          string `json:"name"`
			}
			if err := json.Unmarshal(raw, &payload); err != nil {
				return nil, fmt.Errorf("decode google userinfo: %w", err)
			}
			if payload.Sub == "" {
				return nil, fmt.Errorf("%w: missing sub claim", ErrOAuthExchangeFailed)
			}
			return &OAuthUserInfo{
				Provider:       "google",
				ProviderUserID: payload.Sub,
				Email:          strings.ToLower(strings.TrimSpace(payload.Email)),
				EmailVerified:  payload.EmailVerified,
				FullName:       strings.TrimSpace(payload.Name),
			}, nil
		},
	}
}

func NewGitHubOAuthProvider(clientID, clientSecret string) *GenericOAuthProvider {
	return &GenericOAuthProvider{
		ProviderName: "github",
		ClientID:     clientID,
		ClientSecret: clientSecret,
		AuthURL:      "https://github.com/login/oauth/authorize",
		TokenURL:     "https://github.com/login/oauth/access_token",
		UserInfoURL:  "https://api.github.com/user",
		Scopes:       []string{"read:user", "user:email"},
		HTTPClient:   &http.Client{Timeout: 10 * time.Second},
		ParseUser: func(_ context.Context, _ *http.Client, _ string, raw []byte) (*OAuthUserInfo, error) {
			var payload struct {
				ID    int64  `json:"id"`
				Email string `json:"email"`
				Name  string `json:"name"`
				Login string `json:"login"`
			}
			if err := json.Unmarshal(raw, &payload); err != nil {
				return nil, fmt.Errorf("decode github userinfo: %w", err)
			}
			if payload.ID == 0 {
				return nil, fmt.Errorf("%w: missing github id", ErrOAuthExchangeFailed)
			}
			name := strings.TrimSpace(payload.Name)
			if name == "" {
				name = strings.TrimSpace(payload.Login)
			}
			return &OAuthUserInfo{
				Provider:       "github",
				ProviderUserID: strconv.FormatInt(payload.ID, 10),
				Email:          strings.ToLower(strings.TrimSpace(payload.Email)),
				EmailVerified:  payload.Email != "",
				FullName:       name,
			}, nil
		},
	}
}

func (p *GenericOAuthProvider) Name() string {
	return p.ProviderName
}

func (p *GenericOAuthProvider) AuthCodeURL(state, codeChallenge, redirectURI string) string {
	q := url.Values{}
	q.Set("response_type", "code")
	q.Set("client_id", p.ClientID)
	q.Set("redirect_uri", redirectURI)
	q.Set("scope", strings.Join(p.Scopes, " "))
	q.Set("state", state)
	q.Set("code_challenge", codeChallenge)
	q.Set("code_challenge_method", "S256")
	return p.AuthURL + "?" + q.Encode()
}

func (p *GenericOAuthProvider) ExchangeAndFetchUser(ctx context.Context, code, codeVerifier, redirectURI string) (*OAuthUserInfo, error) {
	client := p.HTTPClient
	if client == nil {
		client = &http.Client{Timeout: 10 * time.Second}
	}

	form := url.Values{}
	form.Set("grant_type", "authorization_code")
	form.Set("code", code)
	form.Set("client_id", p.ClientID)
	form.Set("client_secret", p.ClientSecret)
	form.Set("redirect_uri", redirectURI)
	form.Set("code_verifier", codeVerifier)

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, p.TokenURL, strings.NewReader(form.Encode()))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")

	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrOAuthExchangeFailed, err)
	}
	defer resp.Body.Close()

	tokenBody, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil || resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("%w: token endpoint returned %d", ErrOAuthExchangeFailed, resp.StatusCode)
	}

	var tokenResp struct {
		AccessToken string `json:"access_token"`
		Error       string `json:"error"`
	}
	if err := json.Unmarshal(tokenBody, &tokenResp); err != nil || tokenResp.AccessToken == "" {
		return nil, fmt.Errorf("%w: missing access_token", ErrOAuthExchangeFailed)
	}

	userReq, err := http.NewRequestWithContext(ctx, http.MethodGet, p.UserInfoURL, nil)
	if err != nil {
		return nil, err
	}
	userReq.Header.Set("Authorization", "Bearer "+tokenResp.AccessToken)
	userReq.Header.Set("Accept", "application/json")

	userResp, err := client.Do(userReq)
	if err != nil {
		return nil, fmt.Errorf("%w: userinfo request failed: %v", ErrOAuthExchangeFailed, err)
	}
	defer userResp.Body.Close()

	userBody, err := io.ReadAll(io.LimitReader(userResp.Body, 1<<20))
	if err != nil || userResp.StatusCode < 200 || userResp.StatusCode >= 300 {
		return nil, fmt.Errorf("%w: userinfo endpoint returned %d", ErrOAuthExchangeFailed, userResp.StatusCode)
	}

	if p.ParseUser == nil {
		return nil, fmt.Errorf("%w: provider has no user parser", ErrOAuthExchangeFailed)
	}
	return p.ParseUser(ctx, client, tokenResp.AccessToken, userBody)
}

// StartOAuth begins an OAuth2+PKCE authorization flow for the named provider.
func (s *Service) StartOAuth(ctx context.Context, providerName, redirectURI string) (*OAuthStartResponse, error) {
	if s.oauthRegistry == nil || s.oauthStates == nil {
		return nil, ErrOAuthProviderNotConfigured
	}
	provider, ok := s.oauthRegistry.Get(providerName)
	if !ok {
		return nil, ErrOAuthProviderNotConfigured
	}

	if redirectURI == "" {
		base := strings.TrimRight(s.cfg.OAuthRedirectBaseURL, "/")
		if base == "" {
			base = "http://localhost:3080"
		}
		redirectURI = fmt.Sprintf("%s/api/v1/auth/%s/callback", base, provider.Name())
	}

	state, _, err := security.GenerateOpaqueToken()
	if err != nil {
		return nil, err
	}
	verifier, err := security.GeneratePKCEVerifier()
	if err != nil {
		return nil, err
	}
	challenge := security.PKCEChallengeS256(verifier)

	ttl := s.cfg.OAuthStateTTL
	if ttl <= 0 {
		ttl = 10 * time.Minute
	}
	if err := s.oauthStates.Save(ctx, state, OAuthState{
		Provider:     provider.Name(),
		CodeVerifier: verifier,
		RedirectURI:  redirectURI,
		ExpiresAt:    time.Now().UTC().Add(ttl),
	}, ttl); err != nil {
		return nil, err
	}

	return &OAuthStartResponse{
		Provider: provider.Name(),
		AuthURL:  provider.AuthCodeURL(state, challenge, redirectURI),
		State:    state,
	}, nil
}

// CompleteOAuth validates state + PKCE, exchanges the authorization code, links or provisions the user,
// and returns a fresh access JWT + opaque refresh token pair.
func (s *Service) CompleteOAuth(ctx context.Context, providerName, code, state string) (*Token, error) {
	if s.oauthRegistry == nil || s.oauthStates == nil || s.identityRepo == nil {
		return nil, ErrOAuthProviderNotConfigured
	}
	provider, ok := s.oauthRegistry.Get(providerName)
	if !ok {
		return nil, ErrOAuthProviderNotConfigured
	}
	if strings.TrimSpace(code) == "" || strings.TrimSpace(state) == "" {
		return nil, ErrInvalidOAuthState
	}

	saved, err := s.oauthStates.Consume(ctx, state)
	if err != nil || !strings.EqualFold(saved.Provider, provider.Name()) {
		return nil, ErrInvalidOAuthState
	}

	info, err := provider.ExchangeAndFetchUser(ctx, code, saved.CodeVerifier, saved.RedirectURI)
	if err != nil {
		return nil, err
	}

	// 1. Existing linked identity -> load user
	var u *User
	existingIdentity, err := s.identityRepo.GetByProviderSubject(ctx, provider.Name(), info.ProviderUserID)
	if err == nil && existingIdentity != nil {
		u, err = s.repo.GetByID(ctx, existingIdentity.UserID)
		if err != nil {
			return nil, err
		}
	} else {
		// 2. No identity yet: match by verified email or create a new passwordless user
		emailAddr, err := validateEmail(info.Email)
		if err != nil {
			return nil, ErrOAuthEmailMissing
		}
		existingUser, lookupErr := s.repo.GetByEmail(ctx, emailAddr)
		if lookupErr == nil && existingUser != nil {
			u = existingUser
		} else {
			now := time.Now().UTC()
			var verifiedAt *time.Time
			if info.EmailVerified {
				verifiedAt = &now
			}
			var fullName *string
			if info.FullName != "" {
				fn := info.FullName
				fullName = &fn
			}
			created, createErr := s.repo.Create(ctx, &User{
				Email:           emailAddr,
				FullName:        fullName,
				HashedPassword:  "", // passwordless OAuth user (stored as NULL in Postgres)
				IsActive:        true,
				IsSuperuser:     false,
				EmailVerifiedAt: verifiedAt,
				Scopes:          s.defaultScopes(),
			})
			if createErr != nil {
				return nil, createErr
			}
			u = created
		}

		emailCopy := u.Email
		if _, err := s.identityRepo.Create(ctx, &UserIdentity{
			UserID:         u.ID,
			Provider:       provider.Name(),
			ProviderUserID: info.ProviderUserID,
			Email:          &emailCopy,
		}); err != nil && !errors.Is(err, ErrIdentityConflict) {
			return nil, err
		}
	}

	if !u.IsActive {
		return nil, ErrInactiveUser
	}

	return s.issueTokens(ctx, u)
}

// OAuthProviders lists all configured external OAuth provider names.
func (s *Service) OAuthProviders() []string {
	return s.oauthRegistry.Names()
}

// ListIdentities returns all linked external OAuth identities for the authenticated user.
func (s *Service) ListIdentities(ctx context.Context, actor *middleware.AuthUser) (*UserIdentitiesPublic, error) {
	if s.identityRepo == nil {
		return &UserIdentitiesPublic{Data: []UserIdentityPublic{}, Count: 0}, nil
	}
	list, err := s.identityRepo.ListByUserID(ctx, actor.ID)
	if err != nil {
		return nil, err
	}
	out := make([]UserIdentityPublic, 0, len(list))
	for _, id := range list {
		out = append(out, ToIdentityPublic(id))
	}
	return &UserIdentitiesPublic{Data: out, Count: len(out)}, nil
}

// UnlinkIdentity removes a linked external OAuth identity, preventing lockout if the user has no password
// and no other linked providers.
func (s *Service) UnlinkIdentity(ctx context.Context, actor *middleware.AuthUser, providerName string) error {
	if s.identityRepo == nil {
		return ErrIdentityNotFound
	}
	u, err := s.repo.GetByID(ctx, actor.ID)
	if err != nil {
		return err
	}
	identities, err := s.identityRepo.ListByUserID(ctx, actor.ID)
	if err != nil {
		return err
	}
	if u.HashedPassword == "" && len(identities) <= 1 {
		return ErrCannotUnlinkLast
	}
	return s.identityRepo.DeleteByUserAndProvider(ctx, actor.ID, providerName)
}
