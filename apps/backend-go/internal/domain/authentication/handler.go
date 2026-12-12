package authentication

import (
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/alexedwards/argon2id"
	"github.com/gmhafiz/scs/v2"

	"codeberg.org/gmhafiz/go8/internal/middleware"
	"codeberg.org/gmhafiz/go8/internal/utility/param"
	"codeberg.org/gmhafiz/go8/internal/utility/request"
	"codeberg.org/gmhafiz/go8/internal/utility/respond"
)

const (
	minPasswordLength = 13
)

var (
	ErrEmailRequired  = errors.New("email is required")
	ErrPasswordLength = fmt.Errorf("password must be at least %d characters", minPasswordLength)
)

type Handler struct {
	repo    Repo
	session *scs.SessionManager
}

// Register creates a new session-auth user account.
// @Summary Session register
// @Description Register a new user account for cookie-based session authentication.
// @Tags Session Auth
// @Accept json
// @Produce json
// @Param payload body authentication.RegisterRequest true "Registration payload"
// @Success 201
// @Failure 400 {object} map[string]string
// @Router /api/v1/register [post]
func (h *Handler) Register(w http.ResponseWriter, r *http.Request) {
	var req RegisterRequest
	err := request.DecodeJSON(w, r, &req)
	if err != nil {
		respond.Error(w, http.StatusBadRequest, nil)
		return
	}
	req.Email = strings.Trim(req.Email, " ")
	req.Password = strings.Trim(req.Password, " ")

	if req.Email == "" {
		respond.Error(w, http.StatusBadRequest, ErrEmailRequired)
		return
	}

	if len(req.Password) < minPasswordLength {
		respond.Error(w, http.StatusBadRequest, ErrPasswordLength)
		return
	}

	hashedPassword, err := argon2id.CreateHash(req.Password, argon2id.DefaultParams)
	if err != nil {
		respond.Error(w, http.StatusInternalServerError, nil)
		return
	}

	if err := h.repo.Register(r.Context(), req.FirstName, req.LastName, req.Email, hashedPassword); err != nil {
		respond.Error(w, http.StatusBadRequest, err)
		return
	}

	respond.Status(w, http.StatusCreated)
}

// Login creates a new authenticated session cookie.
// @Summary Session login
// @Description Authenticate with email and password and start a cookie session.
// @Tags Session Auth
// @Accept json
// @Produce json
// @Param payload body authentication.LoginRequest true "Login payload"
// @Success 200
// @Failure 400 {object} map[string]string
// @Failure 401
// @Router /api/v1/login [post]
func (h *Handler) Login(w http.ResponseWriter, r *http.Request) {
	var req LoginRequest
	err := request.DecodeJSON(w, r, &req)
	if err != nil {
		respond.Error(w, http.StatusBadRequest, nil)
		return
	}

	ctx := r.Context()

	user, match, err := h.repo.Login(ctx, req)
	if err != nil || !match || user == nil {
		respond.Status(w, http.StatusUnauthorized)
		return
	}

	if err := h.session.RenewToken(ctx); err != nil {
		respond.Error(w, http.StatusInternalServerError, err)
		return
	}

	h.session.Put(ctx, string(middleware.KeyID), user.ID)

	respond.Status(w, http.StatusOK)
}

// Protected returns a test response for authenticated session users.
// @Summary Session protected endpoint
// @Description Verify cookie session authentication.
// @Tags Session Auth
// @Produce json
// @Success 200 {object} map[string]string
// @Failure 401
// @Router /api/v1/restricted [get]
func (h *Handler) Protected(w http.ResponseWriter, _ *http.Request) {
	respond.JSON(w, http.StatusOK, map[string]string{"success": "yup!"})
}

// Me returns the current session user ID.
// @Summary Session current user
// @Description Return the user ID stored in the active session.
// @Tags Session Auth
// @Produce json
// @Success 200 {object} map[string]any
// @Failure 401
// @Router /api/v1/restricted/me [get]
func (h *Handler) Me(w http.ResponseWriter, r *http.Request) {
	userID := h.session.Get(r.Context(), string(middleware.KeyID))

	respond.JSON(w, http.StatusOK, map[string]any{"user_id": userID})
}

// Logout destroys the current session.
// @Summary Session logout
// @Description Destroy the active cookie session.
// @Tags Session Auth
// @Success 200
// @Failure 400
// @Router /api/v1/logout [post]
func (h *Handler) Logout(w http.ResponseWriter, r *http.Request) {
	err := h.session.Destroy(r.Context())
	if err != nil {
		respond.Status(w, http.StatusBadRequest)
		return
	}
}

// ForceLogout terminates all sessions for a target user ID.
// @Summary Force logout user
// @Description Force-logout a user by ID (super admin session only).
// @Tags Session Auth
// @Produce json
// @Param userID path int true "Target User ID"
// @Success 200
// @Failure 403
// @Failure 500 {object} map[string]string
// @Router /api/v1/restricted/logout/{userID} [post]
func (h *Handler) ForceLogout(w http.ResponseWriter, r *http.Request) {
	// Authorization is needed to ensure that only super admin can force delete
	currUser := h.session.Get(r.Context(), string(middleware.KeyID))
	currID, ok := currUser.(uint64)
	if !ok || currID != 1 {
		respond.Status(w, http.StatusForbidden)
		return
	}

	userID, err := param.UInt64(r, "userID")
	if err != nil {
		respond.Status(w, http.StatusInternalServerError)
		return
	}

	loggedOut, err := h.repo.Logout(r.Context(), userID)
	if err != nil {
		respond.Status(w, http.StatusInternalServerError)
		return
	}

	if !loggedOut {
		respond.JSON(w, http.StatusInternalServerError, map[string]string{"message": "unable to log out"})
	}
}

// Csrf stores a new csrf token in the database.
// For a Data modifying requests in <form action="" method="POST"> including PUT and PATCH,
// this csrf token needs to be attached along in the HTML along.
// Then check in this API for its existence.
// @Summary Generate CSRF token
// @Description Generate and store a new CSRF token for the active session.
// @Tags Session Auth
// @Produce json
// @Success 200 {object} authentication.RespondCsrf
// @Failure 400 {object} map[string]string
// @Failure 500
// @Router /api/v1/restricted/csrf [get]
func (h *Handler) Csrf(w http.ResponseWriter, r *http.Request) {
	_, ok := h.session.Get(r.Context(), string(middleware.KeyID)).(uint64)
	if !ok {
		respond.Error(w, http.StatusBadRequest, errors.New("you need to be logged in"))
		return
	}

	token, err := h.repo.Csrf(r.Context())
	if err != nil {
		respond.Status(w, http.StatusInternalServerError)
		return
	}

	respond.JSON(w, http.StatusOK, &RespondCsrf{CsrfToken: token})
}

func NewHandler(session *scs.SessionManager, repo Repo) *Handler {
	return &Handler{
		repo:    repo,
		session: session,
	}
}
