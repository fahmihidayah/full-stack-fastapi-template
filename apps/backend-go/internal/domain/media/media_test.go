package media_test

import (
	"bytes"
	"context"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/textproto"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"codeberg.org/gmhafiz/go8/config"
	"codeberg.org/gmhafiz/go8/internal/domain/media"
	"codeberg.org/gmhafiz/go8/internal/middleware"
)

type roundTripFunc func(req *http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(req *http.Request) (*http.Response, error) {
	return f(req)
}

func makeTestPNG(t *testing.T, w, h int) []byte {
	t.Helper()
	img := image.NewNRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.Set(x, y, color.NRGBA{R: 120, G: 200, B: 255, A: 220})
		}
	}
	var buf bytes.Buffer
	require.NoError(t, png.Encode(&buf, img))
	return buf.Bytes()
}

func TestLocalStorageBackendAndPathTraversal(t *testing.T) {
	store, err := media.NewLocalStorageBackend(t.TempDir(), "")
	require.NoError(t, err)
	assert.Equal(t, "local", store.Name())

	ctx := context.Background()
	require.NoError(t, store.Save(ctx, "2026/12/sample.txt", []byte("hello"), "text/plain"))
	exists, err := store.Exists(ctx, "2026/12/sample.txt")
	require.NoError(t, err)
	assert.True(t, exists)

	data, err := store.Read(ctx, "2026/12/sample.txt")
	require.NoError(t, err)
	assert.Equal(t, []byte("hello"), data)

	assert.ErrorIs(t, store.Save(ctx, "../../etc/passwd", []byte("x"), "text/plain"), media.ErrPathTraversal)
	_, err = store.Read(ctx, "../secret")
	assert.ErrorIs(t, err, media.ErrPathTraversal)

	require.NoError(t, store.Delete(ctx, "2026/12/sample.txt"))
	exists, err = store.Exists(ctx, "2026/12/sample.txt")
	require.NoError(t, err)
	assert.False(t, exists)
}

func TestS3StorageBackendWithMockServer(t *testing.T) {
	objects := map[string][]byte{}
	transport := roundTripFunc(func(r *http.Request) (*http.Response, error) {
		assert.Contains(t, r.Header.Get("Authorization"), "AWS4-HMAC-SHA256")
		key := strings.TrimPrefix(r.URL.Path, "/test-bucket/")
		resp := &http.Response{Header: make(http.Header), Body: io.NopCloser(bytes.NewReader(nil))}
		switch r.Method {
		case http.MethodPut:
			var buf bytes.Buffer
			_, _ = buf.ReadFrom(r.Body)
			objects[key] = buf.Bytes()
			resp.StatusCode = http.StatusOK
		case http.MethodGet:
			data, ok := objects[key]
			if !ok {
				resp.StatusCode = http.StatusNotFound
				return resp, nil
			}
			resp.StatusCode = http.StatusOK
			resp.Body = io.NopCloser(bytes.NewReader(data))
		case http.MethodHead:
			if _, ok := objects[key]; !ok {
				resp.StatusCode = http.StatusNotFound
				return resp, nil
			}
			resp.StatusCode = http.StatusOK
		case http.MethodDelete:
			delete(objects, key)
			resp.StatusCode = http.StatusNoContent
		}
		return resp, nil
	})

	store, err := media.NewStorageBackend(config.Media{
		StorageBackend:           "s3",
		S3Bucket:                 "test-bucket",
		S3Region:                 "us-east-1",
		S3EndpointURL:            "http://s3.local",
		S3AccessKeyID:            "AKIAIOSFODNN7EXAMPLE",
		S3SecretAccessKey:        "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
		S3PresignedURLExpireSecs: 600,
	})
	require.NoError(t, err)
	assert.Equal(t, "s3", store.Name())
	store.(*media.S3StorageBackend).SetHTTPClient(&http.Client{Transport: transport})

	ctx := context.Background()
	require.NoError(t, store.Save(ctx, "2026/12/a.webp", []byte("RIFFwebp"), "image/webp"))
	exists, err := store.Exists(ctx, "2026/12/a.webp")
	require.NoError(t, err)
	assert.True(t, exists)

	got, err := store.Read(ctx, "2026/12/a.webp")
	require.NoError(t, err)
	assert.Equal(t, []byte("RIFFwebp"), got)

	signedURL := store.URL("2026/12/a.webp", "id-1")
	assert.Contains(t, signedURL, "X-Amz-Signature=")

	require.NoError(t, store.Delete(ctx, "2026/12/a.webp"))
	exists, err = store.Exists(ctx, "2026/12/a.webp")
	require.NoError(t, err)
	assert.False(t, exists)
}

func TestPNGToWebPConversion(t *testing.T) {
	pngBytes := makeTestPNG(t, 16, 12)
	webpBytes, w, h, err := media.ConvertToWebP(pngBytes)
	require.NoError(t, err)
	assert.Equal(t, 16, w)
	assert.Equal(t, 12, h)
	assert.True(t, len(webpBytes) > 12)
	assert.Equal(t, "RIFF", string(webpBytes[:4]))
	assert.Equal(t, "WEBP", string(webpBytes[8:12]))
}

type memMediaRepo struct {
	items map[uuid.UUID]*media.Media
}

func newMemMediaRepo() *memMediaRepo {
	return &memMediaRepo{items: map[uuid.UUID]*media.Media{}}
}

func (m *memMediaRepo) Create(_ context.Context, rec *media.Media) (*media.Media, error) {
	cp := *rec
	m.items[cp.ID] = &cp
	out := cp
	return &out, nil
}

func (m *memMediaRepo) GetByID(_ context.Context, id uuid.UUID) (*media.Media, error) {
	rec, ok := m.items[id]
	if !ok {
		return nil, media.ErrNotFound
	}
	cp := *rec
	return &cp, nil
}

func (m *memMediaRepo) List(_ context.Context, ownerID *uuid.UUID, prefix string, skip, limit int) ([]*media.Media, int, error) {
	var out []*media.Media
	for _, rec := range m.items {
		if ownerID != nil && rec.OwnerID != *ownerID {
			continue
		}
		if prefix != "" && !strings.HasPrefix(strings.ToLower(rec.ContentType), strings.ToLower(prefix)) {
			continue
		}
		cp := *rec
		out = append(out, &cp)
	}
	total := len(out)
	if skip >= total {
		return []*media.Media{}, total, nil
	}
	end := skip + limit
	if end > total {
		end = total
	}
	return out[skip:end], total, nil
}

func (m *memMediaRepo) ListKeysByOwner(_ context.Context, ownerID uuid.UUID) ([]string, error) {
	var keys []string
	for _, rec := range m.items {
		if rec.OwnerID == ownerID {
			keys = append(keys, rec.StorageKey)
		}
	}
	return keys, nil
}

func (m *memMediaRepo) Update(_ context.Context, rec *media.Media) (*media.Media, error) {
	if _, ok := m.items[rec.ID]; !ok {
		return nil, media.ErrNotFound
	}
	cp := *rec
	m.items[cp.ID] = &cp
	out := cp
	return &out, nil
}

func (m *memMediaRepo) Delete(_ context.Context, id uuid.UUID) error {
	if _, ok := m.items[id]; !ok {
		return media.ErrNotFound
	}
	delete(m.items, id)
	return nil
}

func TestMediaHandlersUploadConvertAndDownloadHardening(t *testing.T) {
	repo := newMemMediaRepo()
	store, err := media.NewLocalStorageBackend(t.TempDir(), "")
	require.NoError(t, err)
	svc := media.NewService(repo, store, config.Media{MaxFileSizeMB: 5})

	ownerID := uuid.New()
	otherID := uuid.New()
	actor := &middleware.AuthUser{ID: ownerID, Email: "owner@example.com", IsActive: true}
	var currentActor *middleware.AuthUser = actor
	injectAuth := func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if currentActor == nil {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			next.ServeHTTP(w, r.WithContext(middleware.WithAuthUser(r.Context(), currentActor)))
		})
	}

	r := chi.NewRouter()
	media.RegisterHTTPEndPoints(r, svc, 5, injectAuth)

	// 1. Upload PNG with convert_to_webp=true
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	partHdr := make(textproto.MIMEHeader)
	partHdr.Set("Content-Disposition", `form-data; name="file"; filename="photo.png"`)
	partHdr.Set("Content-Type", "image/png")
	part, err := mw.CreatePart(partHdr)
	require.NoError(t, err)
	_, _ = part.Write(makeTestPNG(t, 10, 8))
	_ = mw.WriteField("convert_to_webp", "true")
	_ = mw.WriteField("alt_text", "Sample photo")
	require.NoError(t, mw.Close())

	req := httptest.NewRequest(http.MethodPost, "/api/v1/media/", &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	require.Equal(t, http.StatusCreated, rec.Code)

	var uploaded media.MediaPublic
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &uploaded))
	assert.Equal(t, "image/webp", uploaded.ContentType)
	assert.Equal(t, "photo.webp", uploaded.Filename)
	assert.Equal(t, ownerID, uploaded.OwnerID)
	require.NotNil(t, uploaded.Width)
	assert.Equal(t, 10, *uploaded.Width)

	// 2. Unauthenticated GET /media/ is rejected (401); non-owner GET /media/{id} is forbidden (403)
	currentActor = nil
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/media/", nil))
	assert.Equal(t, http.StatusUnauthorized, rec.Code)

	currentActor = &middleware.AuthUser{ID: otherID, Email: "other@example.com", IsActive: true}
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/media/"+uploaded.ID.String(), nil))
	assert.Equal(t, http.StatusForbidden, rec.Code)

	currentActor = actor
	// 3. Download WebP -> inline + nosniff (public)
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/media/"+uploaded.ID.String()+"/file", nil))
	assert.Equal(t, http.StatusOK, rec.Code)
	assert.Equal(t, "nosniff", rec.Header().Get("X-Content-Type-Options"))
	assert.Contains(t, rec.Header().Get("Content-Disposition"), "inline;")

	// 4. Upload HTML -> forced attachment on download
	htmlPub, err := svc.Upload(context.Background(), actor, media.UploadOptions{
		Filename:    "evil.html",
		ContentType: "text/html",
		Data:        []byte("<script>alert(1)</script>"),
	})
	require.NoError(t, err)
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/media/"+htmlPub.ID.String()+"/file", nil))
	assert.Equal(t, http.StatusOK, rec.Code)
	assert.Contains(t, rec.Header().Get("Content-Disposition"), "attachment;")
	assert.Equal(t, "nosniff", rec.Header().Get("X-Content-Type-Options"))

	// 5. Delete media cleans up storage
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodDelete, "/api/v1/media/"+uploaded.ID.String(), nil))
	assert.Equal(t, http.StatusOK, rec.Code)
	exists, _ := store.Exists(context.Background(), uploaded.StorageKey)
	assert.False(t, exists)
}
