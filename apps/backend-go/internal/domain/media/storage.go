package media

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"codeberg.org/gmhafiz/go8/config"
)

var (
	ErrStorageNotFound = errors.New("stored object not found")
	ErrPathTraversal   = errors.New("invalid storage key: path traversal detected")
)

// StorageBackend defines the interchangeable storage interface (local filesystem or S3-compatible object storage).
type StorageBackend interface {
	Name() string
	Save(ctx context.Context, key string, data []byte, contentType string) error
	Read(ctx context.Context, key string) ([]byte, error)
	Delete(ctx context.Context, key string) error
	Exists(ctx context.Context, key string) (bool, error)
	URL(key string, mediaID string) string
}

// NewStorageBackend constructs either LocalStorageBackend or S3StorageBackend from config.
func NewStorageBackend(cfg config.Media) (StorageBackend, error) {
	switch strings.ToLower(strings.TrimSpace(cfg.StorageBackend)) {
	case "", "local":
		return NewLocalStorageBackend(cfg.LocalDir, cfg.LocalBaseURL)
	case "s3":
		return NewS3StorageBackend(cfg)
	default:
		return nil, fmt.Errorf("unsupported MEDIA_STORAGE_BACKEND: %q (expected \"local\" or \"s3\")", cfg.StorageBackend)
	}
}

// LocalStorageBackend stores media files on the local filesystem with path-traversal protection.
type LocalStorageBackend struct {
	baseDir string
	baseURL string
}

func NewLocalStorageBackend(baseDir, baseURL string) (*LocalStorageBackend, error) {
	if strings.TrimSpace(baseDir) == "" {
		baseDir = "uploads"
	}
	absDir, err := filepath.Abs(baseDir)
	if err != nil {
		return nil, fmt.Errorf("resolve media local dir: %w", err)
	}
	if err := os.MkdirAll(absDir, 0o750); err != nil {
		return nil, fmt.Errorf("create media local dir: %w", err)
	}
	return &LocalStorageBackend{
		baseDir: absDir,
		baseURL: strings.TrimRight(strings.TrimSpace(baseURL), "/"),
	}, nil
}

func (l *LocalStorageBackend) Name() string {
	return "local"
}

func (l *LocalStorageBackend) safePath(key string) (string, error) {
	cleanKey := filepath.Clean(strings.TrimLeft(key, "/"))
	if cleanKey == "." || cleanKey == "" || strings.HasPrefix(cleanKey, "..") {
		return "", ErrPathTraversal
	}
	target := filepath.Join(l.baseDir, cleanKey)
	rel, err := filepath.Rel(l.baseDir, target)
	if err != nil || strings.HasPrefix(rel, "..") || filepath.IsAbs(rel) {
		return "", ErrPathTraversal
	}
	return target, nil
}

func (l *LocalStorageBackend) Save(_ context.Context, key string, data []byte, _ string) error {
	target, err := l.safePath(key)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(target), 0o750); err != nil {
		return err
	}
	return os.WriteFile(target, data, 0o640)
}

func (l *LocalStorageBackend) Read(_ context.Context, key string) ([]byte, error) {
	target, err := l.safePath(key)
	if err != nil {
		return nil, err
	}
	data, err := os.ReadFile(target)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil, ErrStorageNotFound
		}
		return nil, err
	}
	return data, nil
}

func (l *LocalStorageBackend) Delete(_ context.Context, key string) error {
	target, err := l.safePath(key)
	if err != nil {
		return err
	}
	err = os.Remove(target)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	return nil
}

func (l *LocalStorageBackend) Exists(_ context.Context, key string) (bool, error) {
	target, err := l.safePath(key)
	if err != nil {
		return false, err
	}
	_, err = os.Stat(target)
	if err == nil {
		return true, nil
	}
	if errors.Is(err, os.ErrNotExist) {
		return false, nil
	}
	return false, err
}

func (l *LocalStorageBackend) URL(key string, mediaID string) string {
	if l.baseURL != "" {
		return l.baseURL + "/" + strings.TrimLeft(key, "/")
	}
	return "/api/v1/media/" + mediaID + "/file"
}
