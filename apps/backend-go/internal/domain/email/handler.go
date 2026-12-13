package email

import (
	"context"
	"log/slog"
	"net/http"
	"net/mail"
	"strings"

	"github.com/go-chi/chi/v5"

	"codeberg.org/gmhafiz/go8/internal/utility/respond"
)

type Handler struct {
	sender    Sender
	dbPing    func(ctx context.Context) error
}

func NewHandler(sender Sender, dbPing ...func(ctx context.Context) error) *Handler {
	var ping func(ctx context.Context) error
	if len(dbPing) > 0 {
		ping = dbPing[0]
	}
	return &Handler{sender: sender, dbPing: ping}
}

func RegisterHTTPEndPoints(
	router *chi.Mux,
	sender Sender,
	authMiddleware func(http.Handler) http.Handler,
	superuserMiddleware func(http.Handler) http.Handler,
	dbPing ...func(ctx context.Context) error,
) *Handler {
	h := NewHandler(sender, dbPing...)

	router.Route("/api/v1/utils", func(r chi.Router) {
		r.Get("/health-check/", h.HealthCheck)
		r.Get("/health-check", h.HealthCheck)

		r.Group(func(pr chi.Router) {
			if authMiddleware != nil {
				pr.Use(authMiddleware)
			}
			if superuserMiddleware != nil {
				pr.Use(superuserMiddleware)
			}
			pr.Post("/test-email/", h.TestEmail)
			pr.Post("/test-email", h.TestEmail)
		})
	})

	return h
}

// HealthCheck returns true when the API is healthy.
// @Summary Utils health check
// @Description Returns true if the service is healthy.
// @Tags Utils
// @Produce json
// @Success 200 {boolean} bool
// @Router /api/v1/utils/health-check [get]
func (h *Handler) HealthCheck(w http.ResponseWriter, r *http.Request) {
	if h.dbPing != nil {
		if err := h.dbPing(r.Context()); err != nil {
			slog.ErrorContext(r.Context(), "health check database ping failed", "error", err)
			respond.JSON(w, http.StatusServiceUnavailable, map[string]string{"detail": "Database unavailable"})
			return
		}
	}
	respond.JSON(w, http.StatusOK, true)
}

// TestEmail sends a test email to the specified address (superuser only).
// @Summary Send test email
// @Description Send a test email to verify SMTP configuration (superuser only).
// @Tags Utils
// @Produce json
// @Security BearerAuth
// @Param email_to query string true "Recipient email address"
// @Success 201 {object} map[string]string
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Failure 403 {object} map[string]string
// @Router /api/v1/utils/test-email [post]
func (h *Handler) TestEmail(w http.ResponseWriter, r *http.Request) {
	emailTo := strings.TrimSpace(r.URL.Query().Get("email_to"))
	if _, err := mail.ParseAddress(emailTo); err != nil {
		respond.JSON(w, http.StatusBadRequest, map[string]string{"detail": "Invalid email_to query parameter"})
		return
	}
	if !h.sender.Enabled() {
		respond.JSON(w, http.StatusBadRequest, map[string]string{"detail": "Email sending is not configured"})
		return
	}
	msg, err := h.sender.BuildTestEmail(emailTo)
	if err != nil {
		slog.ErrorContext(r.Context(), "failed to render test email template", "error", err)
		respond.JSON(w, http.StatusInternalServerError, map[string]string{"detail": "Failed to render email template"})
		return
	}
	h.sender.SendAsync(emailTo, msg)
	respond.JSON(w, http.StatusCreated, map[string]string{"message": "Test email sent"})
}
