package user

import (
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"codeberg.org/gmhafiz/go8/internal/middleware"
	"codeberg.org/gmhafiz/go8/internal/utility/request"
	"codeberg.org/gmhafiz/go8/internal/utility/respond"
)

type Handler struct {
	service *Service
}

func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}

func RegisterHTTPEndPoints(
	router *chi.Mux,
	service *Service,
	authMW func(http.Handler) http.Handler,
	superuserMW func(http.Handler) http.Handler,
	rateLimiter *middleware.RateLimiter,
) *Handler {
	h := NewHandler(service)

	// Public auth routes (rate-limited)
	router.Group(func(r chi.Router) {
		if rateLimiter != nil {
			r.Use(rateLimiter.Middleware)
		}
		r.Post("/api/v1/login/access-token", h.LoginAccessToken)
		r.Post("/api/v1/login/refresh", h.RefreshToken)
		r.Post("/api/v1/password-recovery/{email}", h.RecoverPassword)
		r.Post("/api/v1/reset-password/", h.ResetPassword)
		r.Post("/api/v1/reset-password", h.ResetPassword)
		r.Post("/api/v1/users/signup", h.Signup)
		r.Post("/api/v1/users/verify-email", h.VerifyEmail)
		r.Post("/api/v1/users/resend-verification", h.ResendVerification)
		r.Get("/api/v1/auth/providers", h.OAuthProviders)
		r.Get("/api/v1/auth/{provider}/login", h.OAuthLogin)
		r.Get("/api/v1/auth/{provider}/callback", h.OAuthCallback)
	})

	// Authenticated routes
	router.Group(func(r chi.Router) {
		if authMW != nil {
			r.Use(authMW)
		}
		r.Post("/api/v1/login/test-token", h.TestToken)
		r.Post("/api/v1/logout", h.Logout)
		r.Post("/api/v1/logout/", h.Logout)

		r.Route("/api/v1/users", func(ur chi.Router) {
			ur.Get("/me", h.ReadUserMe)
			ur.Patch("/me", h.UpdateUserMe)
			ur.Patch("/me/password", h.UpdatePasswordMe)
			ur.Delete("/me", h.DeleteUserMe)
			ur.Get("/me/identities", h.ListIdentities)
			ur.Delete("/me/identities/{provider}", h.UnlinkIdentity)
			ur.Get("/{userID}", h.ReadUserByID)

			ur.Group(func(sr chi.Router) {
				if superuserMW != nil {
					sr.Use(superuserMW)
				}
				sr.Get("/", h.ReadUsers)
				sr.Post("/", h.CreateUser)
				sr.Patch("/{userID}", h.UpdateUser)
				sr.Delete("/{userID}", h.DeleteUser)
			})
		})
		// Non-trailing-slash aliases matching FastAPI clients
		r.Group(func(sr chi.Router) {
			if superuserMW != nil {
				sr.Use(superuserMW)
			}
			sr.Get("/api/v1/users", h.ReadUsers)
			sr.Post("/api/v1/users", h.CreateUser)
			sr.Post("/api/v1/password-recovery-html-content/{email}", h.RecoverPasswordHTML)
		})
	})

	return h
}

// RegisterPrivateEndpoints mounts development-only endpoints (e.g. POST /api/v1/private/users/)
// matching FastAPI's private_router for E2E test user provisioning.
func RegisterPrivateEndpoints(router *chi.Mux, service *Service) *Handler {
	h := NewHandler(service)
	router.Post("/api/v1/private/users/", h.CreatePrivateUser)
	router.Post("/api/v1/private/users", h.CreatePrivateUser)
	return h
}

// CreatePrivateUser creates a new user directly without authentication (development only).
func (h *Handler) CreatePrivateUser(w http.ResponseWriter, r *http.Request) {
	var req PrivateCreateRequest
	if err := request.DecodeJSON(w, r, &req); err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}
	pub, err := h.service.CreatePrivateUser(r.Context(), req)
	if err != nil {
		handleServiceError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, pub)
}

// LoginAccessToken authenticates a user and returns a JWT access token.
// @Summary Login for access token
// @Description Authenticate with email/username and password (JSON or form-urlencoded) to obtain a Bearer JWT access token.
// @Tags Login
// @Accept json,x-www-form-urlencoded
// @Produce json
// @Param credentials body user.LoginRequest true "Login credentials"
// @Success 200 {object} user.Token
// @Failure 400 {object} map[string]string
// @Failure 429 {object} map[string]string
// @Router /api/v1/login/access-token [post]
func (h *Handler) LoginAccessToken(w http.ResponseWriter, r *http.Request) {
	var emailAddr, password string
	ct := r.Header.Get("Content-Type")
	if strings.HasPrefix(ct, "application/x-www-form-urlencoded") || strings.HasPrefix(ct, "multipart/form-data") {
		if err := r.ParseForm(); err != nil {
			writeDetail(w, http.StatusBadRequest, "Invalid form payload")
			return
		}
		emailAddr = r.FormValue("username")
		if emailAddr == "" {
			emailAddr = r.FormValue("email")
		}
		password = r.FormValue("password")
	} else {
		var req LoginRequest
		if err := request.DecodeJSON(w, r, &req); err != nil {
			writeDetail(w, http.StatusBadRequest, "Invalid JSON payload")
			return
		}
		emailAddr = req.Email
		if emailAddr == "" {
			emailAddr = req.Username
		}
		password = req.Password
	}

	tok, err := h.service.Login(r.Context(), emailAddr, password)
	if err != nil {
		handleServiceError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, tok)
}

// RefreshToken rotates a valid opaque refresh token and returns a new access + refresh token pair.
func (h *Handler) RefreshToken(w http.ResponseWriter, r *http.Request) {
	var req RefreshTokenRequest
	if err := request.DecodeJSON(w, r, &req); err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}
	tok, err := h.service.Refresh(r.Context(), req.RefreshToken)
	if err != nil {
		handleServiceError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, tok)
}

// Logout revokes the provided refresh token (or all refresh tokens for the authenticated user).
func (h *Handler) Logout(w http.ResponseWriter, r *http.Request) {
	actor, _ := middleware.AuthUserFromContext(r.Context())
	var req LogoutRequest
	if r.Body != nil && r.ContentLength != 0 {
		if err := request.DecodeJSON(w, r, &req); err != nil {
			writeDetail(w, http.StatusBadRequest, "Invalid JSON payload")
			return
		}
	}
	if err := h.service.Logout(r.Context(), actor, req.RefreshToken); err != nil {
		handleServiceError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]string{"message": "Logged out successfully"})
}

// TestToken validates the current Bearer JWT access token.
// @Summary Test access token
// @Description Verify the Bearer JWT access token and return the authenticated user.
// @Tags Login
// @Produce json
// @Security BearerAuth
// @Success 200 {object} user.UserPublic
// @Failure 401 {object} map[string]string
// @Router /api/v1/login/test-token [post]
func (h *Handler) TestToken(w http.ResponseWriter, r *http.Request) {
	actor, ok := middleware.AuthUserFromContext(r.Context())
	if !ok {
		writeDetail(w, http.StatusUnauthorized, "Not authenticated")
		return
	}
	pub, err := h.service.GetByID(r.Context(), actor, actor.ID)
	if err != nil {
		handleServiceError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, pub)
}

// RecoverPassword initiates password recovery for an email address.
// @Summary Forgot password (password recovery)
// @Description Send a password recovery email if the email address is registered.
// @Tags Login
// @Produce json
// @Param email path string true "User email address"
// @Success 200 {object} map[string]string
// @Failure 429 {object} map[string]string
// @Router /api/v1/password-recovery/{email} [post]
func (h *Handler) RecoverPassword(w http.ResponseWriter, r *http.Request) {
	emailAddr := chi.URLParam(r, "email")
	_ = h.service.RecoverPassword(r.Context(), emailAddr)
	respond.JSON(w, http.StatusOK, map[string]string{
		"message": "If that email is registered, we sent a password recovery link",
	})
}

// RecoverPasswordHTML returns rendered HTML content for a password recovery email.
// @Summary Preview password recovery email HTML
// @Description Generate and return the HTML content of the password recovery email (superuser only).
// @Tags Login
// @Produce html
// @Security BearerAuth
// @Param email path string true "User email address"
// @Success 200 {string} string "Rendered HTML email"
// @Failure 401 {object} map[string]string
// @Failure 403 {object} map[string]string
// @Failure 404 {object} map[string]string
// @Router /api/v1/password-recovery-html-content/{email} [post]
func (h *Handler) RecoverPasswordHTML(w http.ResponseWriter, r *http.Request) {
	emailAddr := chi.URLParam(r, "email")
	msg, err := h.service.RecoverPasswordHTML(r.Context(), emailAddr)
	if err != nil {
		handleServiceError(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("subject", msg.Subject)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(msg.HTMLContent))
}

// ResetPassword resets a user's password using a recovery token.
// @Summary Reset password
// @Description Reset user password with a valid password recovery token.
// @Tags Login
// @Accept json
// @Produce json
// @Param payload body user.ResetPasswordRequest true "Reset password payload"
// @Success 200 {object} map[string]string
// @Failure 400 {object} map[string]string
// @Failure 404 {object} map[string]string
// @Router /api/v1/reset-password [post]
func (h *Handler) ResetPassword(w http.ResponseWriter, r *http.Request) {
	var req ResetPasswordRequest
	if err := request.DecodeJSON(w, r, &req); err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}
	if err := h.service.ResetPassword(r.Context(), req); err != nil {
		handleServiceError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]string{"message": "Password updated successfully"})
}

// Signup registers a new user account.
// @Summary Register user (signup)
// @Description Create a new user account without requiring authentication.
// @Tags Users
// @Accept json
// @Produce json
// @Param payload body user.RegisterRequest true "User registration payload"
// @Success 201 {object} user.UserPublic
// @Failure 400 {object} map[string]string
// @Failure 409 {object} map[string]string
// @Router /api/v1/users/signup [post]
func (h *Handler) Signup(w http.ResponseWriter, r *http.Request) {
	var req RegisterRequest
	if err := request.DecodeJSON(w, r, &req); err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}
	pub, err := h.service.Signup(r.Context(), req)
	if err != nil {
		handleServiceError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusCreated, pub)
}

// ReadUserMe returns the currently authenticated user.
// @Summary Get current user
// @Description Retrieve the profile of the currently authenticated user.
// @Tags Users
// @Produce json
// @Security BearerAuth
// @Success 200 {object} user.UserPublic
// @Failure 401 {object} map[string]string
// @Router /api/v1/users/me [get]
func (h *Handler) ReadUserMe(w http.ResponseWriter, r *http.Request) {
	actor, ok := middleware.AuthUserFromContext(r.Context())
	if !ok {
		writeDetail(w, http.StatusUnauthorized, "Not authenticated")
		return
	}
	pub, err := h.service.GetByID(r.Context(), actor, actor.ID)
	if err != nil {
		handleServiceError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, pub)
}

// UpdateUserMe updates the currently authenticated user's profile.
// @Summary Update current user
// @Description Update email or full name of the currently authenticated user.
// @Tags Users
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param payload body user.UpdateMeRequest true "Profile update payload"
// @Success 200 {object} user.UserPublic
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Failure 409 {object} map[string]string
// @Router /api/v1/users/me [patch]
func (h *Handler) UpdateUserMe(w http.ResponseWriter, r *http.Request) {
	actor, ok := middleware.AuthUserFromContext(r.Context())
	if !ok {
		writeDetail(w, http.StatusUnauthorized, "Not authenticated")
		return
	}
	var req UpdateMeRequest
	if err := request.DecodeJSON(w, r, &req); err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}
	pub, err := h.service.UpdateMe(r.Context(), actor, req)
	if err != nil {
		handleServiceError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, pub)
}

// UpdatePasswordMe changes the currently authenticated user's password.
// @Summary Update current user password
// @Description Change the password of the currently authenticated user.
// @Tags Users
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param payload body user.UpdatePasswordRequest true "Password update payload"
// @Success 200 {object} map[string]string
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Router /api/v1/users/me/password [patch]
func (h *Handler) UpdatePasswordMe(w http.ResponseWriter, r *http.Request) {
	actor, ok := middleware.AuthUserFromContext(r.Context())
	if !ok {
		writeDetail(w, http.StatusUnauthorized, "Not authenticated")
		return
	}
	var req UpdatePasswordRequest
	if err := request.DecodeJSON(w, r, &req); err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}
	if err := h.service.UpdateMyPassword(r.Context(), actor, req); err != nil {
		handleServiceError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]string{"message": "Password updated successfully"})
}

// DeleteUserMe deletes the currently authenticated user's account.
// @Summary Delete current user
// @Description Delete the currently authenticated non-superuser account.
// @Tags Users
// @Produce json
// @Security BearerAuth
// @Success 200 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Failure 403 {object} map[string]string
// @Router /api/v1/users/me [delete]
func (h *Handler) DeleteUserMe(w http.ResponseWriter, r *http.Request) {
	actor, ok := middleware.AuthUserFromContext(r.Context())
	if !ok {
		writeDetail(w, http.StatusUnauthorized, "Not authenticated")
		return
	}
	if err := h.service.DeleteMe(r.Context(), actor); err != nil {
		handleServiceError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]string{"message": "User deleted successfully"})
}

// ReadUsers lists all users (superuser only).
// @Summary List users
// @Description Retrieve a paginated list of users (superuser only).
// @Tags Users
// @Produce json
// @Security BearerAuth
// @Param skip query int false "Number of records to skip" default(0)
// @Param limit query int false "Maximum number of records to return" default(100)
// @Success 200 {object} user.UsersPublic
// @Failure 401 {object} map[string]string
// @Failure 403 {object} map[string]string
// @Router /api/v1/users [get]
func (h *Handler) ReadUsers(w http.ResponseWriter, r *http.Request) {
	skip, limit := parsePagination(r)
	res, err := h.service.List(r.Context(), skip, limit)
	if err != nil {
		handleServiceError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, res)
}

// CreateUser creates a new user (superuser only).
// @Summary Create user
// @Description Create a new user account (superuser only).
// @Tags Users
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param payload body user.CreateRequest true "User creation payload"
// @Success 201 {object} user.UserPublic
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Failure 403 {object} map[string]string
// @Failure 409 {object} map[string]string
// @Router /api/v1/users [post]
func (h *Handler) CreateUser(w http.ResponseWriter, r *http.Request) {
	var req CreateRequest
	if err := request.DecodeJSON(w, r, &req); err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}
	pub, err := h.service.CreateUser(r.Context(), req)
	if err != nil {
		handleServiceError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusCreated, pub)
}

// ReadUserByID returns a specific user by ID.
// @Summary Get user by ID
// @Description Retrieve a user by ID (self or superuser).
// @Tags Users
// @Produce json
// @Security BearerAuth
// @Param userID path int true "User ID"
// @Success 200 {object} user.UserPublic
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Failure 403 {object} map[string]string
// @Failure 404 {object} map[string]string
// @Router /api/v1/users/{userID} [get]
func (h *Handler) ReadUserByID(w http.ResponseWriter, r *http.Request) {
	actor, ok := middleware.AuthUserFromContext(r.Context())
	if !ok {
		writeDetail(w, http.StatusUnauthorized, "Not authenticated")
		return
	}
	targetID, err := uuid.Parse(chi.URLParam(r, "userID"))
	if err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid user ID")
		return
	}
	pub, err := h.service.GetByID(r.Context(), actor, targetID)
	if err != nil {
		handleServiceError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, pub)
}

// UpdateUser updates a user by ID (superuser only).
// @Summary Update user
// @Description Update a user by ID (superuser only).
// @Tags Users
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param userID path int true "User ID"
// @Param payload body user.UpdateUserRequest true "User update payload"
// @Success 200 {object} user.UserPublic
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Failure 403 {object} map[string]string
// @Failure 404 {object} map[string]string
// @Failure 409 {object} map[string]string
// @Router /api/v1/users/{userID} [patch]
func (h *Handler) UpdateUser(w http.ResponseWriter, r *http.Request) {
	targetID, err := uuid.Parse(chi.URLParam(r, "userID"))
	if err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid user ID")
		return
	}
	var req UpdateUserRequest
	if err := request.DecodeJSON(w, r, &req); err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}
	pub, err := h.service.UpdateUser(r.Context(), targetID, req)
	if err != nil {
		handleServiceError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, pub)
}

// DeleteUser deletes a user by ID (superuser only).
// @Summary Delete user
// @Description Delete a user by ID (superuser only).
// @Tags Users
// @Produce json
// @Security BearerAuth
// @Param userID path int true "User ID"
// @Success 200 {object} map[string]string
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Failure 403 {object} map[string]string
// @Failure 404 {object} map[string]string
// @Router /api/v1/users/{userID} [delete]
func (h *Handler) DeleteUser(w http.ResponseWriter, r *http.Request) {
	actor, ok := middleware.AuthUserFromContext(r.Context())
	if !ok {
		writeDetail(w, http.StatusUnauthorized, "Not authenticated")
		return
	}
	targetID, err := uuid.Parse(chi.URLParam(r, "userID"))
	if err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid user ID")
		return
	}
	if err := h.service.DeleteUser(r.Context(), actor, targetID); err != nil {
		handleServiceError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]string{"message": "User deleted successfully"})
}

// VerifyEmail validates an email confirmation token and returns fresh auth tokens.
func (h *Handler) VerifyEmail(w http.ResponseWriter, r *http.Request) {
	var req VerifyEmailRequest
	if err := request.DecodeJSON(w, r, &req); err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}
	tok, err := h.service.VerifyEmail(r.Context(), req.Token)
	if err != nil {
		handleServiceError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, tok)
}

// ResendVerification dispatches a new verification email if the account is unverified.
func (h *Handler) ResendVerification(w http.ResponseWriter, r *http.Request) {
	var req ResendVerificationRequest
	if err := request.DecodeJSON(w, r, &req); err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}
	_ = h.service.ResendVerification(r.Context(), req.Email)
	respond.JSON(w, http.StatusOK, map[string]string{
		"message": "If that email is registered and unverified, we sent a confirmation link",
	})
}

// OAuthProviders lists all configured external OAuth2/OIDC providers.
func (h *Handler) OAuthProviders(w http.ResponseWriter, _ *http.Request) {
	respond.JSON(w, http.StatusOK, OAuthProvidersResponse{
		Providers: h.service.OAuthProviders(),
	})
}

// OAuthLogin starts an OAuth2+PKCE authorization flow. Pass ?mode=json to receive the auth URL as JSON.
func (h *Handler) OAuthLogin(w http.ResponseWriter, r *http.Request) {
	provider := chi.URLParam(r, "provider")
	redirectURI := r.URL.Query().Get("redirect_uri")
	res, err := h.service.StartOAuth(r.Context(), provider, redirectURI)
	if err != nil {
		handleServiceError(w, r, err)
		return
	}
	if strings.EqualFold(r.URL.Query().Get("mode"), "json") {
		respond.JSON(w, http.StatusOK, res)
		return
	}
	http.Redirect(w, r, res.AuthURL, http.StatusFound)
}

// OAuthCallback completes an OAuth2+PKCE login and returns Bearer + refresh tokens.
func (h *Handler) OAuthCallback(w http.ResponseWriter, r *http.Request) {
	provider := chi.URLParam(r, "provider")
	code := r.URL.Query().Get("code")
	state := r.URL.Query().Get("state")
	tok, err := h.service.CompleteOAuth(r.Context(), provider, code, state)
	if err != nil {
		handleServiceError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, tok)
}

// ListIdentities lists linked external OAuth2/OIDC identities for the authenticated user.
func (h *Handler) ListIdentities(w http.ResponseWriter, r *http.Request) {
	actor, ok := middleware.AuthUserFromContext(r.Context())
	if !ok {
		writeDetail(w, http.StatusUnauthorized, "Not authenticated")
		return
	}
	res, err := h.service.ListIdentities(r.Context(), actor)
	if err != nil {
		handleServiceError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, res)
}

// UnlinkIdentity removes a linked external OAuth2/OIDC identity from the authenticated user.
func (h *Handler) UnlinkIdentity(w http.ResponseWriter, r *http.Request) {
	actor, ok := middleware.AuthUserFromContext(r.Context())
	if !ok {
		writeDetail(w, http.StatusUnauthorized, "Not authenticated")
		return
	}
	provider := chi.URLParam(r, "provider")
	if err := h.service.UnlinkIdentity(r.Context(), actor, provider); err != nil {
		handleServiceError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]string{"message": "Identity unlinked successfully"})
}

func parsePagination(r *http.Request) (skip, limit int) {
	limit = 100
	if s := r.URL.Query().Get("skip"); s != "" {
		if v, err := strconv.Atoi(s); err == nil && v >= 0 {
			skip = v
		}
	}
	if l := r.URL.Query().Get("limit"); l != "" {
		if v, err := strconv.Atoi(l); err == nil && v >= 1 {
			if v > 100 {
				v = 100
			}
			limit = v
		}
	}
	return skip, limit
}

func writeDetail(w http.ResponseWriter, status int, detail string) {
	respond.JSON(w, status, map[string]string{"detail": detail})
}

func handleServiceError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, ErrInvalidRefreshToken):
		writeDetail(w, http.StatusUnauthorized, err.Error())
	case errors.Is(err, ErrInvalidCredentials),
		errors.Is(err, ErrInvalidResetToken),
		errors.Is(err, ErrInvalidConfirmationToken),
		errors.Is(err, ErrInvalidOAuthState),
		errors.Is(err, ErrOAuthEmailMissing),
		errors.Is(err, ErrCannotUnlinkLast):
		writeDetail(w, http.StatusBadRequest, err.Error())
	case errors.Is(err, ErrInactiveUser), errors.Is(err, ErrInvalidPassword), errors.Is(err, ErrInvalidEmail), errors.Is(err, ErrSamePassword):
		writeDetail(w, http.StatusBadRequest, err.Error())
	case errors.Is(err, ErrForbidden), errors.Is(err, ErrSuperuserSelfDelete), errors.Is(err, ErrNotLocalUser):
		writeDetail(w, http.StatusForbidden, err.Error())
	case errors.Is(err, ErrNotFound), errors.Is(err, ErrIdentityNotFound), errors.Is(err, ErrOAuthProviderNotConfigured):
		writeDetail(w, http.StatusNotFound, err.Error())
	case errors.Is(err, ErrEmailConflict), errors.Is(err, ErrIdentityConflict):
		writeDetail(w, http.StatusConflict, err.Error())
	case errors.Is(err, ErrOAuthExchangeFailed):
		writeDetail(w, http.StatusBadGateway, err.Error())
	default:
		slog.ErrorContext(r.Context(), "user handler internal error",
			"method", r.Method,
			"path", r.URL.Path,
			"error", err,
		)
		writeDetail(w, http.StatusInternalServerError, "Internal server error")
	}
}
