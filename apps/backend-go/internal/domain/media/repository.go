package media

import (
	"context"
	"database/sql"
	"errors"
	"strings"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
)

var ErrNotFound = errors.New("media not found")

type Repository interface {
	Create(ctx context.Context, m *Media) (*Media, error)
	GetByID(ctx context.Context, id uuid.UUID) (*Media, error)
	List(ctx context.Context, contentTypePrefix string, skip, limit int) ([]*Media, int, error)
	Update(ctx context.Context, m *Media) (*Media, error)
	Delete(ctx context.Context, id uuid.UUID) error
}

type postgresRepo struct {
	db *sqlx.DB
}

func NewRepository(db *sqlx.DB) Repository {
	return &postgresRepo{db: db}
}

const mediaColumns = `id, filename, original_filename, content_type, size, storage_backend, storage_key, width, height, alt_text, owner_id, created_at`

func (r *postgresRepo) Create(ctx context.Context, m *Media) (*Media, error) {
	var created Media
	err := r.db.GetContext(ctx, &created, `
		INSERT INTO media (id, filename, original_filename, content_type, size, storage_backend, storage_key, width, height, alt_text, owner_id, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
		RETURNING `+mediaColumns,
		m.ID, m.Filename, m.OriginalFilename, m.ContentType, m.Size,
		m.StorageBackend, m.StorageKey, m.Width, m.Height, m.AltText,
		m.OwnerID, m.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	return &created, nil
}

func (r *postgresRepo) GetByID(ctx context.Context, id uuid.UUID) (*Media, error) {
	var m Media
	err := r.db.GetContext(ctx, &m, `SELECT `+mediaColumns+` FROM media WHERE id = $1`, id)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	return &m, nil
}

func escapeLike(s string) string {
	s = strings.ReplaceAll(s, `\`, `\\`)
	s = strings.ReplaceAll(s, `%`, `\%`)
	s = strings.ReplaceAll(s, `_`, `\_`)
	return s
}

func (r *postgresRepo) List(ctx context.Context, contentTypePrefix string, skip, limit int) ([]*Media, int, error) {
	var (
		count int
		rows  []*Media
		err   error
	)
	if prefix := strings.TrimSpace(contentTypePrefix); prefix != "" {
		pattern := escapeLike(prefix) + "%"
		if err = r.db.GetContext(ctx, &count, `SELECT COUNT(*) FROM media WHERE content_type ILIKE $1 ESCAPE '\'`, pattern); err != nil {
			return nil, 0, err
		}
		err = r.db.SelectContext(ctx, &rows, `SELECT `+mediaColumns+` FROM media WHERE content_type ILIKE $1 ESCAPE '\' ORDER BY created_at DESC, id ASC LIMIT $2 OFFSET $3`, pattern, limit, skip)
	} else {
		if err = r.db.GetContext(ctx, &count, `SELECT COUNT(*) FROM media`); err != nil {
			return nil, 0, err
		}
		err = r.db.SelectContext(ctx, &rows, `SELECT `+mediaColumns+` FROM media ORDER BY created_at DESC, id ASC LIMIT $1 OFFSET $2`, limit, skip)
	}
	if err != nil {
		return nil, 0, err
	}
	return rows, count, nil
}

func (r *postgresRepo) Update(ctx context.Context, m *Media) (*Media, error) {
	var updated Media
	err := r.db.GetContext(ctx, &updated, `
		UPDATE media
		SET filename = $1, content_type = $2, size = $3, storage_key = $4, width = $5, height = $6, alt_text = $7
		WHERE id = $8
		RETURNING `+mediaColumns,
		m.Filename, m.ContentType, m.Size, m.StorageKey, m.Width, m.Height, m.AltText, m.ID,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	return &updated, nil
}

func (r *postgresRepo) Delete(ctx context.Context, id uuid.UUID) error {
	res, err := r.db.ExecContext(ctx, `DELETE FROM media WHERE id = $1`, id)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}
