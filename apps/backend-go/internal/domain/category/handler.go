package category

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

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
) *Handler {
	h := NewHandler(service)

	router.Route("/api/v1/categories", func(r chi.Router) {
		if authMW != nil {
			r.Use(authMW)
		}
		r.Get("/", h.List)
		r.Get("/{id}", h.Get)

		r.Group(func(sr chi.Router) {
			if superuserMW != nil {
				sr.Use(superuserMW)
			}
			sr.Post("/", h.Create)
			sr.Put("/{id}", h.Update)
			sr.Delete("/{id}", h.Delete)
		})
	})

	return h
}

func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	skip, limit := parsePagination(r)
	res, err := h.service.List(r.Context(), skip, limit)
	if err != nil {
		handleError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, res)
}

func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid category ID")
		return
	}
	c, err := h.service.Get(r.Context(), id)
	if err != nil {
		handleError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, c)
}

func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	var req CreateRequest
	if err := request.DecodeJSON(w, r, &req); err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}
	c, err := h.service.Create(r.Context(), req)
	if err != nil {
		handleError(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, c)
}

func (h *Handler) Update(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid category ID")
		return
	}
	var req UpdateRequest
	if err := request.DecodeJSON(w, r, &req); err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}
	c, err := h.service.Update(r.Context(), id, req)
	if err != nil {
		handleError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, c)
}

func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid category ID")
		return
	}
	if err := h.service.Delete(r.Context(), id); err != nil {
		handleError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]string{"message": "Category deleted successfully"})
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

func handleError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ErrInvalidName), errors.Is(err, ErrInvalidSlug), errors.Is(err, ErrInvalidDesc):
		writeDetail(w, http.StatusBadRequest, err.Error())
	case errors.Is(err, ErrNotFound):
		writeDetail(w, http.StatusNotFound, err.Error())
	case errors.Is(err, ErrConflict), errors.Is(err, ErrInUse):
		writeDetail(w, http.StatusConflict, err.Error())
	default:
		writeDetail(w, http.StatusInternalServerError, "Internal server error")
	}
}
