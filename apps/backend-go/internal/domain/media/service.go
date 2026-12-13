package media

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"path/filepath"
	"strings"
	"time"

	"github.com/google/uuid"

	"codeberg.org/gmhafiz/go8/config"
	"codeberg.org/gmhafiz/go8/internal/middleware"
)

var (
	ErrEmptyFile        = errors.New("uploaded file is empty")
	ErrForbidden        = errors.New("not enough permissions")
	ErrNotAnImage       = errors.New("media file is not a convertible raster image")
	ErrAlreadyWebP      = errors.New("media file is already in WebP format")
	ErrInvalidFilename  = errors.New("filename must not be blank")
)

type UploadOptions struct {
	Filename      string
	ContentType   string
	Data          []byte
	AltText       *string
	ConvertToWebP *bool
}

type Service struct {
	repo    Repository
	storage StorageBackend
	cfg     config.Media
}

func NewService(repo Repository, storage StorageBackend, cfg config.Media) *Service {
	return &Service{
		repo:    repo,
		storage: storage,
		cfg:     cfg,
	}
}

func (s *Service) toPublic(m *Media) MediaPublic {
	return MediaPublic{
		ID:               m.ID,
		Filename:         m.Filename,
		OriginalFilename: m.OriginalFilename,
		ContentType:      m.ContentType,
		Size:             m.Size,
		StorageBackend:   m.StorageBackend,
		StorageKey:       m.StorageKey,
		Width:            m.Width,
		Height:           m.Height,
		AltText:          m.AltText,
		OwnerID:          m.OwnerID,
		CreatedAt:        m.CreatedAt,
		URL:              s.storage.URL(m.StorageKey, m.ID.String()),
	}
}

func sanitizeFilename(name string) string {
	base := filepath.Base(strings.ReplaceAll(strings.TrimSpace(name), "\\", "/"))
	base = strings.ReplaceAll(base, "\r", "")
	base = strings.ReplaceAll(base, "\n", "")
	base = strings.ReplaceAll(base, `"`, "")
	if base == "" || base == "." || base == "/" {
		return "upload.bin"
	}
	if len(base) > 255 {
		ext := filepath.Ext(base)
		base = base[:255-len(ext)] + ext
	}
	return base
}

func replaceExtWithWebP(name string) string {
	ext := filepath.Ext(name)
	stem := strings.TrimSuffix(name, ext)
	if stem == "" {
		stem = "image"
	}
	return stem + ".webp"
}

func buildStorageKey(now time.Time, id uuid.UUID, filename string) string {
	ext := strings.ToLower(filepath.Ext(filename))
	if len(ext) > 16 {
		ext = ""
	}
	return fmt.Sprintf("%04d/%02d/%s%s", now.UTC().Year(), now.UTC().Month(), id.String(), ext)
}

// Upload stores a file (with optional WebP conversion) and creates its DB record.
// Rolls back the stored object if DB persistence fails.
func (s *Service) Upload(ctx context.Context, actor *middleware.AuthUser, opts UploadOptions) (*MediaPublic, error) {
	if len(opts.Data) == 0 {
		return nil, ErrEmptyFile
	}

	origName := sanitizeFilename(opts.Filename)
	filename := origName
	contentType := strings.TrimSpace(opts.ContentType)
	if contentType == "" || contentType == "application/octet-stream" {
		contentType = http.DetectContentType(opts.Data)
	}

	data := opts.Data
	var widthPtr, heightPtr *int

	shouldConvert := s.cfg.AutoConvertImagesToWebP
	if opts.ConvertToWebP != nil {
		shouldConvert = *opts.ConvertToWebP
	}

	if shouldConvert && IsConvertibleImage(contentType) && !strings.EqualFold(strings.Split(contentType, ";")[0], "image/webp") {
		webpBytes, w, h, err := ConvertToWebP(data)
		if err != nil {
			return nil, err
		}
		data = webpBytes
		contentType = "image/webp"
		filename = replaceExtWithWebP(filename)
		widthPtr = &w
		heightPtr = &h
	} else if IsConvertibleImage(contentType) {
		if w, h, ok := ExtractImageDimensions(data); ok {
			widthPtr = &w
			heightPtr = &h
		}
	}

	now := time.Now().UTC()
	id := uuid.New()
	key := buildStorageKey(now, id, filename)

	if err := s.storage.Save(ctx, key, data, contentType); err != nil {
		return nil, fmt.Errorf("save media to storage: %w", err)
	}

	record := &Media{
		ID:               id,
		Filename:         filename,
		OriginalFilename: origName,
		ContentType:      contentType,
		Size:             int64(len(data)),
		StorageBackend:   s.storage.Name(),
		StorageKey:       key,
		Width:            widthPtr,
		Height:           heightPtr,
		AltText:          opts.AltText,
		OwnerID:          actor.ID,
		CreatedAt:        now,
	}

	created, err := s.repo.Create(ctx, record)
	if err != nil {
		_ = s.storage.Delete(ctx, key)
		return nil, err
	}

	pub := s.toPublic(created)
	return &pub, nil
}

func (s *Service) Get(ctx context.Context, actor *middleware.AuthUser, id uuid.UUID) (*MediaPublic, error) {
	m, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	if actor != nil && m.OwnerID != actor.ID && !actor.IsSuperuser {
		return nil, ErrForbidden
	}
	pub := s.toPublic(m)
	return &pub, nil
}

func (s *Service) List(ctx context.Context, actor *middleware.AuthUser, contentTypePrefix string, skip, limit int) (*MediaListPublic, error) {
	var ownerFilter *uuid.UUID
	if actor != nil && !actor.IsSuperuser {
		id := actor.ID
		ownerFilter = &id
	}
	rows, count, err := s.repo.List(ctx, ownerFilter, contentTypePrefix, skip, limit)
	if err != nil {
		return nil, err
	}
	out := make([]MediaPublic, 0, len(rows))
	for _, m := range rows {
		out = append(out, s.toPublic(m))
	}
	return &MediaListPublic{Data: out, Count: count}, nil
}

// DeleteAllByOwner removes all stored media files belonging to a user (called before user deletion).
func (s *Service) DeleteAllByOwner(ctx context.Context, ownerID uuid.UUID) error {
	keys, err := s.repo.ListKeysByOwner(ctx, ownerID)
	if err != nil {
		return err
	}
	for _, key := range keys {
		_ = s.storage.Delete(ctx, key)
	}
	return nil
}

func (s *Service) Download(ctx context.Context, id uuid.UUID) (*Media, []byte, error) {
	m, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return nil, nil, err
	}
	data, err := s.storage.Read(ctx, m.StorageKey)
	if err != nil {
		if errors.Is(err, ErrStorageNotFound) {
			return nil, nil, ErrNotFound
		}
		return nil, nil, err
	}
	return m, data, nil
}

func (s *Service) Update(ctx context.Context, actor *middleware.AuthUser, id uuid.UUID, req UpdateRequest) (*MediaPublic, error) {
	m, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	if m.OwnerID != actor.ID && !actor.IsSuperuser {
		return nil, ErrForbidden
	}
	if req.Filename != nil {
		cleaned := sanitizeFilename(*req.Filename)
		if strings.TrimSpace(*req.Filename) == "" {
			return nil, ErrInvalidFilename
		}
		m.Filename = cleaned
	}
	if req.AltText != nil {
		m.AltText = req.AltText
	}
	updated, err := s.repo.Update(ctx, m)
	if err != nil {
		return nil, err
	}
	pub := s.toPublic(updated)
	return &pub, nil
}

// ConvertExistingToWebP converts an already-stored raster image to WebP and replaces its storage object.
func (s *Service) ConvertExistingToWebP(ctx context.Context, actor *middleware.AuthUser, id uuid.UUID) (*MediaPublic, error) {
	m, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	if m.OwnerID != actor.ID && !actor.IsSuperuser {
		return nil, ErrForbidden
	}
	baseMime := strings.ToLower(strings.TrimSpace(strings.Split(m.ContentType, ";")[0]))
	if baseMime == "image/webp" {
		return nil, ErrAlreadyWebP
	}
	if !IsConvertibleImage(baseMime) {
		return nil, ErrNotAnImage
	}

	raw, err := s.storage.Read(ctx, m.StorageKey)
	if err != nil {
		return nil, err
	}
	webpBytes, w, h, err := ConvertToWebP(raw)
	if err != nil {
		return nil, err
	}

	oldKey := m.StorageKey
	newFilename := replaceExtWithWebP(m.Filename)
	newKey := buildStorageKey(time.Now().UTC(), uuid.New(), newFilename)

	if err := s.storage.Save(ctx, newKey, webpBytes, "image/webp"); err != nil {
		return nil, err
	}

	m.Filename = newFilename
	m.ContentType = "image/webp"
	m.Size = int64(len(webpBytes))
	m.StorageKey = newKey
	m.Width = &w
	m.Height = &h

	updated, err := s.repo.Update(ctx, m)
	if err != nil {
		_ = s.storage.Delete(ctx, newKey)
		return nil, err
	}
	_ = s.storage.Delete(ctx, oldKey)

	pub := s.toPublic(updated)
	return &pub, nil
}

func (s *Service) Delete(ctx context.Context, actor *middleware.AuthUser, id uuid.UUID) error {
	m, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return err
	}
	if m.OwnerID != actor.ID && !actor.IsSuperuser {
		return ErrForbidden
	}
	if err := s.repo.Delete(ctx, id); err != nil {
		return err
	}
	_ = s.storage.Delete(ctx, m.StorageKey)
	return nil
}
