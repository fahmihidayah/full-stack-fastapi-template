package category_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"codeberg.org/gmhafiz/go8/internal/domain/category"
	"codeberg.org/gmhafiz/go8/internal/middleware"
)

type memCatRepo struct {
	items map[uuid.UUID]category.Category
}

func newMemCatRepo() *memCatRepo {
	return &memCatRepo{items: map[uuid.UUID]category.Category{}}
}

func (m *memCatRepo) Create(_ context.Context, c *category.Category) (*category.Category, error) {
	for _, existing := range m.items {
		if strings.EqualFold(existing.Name, c.Name) || strings.EqualFold(existing.Slug, c.Slug) {
			return nil, category.ErrConflict
		}
	}
	m.items[c.ID] = *c
	cp := *c
	return &cp, nil
}

func (m *memCatRepo) GetByID(_ context.Context, id uuid.UUID) (*category.Category, error) {
	c, ok := m.items[id]
	if !ok {
		return nil, category.ErrNotFound
	}
	return &c, nil
}

func (m *memCatRepo) List(_ context.Context, _, _ int) ([]category.Category, int, error) {
	out := make([]category.Category, 0, len(m.items))
	for _, c := range m.items {
		out = append(out, c)
	}
	return out, len(out), nil
}

func (m *memCatRepo) Update(_ context.Context, c *category.Category) (*category.Category, error) {
	if _, ok := m.items[c.ID]; !ok {
		return nil, category.ErrNotFound
	}
	m.items[c.ID] = *c
	cp := *c
	return &cp, nil
}

func (m *memCatRepo) Delete(_ context.Context, id uuid.UUID) error {
	if _, ok := m.items[id]; !ok {
		return category.ErrNotFound
	}
	delete(m.items, id)
	return nil
}

func TestSlugify(t *testing.T) {
	assert.Equal(t, "go-backend-tips", category.Slugify("  Go & Backend Tips!! "))
	assert.Equal(t, "", category.Slugify("!!!"))
}

func TestCategoryHandlersCRUDAndPermissions(t *testing.T) {
	repo := newMemCatRepo()
	svc := category.NewService(repo)

	currentActor := &middleware.AuthUser{ID: uuid.New(), IsActive: true, IsSuperuser: true}
	injectAuth := func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			next.ServeHTTP(w, r.WithContext(middleware.WithAuthUser(r.Context(), currentActor)))
		})
	}

	r := chi.NewRouter()
	category.RegisterHTTPEndPoints(r, svc, injectAuth, middleware.RequireSuperuser)

	// Superuser creates category with auto-slug
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/categories/", strings.NewReader(`{"name":"Tech & AI"}`)))
	require.Equal(t, http.StatusCreated, rec.Code)

	var created category.Category
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &created))
	assert.Equal(t, "tech-ai", created.Slug)

	// Duplicate returns 409
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/categories/", strings.NewReader(`{"name":"Tech & AI"}`)))
	assert.Equal(t, http.StatusConflict, rec.Code)

	// Non-superuser can list/get but cannot create/delete
	currentActor = &middleware.AuthUser{ID: uuid.New(), IsActive: true, IsSuperuser: false}
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/categories/", nil))
	assert.Equal(t, http.StatusOK, rec.Code)

	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodDelete, "/api/v1/categories/"+created.ID.String(), nil))
	assert.Equal(t, http.StatusForbidden, rec.Code)

	// Superuser can update & delete
	currentActor = &middleware.AuthUser{ID: uuid.New(), IsActive: true, IsSuperuser: true}
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPut, "/api/v1/categories/"+created.ID.String(), strings.NewReader(`{"name":"AI Systems"}`)))
	assert.Equal(t, http.StatusOK, rec.Code)

	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodDelete, "/api/v1/categories/"+created.ID.String(), nil))
	assert.Equal(t, http.StatusOK, rec.Code)
}
