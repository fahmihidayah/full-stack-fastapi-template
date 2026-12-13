package post_test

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

	"codeberg.org/gmhafiz/go8/internal/domain/post"
	"codeberg.org/gmhafiz/go8/internal/middleware"
)

const validLexical = `{"root":{"type":"root","children":[{"type":"paragraph","children":[{"type":"text","text":"Hello world from Lexical."},{"type":"link","url":"https://example.com","children":[{"type":"text","text":"Docs"}]}]}]}}`

func TestLexicalContentValidationAndDerivedFields(t *testing.T) {
	out, err := post.ValidateContent(validLexical)
	require.NoError(t, err)
	assert.Equal(t, validLexical, out)

	text := post.ExtractText(validLexical)
	assert.Equal(t, "Hello world from Lexical.Docs", text)
	assert.Equal(t, 1, post.ReadingTimeMinutes(text))

	excerpt := post.BuildExcerpt(strings.Repeat("word ", 60), 30)
	require.NotNil(t, excerpt)
	assert.True(t, strings.HasSuffix(*excerpt, "…"))
	assert.LessOrEqual(t, len([]rune(*excerpt)), 31)

	badLink := `{"root":{"type":"root","children":[{"type":"link","url":"javascript:alert(1)","children":[]}]}}`
	_, err = post.ValidateContent(badLink)
	assert.ErrorIs(t, err, post.ErrUnsafeURL)

	badImg := `{"root":{"type":"root","children":[{"type":"image","src":"data:text/html,<script>alert(1)</script>"}]}}`
	_, err = post.ValidateContent(badImg)
	assert.ErrorIs(t, err, post.ErrUnsafeURL)

	relImg := `{"root":{"type":"root","children":[{"type":"image","src":"/api/v1/media/123/file"}]}}`
	_, err = post.ValidateContent(relImg)
	assert.NoError(t, err)

	_, err = post.ValidateContent(`{"root":{"type":"paragraph","children":[]}}`)
	assert.ErrorIs(t, err, post.ErrInvalidLexical)
}

type memPostRepo struct {
	items map[uuid.UUID]*post.Post
}

func newMemPostRepo() *memPostRepo {
	return &memPostRepo{items: map[uuid.UUID]*post.Post{}}
}

func (m *memPostRepo) Create(_ context.Context, p *post.Post) (*post.Post, error) {
	cp := *p
	cp.AuthorName = "Author"
	m.items[cp.ID] = &cp
	out := cp
	return &out, nil
}

func (m *memPostRepo) GetByID(_ context.Context, id uuid.UUID) (*post.Post, error) {
	p, ok := m.items[id]
	if !ok {
		return nil, post.ErrNotFound
	}
	cp := *p
	return &cp, nil
}

func (m *memPostRepo) List(_ context.Context, f post.ListFilter) ([]*post.Post, int, error) {
	var out []*post.Post
	for _, p := range m.items {
		if !f.IncludeAllDrafts {
			if f.VisibleToUserID != nil {
				if p.Status != post.StatusPublished && p.AuthorID != *f.VisibleToUserID {
					continue
				}
			} else if p.Status != post.StatusPublished {
				continue
			}
		}
		if f.Status != nil && p.Status != *f.Status {
			continue
		}
		cp := *p
		out = append(out, &cp)
	}
	return out, len(out), nil
}

func (m *memPostRepo) Update(_ context.Context, p *post.Post) (*post.Post, error) {
	if _, ok := m.items[p.ID]; !ok {
		return nil, post.ErrNotFound
	}
	cp := *p
	m.items[cp.ID] = &cp
	out := cp
	return &out, nil
}

func (m *memPostRepo) Delete(_ context.Context, id uuid.UUID) error {
	if _, ok := m.items[id]; !ok {
		return post.ErrNotFound
	}
	delete(m.items, id)
	return nil
}

func TestPostHandlersDraftVisibilityAndPermissions(t *testing.T) {
	repo := newMemPostRepo()
	svc := post.NewService(repo)

	authorID := uuid.New()
	otherUserID := uuid.New()
	catID := uuid.New()

	var currentActor *middleware.AuthUser
	optionalAuth := func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if currentActor != nil {
				r = r.WithContext(middleware.WithAuthUser(r.Context(), currentActor))
			}
			next.ServeHTTP(w, r)
		})
	}
	requiredAuth := func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if currentActor == nil {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			next.ServeHTTP(w, r.WithContext(middleware.WithAuthUser(r.Context(), currentActor)))
		})
	}

	r := chi.NewRouter()
	post.RegisterHTTPEndPoints(r, svc, requiredAuth, optionalAuth)

	// Author creates a draft post with category_id
	currentActor = &middleware.AuthUser{ID: authorID, IsActive: true}
	body, _ := json.Marshal(post.CreateRequest{Title: "My Draft", Content: validLexical, CategoryID: &catID})
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/posts/", strings.NewReader(string(body))))
	require.Equal(t, http.StatusCreated, rec.Code)

	var created post.PostPublic
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &created))
	assert.Equal(t, post.StatusDraft, created.Status)
	assert.Equal(t, authorID, created.AuthorID)
	require.NotNil(t, created.CategoryID)
	assert.Equal(t, catID, *created.CategoryID)
	assert.Nil(t, created.PublishedAt)

	// Anonymous user cannot see draft
	currentActor = nil
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/posts/"+created.ID.String(), nil))
	assert.Equal(t, http.StatusNotFound, rec.Code)

	// Other user cannot update draft via PUT
	currentActor = &middleware.AuthUser{ID: otherUserID, IsActive: true}
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPut, "/api/v1/posts/"+created.ID.String(), strings.NewReader(`{"title":"Hijack"}`)))
	assert.Equal(t, http.StatusForbidden, rec.Code)

	// Author publishes draft via PUT (FastAPI parity) AND clears category_id via explicit null
	currentActor = &middleware.AuthUser{ID: authorID, IsActive: true}
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPut, "/api/v1/posts/"+created.ID.String(), strings.NewReader(`{"status":"published","category_id":null}`)))
	require.Equal(t, http.StatusOK, rec.Code)
	var updated post.PostPublic
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &updated))
	assert.Equal(t, post.StatusPublished, updated.Status)
	assert.NotNil(t, updated.PublishedAt)
	assert.Nil(t, updated.CategoryID)

	// Anonymous user can now list and read published post
	currentActor = nil
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/posts/", nil))
	assert.Equal(t, http.StatusOK, rec.Code)
	assert.Contains(t, rec.Body.String(), "My Draft")
}
