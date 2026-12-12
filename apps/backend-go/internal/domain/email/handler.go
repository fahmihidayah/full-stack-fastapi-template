package email

import (
	"net/http"
	"net/mail"
	"strings"

	"github.com/go-chi/chi/v5"

	"codeberg.org/gmhafiz/go8/internal/utility/respond"
)

type Handler struct {
	sender Sender
}

func NewHandler(sender Sender) *Handler {
	return &Handler{sender: sender}
}

func RegisterHTTPEndPoints(
	router *chi.Mux,
	sender Sender,
	authMiddleware func(http.Handler) http.Handler,
	superuserMiddleware func(http.Handler) http.Handler,
) *Handler {
	h := NewHandler(sender)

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

func (h *Handler) HealthCheck(w http.ResponseWriter, _ *http.Request) {
	respond.JSON(w, http.StatusOK, true)
}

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
		respond.JSON(w, http.StatusInternalServerError, map[string]string{"detail": "Failed to render email template"})
		return
	}
	h.sender.SendAsync(emailTo, msg)
	respond.JSON(w, http.StatusCreated, map[string]string{"message": "Test email sent"})
}
