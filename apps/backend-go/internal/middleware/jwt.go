package middleware

import (
	"context"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"codeberg.org/gmhafiz/go8/internal/utility/security"
)

const KeyAuthUser key = "auth_user"

// AuthUser represents the authenticated user attached to a request context.
type AuthUser struct {
	ID                  uuid.UUID
	Email               string
	FullName            string
	IsActive            bool
	IsSuperuser         bool
	EmailVerified       bool
	Scopes              []string
	LastAuthenticatedAt *time.Time
	TokenJTI            string
	TokenExp            time.Time
}

// HasScope reports whether the user holds at least one of the requested scopes.
// Superusers always satisfy scope checks.
func (u *AuthUser) HasScope(required ...string) bool {
	if u == nil {
		return false
	}
	if len(required) == 0 || u.IsSuperuser {
		return true
	}
	for _, req := range required {
		for _, have := range u.Scopes {
			if have == req {
				return true
			}
		}
	}
	return false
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
	return AuthenticateJWTWithDenylist(secretKey, lookup, nil)
}

// AuthenticateJWTWithDenylist enforces a valid, non-revoked Bearer access JWT and an active user account.
func AuthenticateJWTWithDenylist(secretKey string, lookup UserLookup, denylist TokenDenylist) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			u, status, msg := resolveBearerUser(r, secretKey, lookup, denylist)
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
	return OptionalJWTWithDenylist(secretKey, lookup, nil)
}

// OptionalJWTWithDenylist attaches an AuthUser when a valid, non-revoked Bearer token is supplied.
func OptionalJWTWithDenylist(secretKey string, lookup UserLookup, denylist TokenDenylist) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if strings.HasPrefix(r.Header.Get("Authorization"), "Bearer ") {
				if u, status, _ := resolveBearerUser(r, secretKey, lookup, denylist); status == 0 && u != nil {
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

// RequireScopes rejects requests whose authenticated user lacks all specified scopes (HTTP 403).
// Superusers always satisfy scope requirements.
func RequireScopes(scopes ...string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			u, ok := AuthUserFromContext(r.Context())
			if !ok {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusUnauthorized)
				_, _ = w.Write([]byte(`{"detail":"Not authenticated"}`))
				return
			}
			if !u.HasScope(scopes...) {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusForbidden)
				_, _ = w.Write([]byte(`{"detail":"Missing required scopes"}`))
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// RequireRecentAuth enforces step-up authentication: the user must have authenticated
// within maxAge (similar to AuthModeSecure). If maxAge <= 0, the check is a no-op.
func RequireRecentAuth(maxAge time.Duration) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			u, ok := AuthUserFromContext(r.Context())
			if !ok {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusUnauthorized)
				_, _ = w.Write([]byte(`{"detail":"Not authenticated"}`))
				return
			}
			if maxAge > 0 {
				if u.LastAuthenticatedAt == nil || time.Since(*u.LastAuthenticatedAt) > maxAge {
					w.Header().Set("Content-Type", "application/json")
					w.WriteHeader(http.StatusUnauthorized)
					_, _ = w.Write([]byte(`{"detail":"Recent authentication required"}`))
					return
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}

func resolveBearerUser(r *http.Request, secretKey string, lookup UserLookup, denylist TokenDenylist) (*AuthUser, int, string) {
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

	if denylist != nil && claims.JTI != "" {
		revoked, err := denylist.IsRevoked(r.Context(), claims.JTI)
		if err == nil && revoked {
			return nil, http.StatusUnauthorized, "Token has been revoked"
		}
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
	u.TokenJTI = claims.JTI
	u.TokenExp = time.Unix(claims.Exp, 0).UTC()
	return u, 0, ""
}
