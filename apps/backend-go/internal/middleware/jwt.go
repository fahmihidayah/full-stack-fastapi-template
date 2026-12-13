package middleware

import (
	"context"
	"net/http"
	"strings"

	"github.com/google/uuid"

	"codeberg.org/gmhafiz/go8/internal/utility/security"
)

const KeyAuthUser key = "auth_user"

// AuthUser represents the authenticated user attached to a request context.
type AuthUser struct {
	ID          uuid.UUID
	Email       string
	FullName    string
	IsActive    bool
	IsSuperuser bool
}

// UserLookup resolves an AuthUser by UUID for JWT authentication.
type UserLookup interface {
	GetAuthUserByID(ctx context.Context, id uuid.UUID) (*AuthUser, error)
}

// WithAuthUser returns a derived context containing the given AuthUser.
func WithAuthUser(ctx context.Context, u *AuthUser) context.Context {
	return context.WithValue(ctx, KeyAuthUser, u)
}

// AuthUserFromContext extracts the authenticated user from context, if present.
func AuthUserFromContext(ctx context.Context) (*AuthUser, bool) {
	u, ok := ctx.Value(KeyAuthUser).(*AuthUser)
	return u, ok && u != nil
}

// AuthenticateJWT enforces a valid Bearer access JWT and an active user account.
func AuthenticateJWT(secretKey string, lookup UserLookup) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			u, status, msg := resolveBearerUser(r, secretKey, lookup)
			if status != 0 {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(status)
				_, _ = w.Write([]byte(`{"detail":"` + msg + `"}`))
				return
			}
			next.ServeHTTP(w, r.WithContext(WithAuthUser(r.Context(), u)))
		})
	}
}

// OptionalJWT attaches an AuthUser to context when a valid Bearer token is supplied,
// and otherwise allows the request through anonymously.
func OptionalJWT(secretKey string, lookup UserLookup) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if strings.HasPrefix(r.Header.Get("Authorization"), "Bearer ") {
				if u, status, _ := resolveBearerUser(r, secretKey, lookup); status == 0 && u != nil {
					r = r.WithContext(WithAuthUser(r.Context(), u))
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}

// RequireSuperuser rejects non-superuser requests with HTTP 403.
func RequireSuperuser(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		u, ok := AuthUserFromContext(r.Context())
		if !ok {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"detail":"Not authenticated"}`))
			return
		}
		if !u.IsSuperuser {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusForbidden)
			_, _ = w.Write([]byte(`{"detail":"The user doesn't have enough privileges"}`))
			return
		}
		next.ServeHTTP(w, r)
	})
}

func resolveBearerUser(r *http.Request, secretKey string, lookup UserLookup) (*AuthUser, int, string) {
	authHeader := r.Header.Get("Authorization")
	token, ok := strings.CutPrefix(authHeader, "Bearer ")
	token = strings.TrimSpace(token)
	if !ok || token == "" {
		return nil, http.StatusUnauthorized, "Not authenticated"
	}

	claims, err := security.VerifyToken(token, security.TokenTypeAccess, secretKey)
	if err != nil {
		return nil, http.StatusUnauthorized, "Could not validate credentials"
	}

	userID, err := uuid.Parse(claims.Sub)
	if err != nil || userID == uuid.Nil {
		return nil, http.StatusUnauthorized, "Could not validate credentials"
	}

	if lookup == nil {
		return nil, http.StatusInternalServerError, "Authentication lookup unavailable"
	}

	u, err := lookup.GetAuthUserByID(r.Context(), userID)
	if err != nil || u == nil {
		return nil, http.StatusUnauthorized, "User not found"
	}
	if !u.IsActive {
		return nil, http.StatusBadRequest, "Inactive user"
	}
	return u, 0, ""
}
