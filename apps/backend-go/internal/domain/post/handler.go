package post

import (
	"errors"
	"log/slog"
	"net/http"
	"strconv"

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
	optionalAuthMW func(http.Handler) http.Handler,
) *Handler {
	h := NewHandler(service)

	router.Route("/api/v1/posts", func(r chi.Router) {
		r.Group(func(pub chi.Router) {
			if optionalAuthMW != nil {
				pub.Use(optionalAuthMW)
			}
			pub.Get("/", h.List)
			pub.Get("/{id}", h.Get)
		})

		r.Group(func(pr chi.Router) {
			if authMW != nil {
				pr.Use(authMW)
			}
			pr.Post("/", h.Create)
			pr.Put("/{id}", h.Update)
			pr.Patch("/{id}", h.Update)
			pr.Delete("/{id}", h.Delete)
		})
	})
	// Non-trailing-slash aliases
	router.Group(func(pub chi.Router) {
		if optionalAuthMW != nil {
			pub.Use(optionalAuthMW)
		}
		pub.Get("/api/v1/posts", h.List)
	})
	router.Group(func(pr chi.Router) {
		if authMW != nil {
			pr.Use(authMW)
		}
		pr.Post("/api/v1/posts", h.Create)
	})

	return h
}

// List returns posts with optional filtering and pagination.
// @Summary List posts
// @Description Retrieve a paginated list of posts. Anonymous callers see published posts; authenticated callers also see their own drafts (superusers see all).
// @Tags Posts
// @Produce json
// @Param q query string false "Search query"
// @Param category_id query string false "Filter by category UUID"
// @Param status query string false "Filter by status (draft or published)" Enums(draft, published)
// @Param author_id query int false "Filter by author ID"
// @Param skip query int false "Number of records to skip" default(0)
// @Param limit query int false "Maximum number of records to return" default(100)
// @Success 200 {object} post.PostsPublic
// @Failure 400 {object} map[string]string
// @Router /api/v1/posts [get]
func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	actor, _ := middleware.AuthUserFromContext(r.Context())
	skip, limit := parsePagination(r)

	f := ListFilter{
		Search: r.URL.Query().Get("q"),
		Skip:   skip,
		Limit:  limit,
	}
	if rawCat := r.URL.Query().Get("category_id"); rawCat != "" {
		catID, err := uuid.Parse(rawCat)
		if err != nil {
			writeDetail(w, http.StatusBadRequest, "Invalid category_id")
			return
		}
		f.CategoryID = &catID
	}
	if rawStatus := r.URL.Query().Get("status"); rawStatus != "" {
		st := Status(rawStatus)
		if !st.Valid() {
			writeDetail(w, http.StatusBadRequest, ErrInvalidStatus.Error())
			return
		}
		f.Status = &st
	}
	if rawAuthor := r.URL.Query().Get("author_id"); rawAuthor != "" {
		aid, err := uuid.Parse(rawAuthor)
		if err != nil {
			writeDetail(w, http.StatusBadRequest, "Invalid author_id")
			return
		}
		f.AuthorID = &aid
	}

	res, err := h.service.List(r.Context(), actor, f)
	if err != nil {
		handleError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, res)
}

// Get returns a single post by UUID.
// @Summary Get post
// @Description Retrieve a single post with full content by UUID.
// @Tags Posts
// @Produce json
// @Param id path string true "Post UUID"
// @Success 200 {object} post.PostPublic
// @Failure 400 {object} map[string]string
// @Failure 403 {object} map[string]string
// @Failure 404 {object} map[string]string
// @Router /api/v1/posts/{id} [get]
func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	actor, _ := middleware.AuthUserFromContext(r.Context())
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid post ID")
		return
	}
	res, err := h.service.Get(r.Context(), actor, id)
	if err != nil {
		handleError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, res)
}

// Create creates a new post.
// @Summary Create post
// @Description Create a new post authored by the authenticated user.
// @Tags Posts
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param payload body post.CreateRequest true "Post creation payload"
// @Success 201 {object} post.PostPublic
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Failure 404 {object} map[string]string
// @Router /api/v1/posts [post]
func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	actor, ok := middleware.AuthUserFromContext(r.Context())
	if !ok {
		writeDetail(w, http.StatusUnauthorized, "Not authenticated")
		return
	}
	var req CreateRequest
	if err := request.DecodeJSON(w, r, &req); err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}
	res, err := h.service.Create(r.Context(), actor, req)
	if err != nil {
		handleError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusCreated, res)
}

// Update updates an existing post by UUID.
// @Summary Update post
// @Description Update a post (author or superuser).
// @Tags Posts
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path string true "Post UUID"
// @Param payload body post.UpdateRequest true "Post update payload"
// @Success 200 {object} post.PostPublic
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Failure 403 {object} map[string]string
// @Failure 404 {object} map[string]string
// @Router /api/v1/posts/{id} [patch]
func (h *Handler) Update(w http.ResponseWriter, r *http.Request) {
	actor, ok := middleware.AuthUserFromContext(r.Context())
	if !ok {
		writeDetail(w, http.StatusUnauthorized, "Not authenticated")
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid post ID")
		return
	}
	var req UpdateRequest
	if err := request.DecodeJSON(w, r, &req); err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}
	res, err := h.service.Update(r.Context(), actor, id, req)
	if err != nil {
		handleError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, res)
}

// Delete deletes a post by UUID.
// @Summary Delete post
// @Description Delete a post (author or superuser).
// @Tags Posts
// @Produce json
// @Security BearerAuth
// @Param id path string true "Post UUID"
// @Success 200 {object} map[string]string
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Failure 403 {object} map[string]string
// @Failure 404 {object} map[string]string
// @Router /api/v1/posts/{id} [delete]
func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	actor, ok := middleware.AuthUserFromContext(r.Context())
	if !ok {
		writeDetail(w, http.StatusUnauthorized, "Not authenticated")
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid post ID")
		return
	}
	if err := h.service.Delete(r.Context(), actor, id); err != nil {
		handleError(w, r, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]string{"message": "Post deleted successfully"})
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
	case errors.Is(err, ErrInvalidTitle), errors.Is(err, ErrInvalidStatus),
		errors.Is(err, ErrContentTooLong), errors.Is(err, ErrInvalidJSON),
		errors.Is(err, ErrInvalidLexical), errors.Is(err, ErrUnsafeURL):
		writeDetail(w, http.StatusBadRequest, err.Error())
	case errors.Is(err, ErrForbidden):
		writeDetail(w, http.StatusForbidden, err.Error())
	case errors.Is(err, ErrNotFound), errors.Is(err, ErrCategoryNotFound):
		writeDetail(w, http.StatusNotFound, err.Error())
	default:
		slog.ErrorContext(r.Context(), "post handler internal error",
			"method", r.Method,
			"path", r.URL.Path,
			"error", err,
		)
		writeDetail(w, http.StatusInternalServerError, "Internal server error")
	}
}
