package media

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
)

var ErrNotFound = errors.New("media not found")

type Repository interface {
	Create(ctx context.Context, m *Media) (*Media, error)
	GetByID(ctx context.Context, id uuid.UUID) (*Media, error)
	List(ctx context.Context, ownerID *uuid.UUID, contentTypePrefix string, skip, limit int) ([]*Media, int, error)
	ListKeysByOwner(ctx context.Context, ownerID uuid.UUID) ([]string, error)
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

func (r *postgresRepo) List(ctx context.Context, ownerID *uuid.UUID, contentTypePrefix string, skip, limit int) ([]*Media, int, error) {
	var (
		conds []string
		args  []any
	)
	addArg := func(v any) string {
		args = append(args, v)
		return fmt.Sprintf("$%d", len(args))
	}

	if ownerID != nil {
		conds = append(conds, fmt.Sprintf("owner_id = %s", addArg(*ownerID)))
	}
	if prefix := strings.TrimSpace(contentTypePrefix); prefix != "" {
		conds = append(conds, fmt.Sprintf(`content_type ILIKE %s ESCAPE '\'`, addArg(escapeLike(prefix)+"%")))
	}

	whereClause := ""
	if len(conds) > 0 {
		whereClause = " WHERE " + strings.Join(conds, " AND ")
	}

	var count int
	if err := r.db.GetContext(ctx, &count, `SELECT COUNT(*) FROM media`+whereClause, args...); err != nil {
		return nil, 0, err
	}

	limitPlaceholder := addArg(limit)
	offsetPlaceholder := addArg(skip)
	var rows []*Media
	query := `SELECT ` + mediaColumns + ` FROM media` + whereClause +
		fmt.Sprintf(` ORDER BY created_at DESC, id ASC LIMIT %s OFFSET %s`, limitPlaceholder, offsetPlaceholder)
	if err := r.db.SelectContext(ctx, &rows, query, args...); err != nil {
		return nil, 0, err
	}
	return rows, count, nil
}

func (r *postgresRepo) ListKeysByOwner(ctx context.Context, ownerID uuid.UUID) ([]string, error) {
	var keys []string
	if err := r.db.SelectContext(ctx, &keys, `SELECT storage_key FROM media WHERE owner_id = $1`, ownerID); err != nil {
		return nil, err
	}
	return keys, nil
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
