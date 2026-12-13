package middleware_test

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"codeberg.org/gmhafiz/go8/internal/middleware"
	"codeberg.org/gmhafiz/go8/internal/utility/security"
)

type stubLookup struct {
	users map[uuid.UUID]*middleware.AuthUser
}

func (s *stubLookup) GetAuthUserByID(_ context.Context, id uuid.UUID) (*middleware.AuthUser, error) {
	return s.users[id], nil
}

func TestSecurityHeaders(t *testing.T) {
	h := middleware.SecurityHeaders(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("X-Forwarded-Proto", "https")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)

	assert.Equal(t, "nosniff", rec.Header().Get("X-Content-Type-Options"))
	assert.Equal(t, "DENY", rec.Header().Get("X-Frame-Options"))
	assert.Equal(t, "strict-origin-when-cross-origin", rec.Header().Get("Referrer-Policy"))
	assert.Contains(t, rec.Header().Get("Strict-Transport-Security"), "max-age=")
}

func TestRateLimiterAndTrustedProxy(t *testing.T) {
	rl := middleware.NewRateLimiter(2, time.Minute)
	h := rl.Middleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	// Spoofed X-Forwarded-For from untrusted client must NOT bypass rate limit
	for i := 0; i < 2; i++ {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/login/access-token", nil)
		req.RemoteAddr = "203.0.113.10:12345"
		req.Header.Set("X-Forwarded-For", "198.51.100."+string(rune('1'+i)))
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusOK, rec.Code)
	}

	req := httptest.NewRequest(http.MethodPost, "/api/v1/login/access-token", nil)
	req.RemoteAddr = "203.0.113.10:12345"
	req.Header.Set("X-Forwarded-For", "198.51.100.99")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusTooManyRequests, rec.Code)
	assert.NotEmpty(t, rec.Header().Get("Retry-After"))

	// Trusted proxy honors X-Forwarded-For
	trustedRL := middleware.NewRateLimiter(1, time.Minute, "10.0.0.0/8")
	th := trustedRL.Middleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	r1 := httptest.NewRequest(http.MethodPost, "/", nil)
	r1.RemoteAddr = "10.0.0.5:4321"
	r1.Header.Set("X-Forwarded-For", "198.51.100.1")
	rec = httptest.NewRecorder()
	th.ServeHTTP(rec, r1)
	assert.Equal(t, http.StatusOK, rec.Code)

	r2 := httptest.NewRequest(http.MethodPost, "/", nil)
	r2.RemoteAddr = "10.0.0.5:4321"
	r2.Header.Set("X-Forwarded-For", "198.51.100.2")
	rec = httptest.NewRecorder()
	th.ServeHTTP(rec, r2)
	assert.Equal(t, http.StatusOK, rec.Code)
}

type failingRateStore struct{}

func (failingRateStore) Allow(_ context.Context, _ string, _ int, _ time.Duration, _ time.Time) (bool, time.Duration, error) {
	return false, 0, errors.New("redis unavailable")
}

func TestRateLimiterFallbackOnStoreError(t *testing.T) {
	rl := middleware.NewRateLimiterWithStore(failingRateStore{}, 1, time.Minute)
	h := rl.Middleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	req1 := httptest.NewRequest(http.MethodPost, "/", nil)
	req1.RemoteAddr = "198.51.100.77:5555"
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req1)
	assert.Equal(t, http.StatusOK, rec.Code)

	req2 := httptest.NewRequest(http.MethodPost, "/", nil)
	req2.RemoteAddr = "198.51.100.77:5555"
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req2)
	assert.Equal(t, http.StatusTooManyRequests, rec.Code)
}

func TestAuthenticateJWTAndRequireSuperuser(t *testing.T) {
	secret := "jwt-middleware-test-secret"
	adminID := uuid.New()
	userID := uuid.New()
	inactiveID := uuid.New()

	lookup := &stubLookup{
		users: map[uuid.UUID]*middleware.AuthUser{
			adminID:    {ID: adminID, Email: "admin@example.com", IsActive: true, IsSuperuser: true},
			userID:     {ID: userID, Email: "user@example.com", IsActive: true, IsSuperuser: false},
			inactiveID: {ID: inactiveID, Email: "inactive@example.com", IsActive: false, IsSuperuser: false},
		},
	}

	protected := middleware.AuthenticateJWT(secret, lookup)(
		middleware.RequireSuperuser(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			u, ok := middleware.AuthUserFromContext(r.Context())
			require.True(t, ok)
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(u.Email))
		})),
	)

	// Missing token -> 401
	rec := httptest.NewRecorder()
	protected.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))
	assert.Equal(t, http.StatusUnauthorized, rec.Code)

	// Normal user -> 403 on superuser route
	userTok, _ := security.CreateToken(userID.String(), security.TokenTypeAccess, secret, time.Hour)
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer "+userTok)
	rec = httptest.NewRecorder()
	protected.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusForbidden, rec.Code)

	// Inactive user -> 400
	inactiveTok, _ := security.CreateToken(inactiveID.String(), security.TokenTypeAccess, secret, time.Hour)
	req = httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer "+inactiveTok)
	rec = httptest.NewRecorder()
	protected.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusBadRequest, rec.Code)

	// Superuser -> 200
	adminTok, _ := security.CreateToken(adminID.String(), security.TokenTypeAccess, secret, time.Hour)
	req = httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer "+adminTok)
	rec = httptest.NewRecorder()
	protected.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusOK, rec.Code)
	assert.Equal(t, "admin@example.com", rec.Body.String())
}

func TestRecoveryReturnsJSON500(t *testing.T) {
	h := middleware.Recovery(http.HandlerFunc(func(_ http.ResponseWriter, _ *http.Request) {
		panic("boom")
	}))
	req := httptest.NewRequest(http.MethodGet, "/panic", nil)
	req.Header.Set("Authorization", "Bearer secret-token")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusInternalServerError, rec.Code)
	assert.Contains(t, rec.Body.String(), "Internal server error")
}
