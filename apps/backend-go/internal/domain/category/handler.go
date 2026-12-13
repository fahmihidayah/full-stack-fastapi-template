package category

import (
	"errors"
	"log/slog"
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
	router.Group(func(r chi.Router) {
		if authMW != nil {
			r.Use(authMW)
		}
		r.Get("/api/v1/categories", h.List)
		r.Group(func(sr chi.Router) {
			if superuserMW != nil {
				sr.Use(superuserMW)
			}
			sr.Post("/api/v1/categories", h.Create)
		})
	})

	return h
}

// List returns all categories with pagination.
// @Summary List categories
// @Description Retrieve a paginated list of categories.
// @Tags Categories
// @Produce json
// @Security BearerAuth
// @Param skip query int false "Number of records to skip" default(0)
// @Param limit query int false "Maximum number of records to return" default(100)
// @Success 200 {object} category.CategoriesPublic
// @Failure 401 {object} map[string]string
// @Router /api/v1/categories [get]
func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	skip, limit := parsePagination(r)
	res, err := h.service.List(r.Context(), skip, limit)
	if err != nil {
		handleError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, res)
}

// Get returns a single category by UUID.
// @Summary Get category
// @Description Retrieve a category by UUID.
// @Tags Categories
// @Produce json
// @Security BearerAuth
// @Param id path string true "Category UUID"
// @Success 200 {object} category.Category
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Failure 404 {object} map[string]string
// @Router /api/v1/categories/{id} [get]
func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid category ID")
		return
	}
	c, err := h.service.Get(r.Context(), id)
	if err != nil {
		handleError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, c)
}

// Create creates a new category (superuser only).
// @Summary Create category
// @Description Create a new category (superuser only).
// @Tags Categories
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param payload body category.CreateRequest true "Category creation payload"
// @Success 201 {object} category.Category
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Failure 403 {object} map[string]string
// @Failure 409 {object} map[string]string
// @Router /api/v1/categories [post]
func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	var req CreateRequest
	if err := request.DecodeJSON(w, r, &req); err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}
	c, err := h.service.Create(r.Context(), req)
	if err != nil {
		handleError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusCreated, c)
}

// Update updates a category by UUID (superuser only).
// @Summary Update category
// @Description Update a category by UUID (superuser only).
// @Tags Categories
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path string true "Category UUID"
// @Param payload body category.UpdateRequest true "Category update payload"
// @Success 200 {object} category.Category
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Failure 403 {object} map[string]string
// @Failure 404 {object} map[string]string
// @Failure 409 {object} map[string]string
// @Router /api/v1/categories/{id} [put]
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
		handleError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, c)
}

// Delete deletes a category by UUID (superuser only).
// @Summary Delete category
// @Description Delete a category by UUID (superuser only).
// @Tags Categories
// @Produce json
// @Security BearerAuth
// @Param id path string true "Category UUID"
// @Success 200 {object} map[string]string
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Failure 403 {object} map[string]string
// @Failure 404 {object} map[string]string
// @Failure 409 {object} map[string]string
// @Router /api/v1/categories/{id} [delete]
func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid category ID")
		return
	}
	if err := h.service.Delete(r.Context(), id); err != nil {
		handleError(w, r, err)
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

func handleError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, ErrInvalidName), errors.Is(err, ErrInvalidSlug), errors.Is(err, ErrInvalidDesc):
		writeDetail(w, http.StatusBadRequest, err.Error())
	case errors.Is(err, ErrNotFound):
		writeDetail(w, http.StatusNotFound, err.Error())
	case errors.Is(err, ErrConflict), errors.Is(err, ErrInUse):
		writeDetail(w, http.StatusConflict, err.Error())
	default:
		slog.ErrorContext(r.Context(), "category handler internal error",
			"method", r.Method,
			"path", r.URL.Path,
			"error", err,
		)
		writeDetail(w, http.StatusInternalServerError, "Internal server error")
	}
}
