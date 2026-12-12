package media

import (
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"codeberg.org/gmhafiz/go8/internal/middleware"
	"codeberg.org/gmhafiz/go8/internal/utility/request"
	"codeberg.org/gmhafiz/go8/internal/utility/respond"
)

var unsafeInlineMIMETypes = map[string]bool{
	"text/html":              true,
	"application/xhtml+xml":  true,
	"image/svg+xml":          true,
	"application/javascript": true,
	"text/javascript":        true,
	"application/xml":        true,
	"text/xml":               true,
}

type Handler struct {
	service    *Service
	maxBytesMB int64
}

func NewHandler(service *Service, maxBytesMB int64) *Handler {
	if maxBytesMB <= 0 {
		maxBytesMB = 10
	}
	return &Handler{
		service:    service,
		maxBytesMB: maxBytesMB,
	}
}

func RegisterHTTPEndPoints(
	router *chi.Mux,
	service *Service,
	maxBytesMB int64,
	authMW func(http.Handler) http.Handler,
) *Handler {
	h := NewHandler(service, maxBytesMB)

	router.Route("/api/v1/media", func(r chi.Router) {
		r.Get("/", h.List)
		r.Get("/{id}", h.Get)
		r.Get("/{id}/file", h.Download)

		r.Group(func(pr chi.Router) {
			if authMW != nil {
				pr.Use(authMW)
			}
			pr.Post("/", h.Upload)
			pr.Patch("/{id}", h.Update)
			pr.Post("/{id}/convert-webp", h.ConvertWebP)
			pr.Delete("/{id}", h.Delete)
		})
	})

	return h
}

func (h *Handler) Upload(w http.ResponseWriter, r *http.Request) {
	actor, ok := middleware.AuthUserFromContext(r.Context())
	if !ok {
		writeDetail(w, http.StatusUnauthorized, "Not authenticated")
		return
	}

	maxBytes := h.maxBytesMB * 1024 * 1024
	r.Body = http.MaxBytesReader(w, r.Body, maxBytes+1024*1024)
	if err := r.ParseMultipartForm(1 << 20); err != nil {
		if strings.Contains(err.Error(), "request body too large") {
			writeDetail(w, http.StatusRequestEntityTooLarge, fmt.Sprintf("File exceeds maximum size of %d MB", h.maxBytesMB))
			return
		}
		writeDetail(w, http.StatusBadRequest, "Invalid multipart form data")
		return
	}
	defer func() {
		if r.MultipartForm != nil {
			_ = r.MultipartForm.RemoveAll()
		}
	}()

	file, header, err := r.FormFile("file")
	if err != nil {
		writeDetail(w, http.StatusBadRequest, "Missing 'file' form field")
		return
	}
	defer file.Close()

	data, err := readBounded(file, maxBytes)
	if err != nil {
		writeDetail(w, http.StatusRequestEntityTooLarge, fmt.Sprintf("File exceeds maximum size of %d MB", h.maxBytesMB))
		return
	}

	var altText *string
	if v := strings.TrimSpace(r.FormValue("alt_text")); v != "" {
		if len(v) > 255 {
			writeDetail(w, http.StatusBadRequest, "alt_text must be at most 255 characters")
			return
		}
		altText = &v
	}

	var convertPtr *bool
	if v := strings.TrimSpace(r.FormValue("convert_to_webp")); v != "" {
		if b, err := strconv.ParseBool(v); err == nil {
			convertPtr = &b
		}
	}

	pub, err := h.service.Upload(r.Context(), actor, UploadOptions{
		Filename:      header.Filename,
		ContentType:   header.Header.Get("Content-Type"),
		Data:          data,
		AltText:       altText,
		ConvertToWebP: convertPtr,
	})
	if err != nil {
		handleError(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, pub)
}

func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	skip, limit := parsePagination(r)
	prefix := r.URL.Query().Get("content_type_prefix")
	res, err := h.service.List(r.Context(), prefix, skip, limit)
	if err != nil {
		handleError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, res)
}

func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid media ID")
		return
	}
	pub, err := h.service.Get(r.Context(), id)
	if err != nil {
		handleError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, pub)
}

func (h *Handler) Download(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid media ID")
		return
	}
	m, data, err := h.service.Download(r.Context(), id)
	if err != nil {
		handleError(w, err)
		return
	}

	safeName := sanitizeFilename(m.Filename)
	baseMime := strings.ToLower(strings.TrimSpace(strings.Split(m.ContentType, ";")[0]))
	disposition := "inline"
	if unsafeInlineMIMETypes[baseMime] {
		disposition = "attachment"
	}

	w.Header().Set("Content-Type", m.ContentType)
	w.Header().Set("Content-Disposition", fmt.Sprintf(`%s; filename="%s"`, disposition, safeName))
	w.Header().Set("Content-Length", strconv.Itoa(len(data)))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

func (h *Handler) Update(w http.ResponseWriter, r *http.Request) {
	actor, ok := middleware.AuthUserFromContext(r.Context())
	if !ok {
		writeDetail(w, http.StatusUnauthorized, "Not authenticated")
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid media ID")
		return
	}
	var req UpdateRequest
	if err := request.DecodeJSON(w, r, &req); err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}
	pub, err := h.service.Update(r.Context(), actor, id, req)
	if err != nil {
		handleError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, pub)
}

func (h *Handler) ConvertWebP(w http.ResponseWriter, r *http.Request) {
	actor, ok := middleware.AuthUserFromContext(r.Context())
	if !ok {
		writeDetail(w, http.StatusUnauthorized, "Not authenticated")
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid media ID")
		return
	}
	pub, err := h.service.ConvertExistingToWebP(r.Context(), actor, id)
	if err != nil {
		handleError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, pub)
}

func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	actor, ok := middleware.AuthUserFromContext(r.Context())
	if !ok {
		writeDetail(w, http.StatusUnauthorized, "Not authenticated")
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeDetail(w, http.StatusBadRequest, "Invalid media ID")
		return
	}
	if err := h.service.Delete(r.Context(), actor, id); err != nil {
		handleError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]string{"message": "Media deleted successfully"})
}

func readBounded(r io.Reader, maxBytes int64) ([]byte, error) {
	limited := io.LimitReader(r, maxBytes+1)
	data, err := io.ReadAll(limited)
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > maxBytes {
		return nil, errors.New("file exceeds maximum allowed size")
	}
	return data, nil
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
	case errors.Is(err, ErrEmptyFile), errors.Is(err, ErrInvalidImage), errors.Is(err, ErrNotAnImage), errors.Is(err, ErrAlreadyWebP), errors.Is(err, ErrInvalidFilename):
		writeDetail(w, http.StatusBadRequest, err.Error())
	case errors.Is(err, ErrForbidden):
		writeDetail(w, http.StatusForbidden, err.Error())
	case errors.Is(err, ErrNotFound), errors.Is(err, ErrStorageNotFound):
		writeDetail(w, http.StatusNotFound, err.Error())
	default:
		writeDetail(w, http.StatusInternalServerError, "Internal server error")
	}
}
