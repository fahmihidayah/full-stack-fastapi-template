package middleware_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"codeberg.org/gmhafiz/go8/internal/middleware"
	"codeberg.org/gmhafiz/go8/internal/utility/security"
)

type stubLookup struct {
	users map[uint64]*middleware.AuthUser
}

func (s *stubLookup) GetAuthUserByID(_ context.Context, id uint64) (*middleware.AuthUser, error) {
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

func TestRateLimiter(t *testing.T) {
	rl := middleware.NewRateLimiter(2, time.Minute)
	h := rl.Middleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	for i := 0; i < 2; i++ {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/login/access-token", nil)
		req.RemoteAddr = "203.0.113.10:12345"
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusOK, rec.Code)
	}

	req := httptest.NewRequest(http.MethodPost, "/api/v1/login/access-token", nil)
	req.RemoteAddr = "203.0.113.10:12345"
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusTooManyRequests, rec.Code)
}

func TestAuthenticateJWTAndRequireSuperuser(t *testing.T) {
	secret := "jwt-middleware-test-secret"
	lookup := &stubLookup{
		users: map[uint64]*middleware.AuthUser{
			1: {ID: 1, Email: "admin@example.com", IsActive: true, IsSuperuser: true},
			2: {ID: 2, Email: "user@example.com", IsActive: true, IsSuperuser: false},
			3: {ID: 3, Email: "inactive@example.com", IsActive: false, IsSuperuser: false},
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
	userTok, _ := security.CreateToken("2", security.TokenTypeAccess, secret, time.Hour)
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer "+userTok)
	rec = httptest.NewRecorder()
	protected.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusForbidden, rec.Code)

	// Inactive user -> 400
	inactiveTok, _ := security.CreateToken("3", security.TokenTypeAccess, secret, time.Hour)
	req = httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer "+inactiveTok)
	rec = httptest.NewRecorder()
	protected.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusBadRequest, rec.Code)

	// Superuser -> 200
	adminTok, _ := security.CreateToken("1", security.TokenTypeAccess, secret, time.Hour)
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
