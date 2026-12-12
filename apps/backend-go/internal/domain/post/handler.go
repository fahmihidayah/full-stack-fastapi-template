package post

import (
	"errors"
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
			pr.Patch("/{id}", h.Update)
			pr.Delete("/{id}", h.Delete)
		})
	})

	return h
}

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
		aid, err := strconv.ParseUint(rawAuthor, 10, 64)
		if err != nil {
			writeDetail(w, http.StatusBadRequest, "Invalid author_id")
			return
		}
		f.AuthorID = &aid
	}

	res, err := h.service.List(r.Context(), actor, f)
	if err != nil {
		handleError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, res)
}

func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	actor, _ := middleware.AuthUserFromContext(r.Context())
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid post ID")
		return
	}
	res, err := h.service.Get(r.Context(), actor, id)
	if err != nil {
		handleError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, res)
}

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
		handleError(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, res)
}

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
		handleError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, res)
}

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
		handleError(w, err)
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

func handleError(w http.ResponseWriter, err error) {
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
		writeDetail(w, http.StatusInternalServerError, "Internal server error")
	}
}
