package user

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"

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
		r.Post("/api/v1/password-recovery/{email}", h.RecoverPassword)
		r.Post("/api/v1/reset-password/", h.ResetPassword)
		r.Post("/api/v1/reset-password", h.ResetPassword)
		r.Post("/api/v1/users/signup", h.Signup)
	})

	// Authenticated routes
	router.Group(func(r chi.Router) {
		if authMW != nil {
			r.Use(authMW)
		}
		r.Post("/api/v1/login/test-token", h.TestToken)

		r.Route("/api/v1/users", func(ur chi.Router) {
			ur.Get("/me", h.ReadUserMe)
			ur.Patch("/me", h.UpdateUserMe)
			ur.Patch("/me/password", h.UpdatePasswordMe)
			ur.Delete("/me", h.DeleteUserMe)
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

		r.Group(func(sr chi.Router) {
			if superuserMW != nil {
				sr.Use(superuserMW)
			}
			sr.Post("/api/v1/password-recovery-html-content/{email}", h.RecoverPasswordHTML)
		})
	})

	return h
}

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
		handleServiceError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, tok)
}

func (h *Handler) TestToken(w http.ResponseWriter, r *http.Request) {
	actor, ok := middleware.AuthUserFromContext(r.Context())
	if !ok {
		writeDetail(w, http.StatusUnauthorized, "Not authenticated")
		return
	}
	pub, err := h.service.GetByID(r.Context(), actor, actor.ID)
	if err != nil {
		handleServiceError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, pub)
}

func (h *Handler) RecoverPassword(w http.ResponseWriter, r *http.Request) {
	emailAddr := chi.URLParam(r, "email")
	_ = h.service.RecoverPassword(r.Context(), emailAddr)
	respond.JSON(w, http.StatusOK, map[string]string{
		"message": "If that email is registered, we sent a password recovery link",
	})
}

func (h *Handler) RecoverPasswordHTML(w http.ResponseWriter, r *http.Request) {
	emailAddr := chi.URLParam(r, "email")
	msg, err := h.service.RecoverPasswordHTML(r.Context(), emailAddr)
	if err != nil {
		handleServiceError(w, err)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("subject", msg.Subject)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(msg.HTMLContent))
}

func (h *Handler) ResetPassword(w http.ResponseWriter, r *http.Request) {
	var req ResetPasswordRequest
	if err := request.DecodeJSON(w, r, &req); err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}
	if err := h.service.ResetPassword(r.Context(), req); err != nil {
		handleServiceError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]string{"message": "Password updated successfully"})
}

func (h *Handler) Signup(w http.ResponseWriter, r *http.Request) {
	var req RegisterRequest
	if err := request.DecodeJSON(w, r, &req); err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}
	pub, err := h.service.Signup(r.Context(), req)
	if err != nil {
		handleServiceError(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, pub)
}

func (h *Handler) ReadUserMe(w http.ResponseWriter, r *http.Request) {
	actor, ok := middleware.AuthUserFromContext(r.Context())
	if !ok {
		writeDetail(w, http.StatusUnauthorized, "Not authenticated")
		return
	}
	pub, err := h.service.GetByID(r.Context(), actor, actor.ID)
	if err != nil {
		handleServiceError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, pub)
}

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
		handleServiceError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, pub)
}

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
		handleServiceError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]string{"message": "Password updated successfully"})
}

func (h *Handler) DeleteUserMe(w http.ResponseWriter, r *http.Request) {
	actor, ok := middleware.AuthUserFromContext(r.Context())
	if !ok {
		writeDetail(w, http.StatusUnauthorized, "Not authenticated")
		return
	}
	if err := h.service.DeleteMe(r.Context(), actor); err != nil {
		handleServiceError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]string{"message": "User deleted successfully"})
}

func (h *Handler) ReadUsers(w http.ResponseWriter, r *http.Request) {
	skip, limit := parsePagination(r)
	res, err := h.service.List(r.Context(), skip, limit)
	if err != nil {
		handleServiceError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, res)
}

func (h *Handler) CreateUser(w http.ResponseWriter, r *http.Request) {
	var req CreateRequest
	if err := request.DecodeJSON(w, r, &req); err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}
	pub, err := h.service.CreateUser(r.Context(), req)
	if err != nil {
		handleServiceError(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, pub)
}

func (h *Handler) ReadUserByID(w http.ResponseWriter, r *http.Request) {
	actor, ok := middleware.AuthUserFromContext(r.Context())
	if !ok {
		writeDetail(w, http.StatusUnauthorized, "Not authenticated")
		return
	}
	targetID, err := strconv.ParseUint(chi.URLParam(r, "userID"), 10, 64)
	if err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid user ID")
		return
	}
	pub, err := h.service.GetByID(r.Context(), actor, targetID)
	if err != nil {
		handleServiceError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, pub)
}

func (h *Handler) UpdateUser(w http.ResponseWriter, r *http.Request) {
	targetID, err := strconv.ParseUint(chi.URLParam(r, "userID"), 10, 64)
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
		handleServiceError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, pub)
}

func (h *Handler) DeleteUser(w http.ResponseWriter, r *http.Request) {
	actor, ok := middleware.AuthUserFromContext(r.Context())
	if !ok {
		writeDetail(w, http.StatusUnauthorized, "Not authenticated")
		return
	}
	targetID, err := strconv.ParseUint(chi.URLParam(r, "userID"), 10, 64)
	if err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid user ID")
		return
	}
	if err := h.service.DeleteUser(r.Context(), actor, targetID); err != nil {
		handleServiceError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]string{"message": "User deleted successfully"})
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

func handleServiceError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ErrInvalidCredentials), errors.Is(err, ErrInvalidResetToken):
		writeDetail(w, http.StatusBadRequest, err.Error())
	case errors.Is(err, ErrInactiveUser), errors.Is(err, ErrInvalidPassword), errors.Is(err, ErrInvalidEmail), errors.Is(err, ErrSamePassword):
		writeDetail(w, http.StatusBadRequest, err.Error())
	case errors.Is(err, ErrForbidden), errors.Is(err, ErrSuperuserSelfDelete):
		writeDetail(w, http.StatusForbidden, err.Error())
	case errors.Is(err, ErrNotFound):
		writeDetail(w, http.StatusNotFound, err.Error())
	case errors.Is(err, ErrEmailConflict):
		writeDetail(w, http.StatusConflict, err.Error())
	default:
		writeDetail(w, http.StatusInternalServerError, "Internal server error")
	}
}
