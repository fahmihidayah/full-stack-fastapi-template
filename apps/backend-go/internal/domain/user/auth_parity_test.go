package user_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"codeberg.org/gmhafiz/go8/config"
	"codeberg.org/gmhafiz/go8/internal/domain/email"
	"codeberg.org/gmhafiz/go8/internal/domain/user"
	"codeberg.org/gmhafiz/go8/internal/middleware"
	"codeberg.org/gmhafiz/go8/internal/utility/security"
)

type captureMailer struct {
	mu          sync.Mutex
	sent        []email.Message
	lastToken   string
	resetCount  int
	verifyCount int
}

func (c *captureMailer) Enabled() bool                                         { return true }
func (c *captureMailer) Send(_ context.Context, _ string, _ email.Message) error { return nil }
func (c *captureMailer) SendAsync(_ string, msg email.Message) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.sent = append(c.sent, msg)
}
func (c *captureMailer) BuildTestEmail(to string) (email.Message, error) {
	return email.Message{Subject: "test " + to}, nil
}
func (c *captureMailer) BuildResetPasswordEmail(_, _, token string, _ int) (email.Message, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.resetCount++
	c.lastToken = token
	return email.Message{Subject: "reset", TextContent: token}, nil
}
func (c *captureMailer) BuildNewAccountEmail(_, _ string) (email.Message, error) {
	return email.Message{Subject: "welcome"}, nil
}
func (c *captureMailer) BuildVerificationEmail(_, _, token string, _ int) (email.Message, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.verifyCount++
	c.lastToken = token
	return email.Message{Subject: "verify", TextContent: token}, nil
}

type memConfirmRepo struct {
	mu     sync.Mutex
	tokens map[string]*user.ConfirmationToken
}

func newMemConfirmRepo() *memConfirmRepo {
	return &memConfirmRepo{tokens: map[string]*user.ConfirmationToken{}}
}

func (m *memConfirmRepo) Create(_ context.Context, tok *user.ConfirmationToken) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	cp := *tok
	m.tokens[tok.TokenHash] = &cp
	return nil
}

func (m *memConfirmRepo) GetByHash(_ context.Context, hash string) (*user.ConfirmationToken, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	tok, ok := m.tokens[hash]
	if !ok {
		return nil, user.ErrInvalidConfirmationToken
	}
	cp := *tok
	return &cp, nil
}

func (m *memConfirmRepo) HasRecent(_ context.Context, userID uuid.UUID, since time.Time) (bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	now := time.Now().UTC()
	for _, tok := range m.tokens {
		if tok.UserID == userID && tok.CreatedAt.After(since) && tok.ExpiresAt.After(now) && tok.ConsumedAt == nil {
			return true, nil
		}
	}
	return false, nil
}

func (m *memConfirmRepo) Consume(_ context.Context, id uuid.UUID) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	now := time.Now().UTC()
	for _, tok := range m.tokens {
		if tok.ID == id && tok.ConsumedAt == nil {
			tok.ConsumedAt = &now
			return nil
		}
	}
	return user.ErrInvalidConfirmationToken
}

type memIdentityRepo struct {
	mu   sync.Mutex
	rows map[uuid.UUID]*user.UserIdentity
}

func newMemIdentityRepo() *memIdentityRepo {
	return &memIdentityRepo{rows: map[uuid.UUID]*user.UserIdentity{}}
}

func (m *memIdentityRepo) GetByProviderSubject(_ context.Context, provider, subject string) (*user.UserIdentity, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, r := range m.rows {
		if strings.EqualFold(r.Provider, provider) && r.ProviderUserID == subject {
			cp := *r
			return &cp, nil
		}
	}
	return nil, user.ErrIdentityNotFound
}

func (m *memIdentityRepo) ListByUserID(_ context.Context, userID uuid.UUID) ([]*user.UserIdentity, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := []*user.UserIdentity{}
	for _, r := range m.rows {
		if r.UserID == userID {
			cp := *r
			out = append(out, &cp)
		}
	}
	return out, nil
}

func (m *memIdentityRepo) Create(_ context.Context, identity *user.UserIdentity) (*user.UserIdentity, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, r := range m.rows {
		if strings.EqualFold(r.Provider, identity.Provider) && r.ProviderUserID == identity.ProviderUserID {
			return nil, user.ErrIdentityConflict
		}
	}
	cp := *identity
	if cp.ID == uuid.Nil {
		cp.ID = uuid.New()
	}
	cp.CreatedAt = time.Now().UTC()
	cp.UpdatedAt = cp.CreatedAt
	m.rows[cp.ID] = &cp
	out := cp
	return &out, nil
}

func (m *memIdentityRepo) DeleteByUserAndProvider(_ context.Context, userID uuid.UUID, provider string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	for id, r := range m.rows {
		if r.UserID == userID && strings.EqualFold(r.Provider, provider) {
			delete(m.rows, id)
			return nil
		}
	}
	return user.ErrIdentityNotFound
}

func TestEmailVerificationAndDebounce(t *testing.T) {
	repo := newMemUserRepo()
	confirmRepo := newMemConfirmRepo()
	cooldown := user.NewMemoryCooldownStore()
	mailer := &captureMailer{}

	cfg := config.Auth{
		SecretKey:                "unit-test-secret",
		AccessTokenExpire:        time.Hour,
		PasswordResetTokenExpire: time.Hour,
		PasswordResetDebounce:    5 * time.Minute,
		RequireEmailVerification: true,
		ConfirmationTokenExpire:  time.Hour,
		ConfirmationDebounce:     5 * time.Minute,
		DefaultScopes:            []string{"app"},
	}
	svc := user.NewService(repo, cfg, mailer).
		WithConfirmationTokens(confirmRepo).
		WithCooldownStore(cooldown)

	r := chi.NewRouter()
	authMW := middleware.AuthenticateJWT(cfg.SecretKey, repo)
	user.RegisterHTTPEndPoints(r, svc, authMW, middleware.RequireSuperuser, nil)

	// 1. Signup creates inactive, unverified user & sends verification email
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/users/signup", strings.NewReader(`{"email":"verify@example.com","password":"password123"}`)))
	require.Equal(t, http.StatusCreated, rec.Code)

	var pub user.UserPublic
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &pub))
	assert.False(t, pub.IsActive)
	assert.False(t, pub.EmailVerified)
	assert.Equal(t, []string{"app"}, pub.Scopes)
	require.Equal(t, 1, mailer.verifyCount)
	confirmToken := mailer.lastToken
	require.NotEmpty(t, confirmToken)

	// 2. Login fails while unverified/inactive
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/login/access-token", strings.NewReader(`{"email":"verify@example.com","password":"password123"}`)))
	assert.Equal(t, http.StatusBadRequest, rec.Code)

	// 3. Resend within debounce window does NOT send a second email
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/users/resend-verification", strings.NewReader(`{"email":"verify@example.com"}`)))
	assert.Equal(t, http.StatusOK, rec.Code)
	assert.Equal(t, 1, mailer.verifyCount)

	// 4. Verify email activates user & returns Bearer token
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/users/verify-email", strings.NewReader(`{"token":"`+confirmToken+`"}`)))
	require.Equal(t, http.StatusOK, rec.Code)
	var tok user.Token
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &tok))
	assert.NotEmpty(t, tok.AccessToken)

	// 5. Reusing confirmation token fails
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/users/verify-email", strings.NewReader(`{"token":"`+confirmToken+`"}`)))
	assert.Equal(t, http.StatusBadRequest, rec.Code)

	// 6. Password reset debounce: second call within window is silently debounced
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/password-recovery/verify@example.com", nil))
	assert.Equal(t, http.StatusOK, rec.Code)
	assert.Equal(t, 1, mailer.resetCount)

	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/password-recovery/verify@example.com", nil))
	assert.Equal(t, http.StatusOK, rec.Code)
	assert.Equal(t, 1, mailer.resetCount)
}

func TestTokenDenylistScopesAndRecentAuthMiddleware(t *testing.T) {
	repo := newMemUserRepo()
	denylist := middleware.NewMemoryTokenDenylist()
	cfg := config.Auth{
		SecretKey:         "unit-test-secret",
		AccessTokenExpire: time.Hour,
		DefaultScopes:     []string{"app", "posts:read"},
	}
	svc := user.NewService(repo, cfg, nil).WithTokenDenylist(denylist)

	_, err := svc.Signup(context.Background(), user.RegisterRequest{Email: "scoped@example.com", Password: "password123"})
	require.NoError(t, err)
	tok, err := svc.Login(context.Background(), "scoped@example.com", "password123")
	require.NoError(t, err)

	r := chi.NewRouter()
	authMW := middleware.AuthenticateJWTWithDenylist(cfg.SecretKey, repo, denylist)
	user.RegisterHTTPEndPoints(r, svc, authMW, middleware.RequireSuperuser, nil)

	r.With(authMW, middleware.RequireScopes("posts:read")).Get("/scoped-ok", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
	r.With(authMW, middleware.RequireScopes("billing:admin")).Get("/scoped-deny", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
	r.With(authMW, middleware.RequireRecentAuth(15*time.Minute)).Get("/step-up", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})

	// Scope present -> 200
	req := httptest.NewRequest(http.MethodGet, "/scoped-ok", nil)
	req.Header.Set("Authorization", "Bearer "+tok.AccessToken)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusOK, rec.Code)

	// Scope missing -> 403
	req = httptest.NewRequest(http.MethodGet, "/scoped-deny", nil)
	req.Header.Set("Authorization", "Bearer "+tok.AccessToken)
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusForbidden, rec.Code)

	// Step-up recent auth passes right after login -> 200
	req = httptest.NewRequest(http.MethodGet, "/step-up", nil)
	req.Header.Set("Authorization", "Bearer "+tok.AccessToken)
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusOK, rec.Code)

	// Backdate last_authenticated_at -> step-up returns 401
	u, err := repo.GetByEmail(context.Background(), "scoped@example.com")
	require.NoError(t, err)
	require.NoError(t, repo.UpdateLastAuthenticatedAt(context.Background(), u.ID, time.Now().UTC().Add(-time.Hour)))

	req = httptest.NewRequest(http.MethodGet, "/step-up", nil)
	req.Header.Set("Authorization", "Bearer "+tok.AccessToken)
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusUnauthorized, rec.Code)

	// Logout revokes access JWT via denylist -> subsequent request fails with 401 immediately
	req = httptest.NewRequest(http.MethodPost, "/api/v1/logout", nil)
	req.Header.Set("Authorization", "Bearer "+tok.AccessToken)
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	require.Equal(t, http.StatusOK, rec.Code)

	req = httptest.NewRequest(http.MethodGet, "/api/v1/users/me", nil)
	req.Header.Set("Authorization", "Bearer "+tok.AccessToken)
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusUnauthorized, rec.Code)
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestGoogleOAuth2PKCEFlowAndIdentityManagement(t *testing.T) {
	// Mock Google OAuth2 token + userinfo endpoints via in-memory RoundTripper and verify PKCE code_verifier
	var capturedChallenge string
	mockClient := &http.Client{
		Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
			rec := httptest.NewRecorder()
			switch r.URL.Path {
			case "/token":
				require.NoError(t, r.ParseForm())
				assert.Equal(t, "authorization_code", r.FormValue("grant_type"))
				assert.Equal(t, "google-auth-code", r.FormValue("code"))
				verifier := r.FormValue("code_verifier")
				require.NotEmpty(t, verifier)
				assert.Equal(t, capturedChallenge, security.PKCEChallengeS256(verifier))
				rec.Header().Set("Content-Type", "application/json")
				_, _ = rec.WriteString(`{"access_token":"google-access-tok","token_type":"Bearer"}`)
			case "/userinfo":
				assert.Equal(t, "Bearer google-access-tok", r.Header.Get("Authorization"))
				rec.Header().Set("Content-Type", "application/json")
				_, _ = rec.WriteString(`{"sub":"google-sub-123","email":"oauth@example.com","email_verified":true,"name":"OAuth User"}`)
			default:
				rec.WriteHeader(http.StatusNotFound)
			}
			return rec.Result(), nil
		}),
	}

	googleProvider := user.NewGoogleOAuthProvider("gid", "gsecret")
	googleProvider.AuthURL = "https://mock.google.test/auth"
	googleProvider.TokenURL = "https://mock.google.test/token"
	googleProvider.UserInfoURL = "https://mock.google.test/userinfo"
	googleProvider.HTTPClient = mockClient

	repo := newMemUserRepo()
	identityRepo := newMemIdentityRepo()
	stateStore := user.NewMemoryOAuthStateStore()
	registry := user.NewOAuthRegistry(googleProvider)

	cfg := config.Auth{
		SecretKey:            "unit-test-secret",
		AccessTokenExpire:    time.Hour,
		OAuthRedirectBaseURL: "http://localhost:3080",
		OAuthStateTTL:        5 * time.Minute,
	}
	svc := user.NewService(repo, cfg, nil).
		WithIdentityRepository(identityRepo).
		WithOAuth(registry, stateStore)

	r := chi.NewRouter()
	authMW := middleware.AuthenticateJWT(cfg.SecretKey, repo)
	user.RegisterHTTPEndPoints(r, svc, authMW, middleware.RequireSuperuser, nil)

	// 1. List providers
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/auth/providers", nil))
	require.Equal(t, http.StatusOK, rec.Code)
	var providersResp user.OAuthProvidersResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &providersResp))
	assert.Equal(t, []string{"google"}, providersResp.Providers)

	// 2. Start OAuth flow in JSON mode & inspect PKCE challenge
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/auth/google/login?mode=json", nil))
	require.Equal(t, http.StatusOK, rec.Code)
	var startResp user.OAuthStartResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &startResp))
	assert.Equal(t, "google", startResp.Provider)
	assert.NotEmpty(t, startResp.State)

	parsedURL, err := url.Parse(startResp.AuthURL)
	require.NoError(t, err)
	assert.Equal(t, "S256", parsedURL.Query().Get("code_challenge_method"))
	capturedChallenge = parsedURL.Query().Get("code_challenge")
	require.NotEmpty(t, capturedChallenge)

	// 3. Complete OAuth callback -> provisions passwordless verified user & returns JWT
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/auth/google/callback?code=google-auth-code&state="+url.QueryEscape(startResp.State), nil))
	require.Equal(t, http.StatusOK, rec.Code)
	var tok user.Token
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &tok))
	require.NotEmpty(t, tok.AccessToken)

	// 4. Replaying same state fails (single-use CSRF protection)
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/auth/google/callback?code=google-auth-code&state="+url.QueryEscape(startResp.State), nil))
	assert.Equal(t, http.StatusBadRequest, rec.Code)

	// 5. /users/me shows verified email; /users/me/identities lists google
	req := httptest.NewRequest(http.MethodGet, "/api/v1/users/me", nil)
	req.Header.Set("Authorization", "Bearer "+tok.AccessToken)
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	require.Equal(t, http.StatusOK, rec.Code)
	var me user.UserPublic
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &me))
	assert.Equal(t, "oauth@example.com", me.Email)
	assert.True(t, me.EmailVerified)

	req = httptest.NewRequest(http.MethodGet, "/api/v1/users/me/identities", nil)
	req.Header.Set("Authorization", "Bearer "+tok.AccessToken)
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	require.Equal(t, http.StatusOK, rec.Code)
	var idList user.UserIdentitiesPublic
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &idList))
	require.Equal(t, 1, idList.Count)
	assert.Equal(t, "google", idList.Data[0].Provider)

	// 6. Cannot unlink the only auth method on a passwordless user
	req = httptest.NewRequest(http.MethodDelete, "/api/v1/users/me/identities/google", nil)
	req.Header.Set("Authorization", "Bearer "+tok.AccessToken)
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusBadRequest, rec.Code)

	// 7. Password update is forbidden on a passwordless OAuth-only account
	req = httptest.NewRequest(http.MethodPatch, "/api/v1/users/me/password", strings.NewReader(`{"current_password":"anything","new_password":"newpassword123"}`))
	req.Header.Set("Authorization", "Bearer "+tok.AccessToken)
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusForbidden, rec.Code)
}
