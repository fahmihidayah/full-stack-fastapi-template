package post

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
)

var (
	ErrNotFound         = errors.New("post not found")
	ErrCategoryNotFound = errors.New("category not found")
)

type Repository interface {
	Create(ctx context.Context, p *Post) (*Post, error)
	GetByID(ctx context.Context, id uuid.UUID) (*Post, error)
	List(ctx context.Context, f ListFilter) ([]*Post, int, error)
	Update(ctx context.Context, p *Post) (*Post, error)
	Delete(ctx context.Context, id uuid.UUID) error
}

type postgresRepo struct {
	db *sqlx.DB
}

func NewRepository(db *sqlx.DB) Repository {
	return &postgresRepo{db: db}
}

const postSelectQuery = `
SELECT
	p.id, p.title, p.content, p.excerpt, p.reading_time, p.status,
	p.category_id, p.author_id, p.created_at, p.updated_at, p.published_at,
	COALESCE(NULLIF(u.full_name, ''), NULLIF(TRIM(COALESCE(u.first_name, '') || ' ' || COALESCE(u.last_name, '')), ''), u.email) AS author_name,
	c.name AS category_name,
	c.slug AS category_slug
FROM posts p
JOIN users u ON u.id = p.author_id
LEFT JOIN categories c ON c.id = p.category_id`

func (r *postgresRepo) Create(ctx context.Context, p *Post) (*Post, error) {
	_, err := r.db.ExecContext(ctx, `
		INSERT INTO posts (id, title, content, excerpt, reading_time, status, category_id, author_id, created_at, updated_at, published_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
		p.ID, p.Title, p.Content, p.Excerpt, p.ReadingTime, p.Status,
		p.CategoryID, p.AuthorID, p.CreatedAt, p.UpdatedAt, p.PublishedAt,
	)
	if err != nil {
		if isFKViolation(err) {
			return nil, ErrCategoryNotFound
		}
		return nil, err
	}
	return r.GetByID(ctx, p.ID)
}

func (r *postgresRepo) GetByID(ctx context.Context, id uuid.UUID) (*Post, error) {
	var p Post
	err := r.db.GetContext(ctx, &p, postSelectQuery+` WHERE p.id = $1`, id)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	return &p, nil
}

func escapeLike(s string) string {
	s = strings.ReplaceAll(s, `\`, `\\`)
	s = strings.ReplaceAll(s, `%`, `\%`)
	s = strings.ReplaceAll(s, `_`, `\_`)
	return s
}

func (r *postgresRepo) List(ctx context.Context, f ListFilter) ([]*Post, int, error) {
	var (
		conds []string
		args  []any
	)
	addArg := func(v any) string {
		args = append(args, v)
		return fmt.Sprintf("$%d", len(args))
	}

	if !f.IncludeAllDrafts {
		if f.VisibleToUserID != nil {
			conds = append(conds, fmt.Sprintf("(p.status = 'published' OR p.author_id = %s)", addArg(*f.VisibleToUserID)))
		} else {
			conds = append(conds, "p.status = 'published'")
		}
	}
	if f.CategoryID != nil {
		conds = append(conds, fmt.Sprintf("p.category_id = %s", addArg(*f.CategoryID)))
	}
	if f.Status != nil {
		conds = append(conds, fmt.Sprintf("p.status = %s", addArg(*f.Status)))
	}
	if f.AuthorID != nil {
		conds = append(conds, fmt.Sprintf("p.author_id = %s", addArg(*f.AuthorID)))
	}
	if q := strings.TrimSpace(f.Search); q != "" {
		conds = append(conds, fmt.Sprintf(`p.title ILIKE %s ESCAPE '\'`, addArg("%"+escapeLike(q)+"%")))
	}

	whereClause := ""
	if len(conds) > 0 {
		whereClause = " WHERE " + strings.Join(conds, " AND ")
	}

	var count int
	if err := r.db.GetContext(ctx, &count, `SELECT COUNT(*) FROM posts p`+whereClause, args...); err != nil {
		return nil, 0, err
	}

	limitPlaceholder := addArg(f.Limit)
	offsetPlaceholder := addArg(f.Skip)
	query := postSelectQuery + whereClause +
		fmt.Sprintf(` ORDER BY COALESCE(p.published_at, p.created_at) DESC, p.id ASC LIMIT %s OFFSET %s`, limitPlaceholder, offsetPlaceholder)

	var rows []*Post
	if err := r.db.SelectContext(ctx, &rows, query, args...); err != nil {
		return nil, 0, err
	}
	return rows, count, nil
}

func (r *postgresRepo) Update(ctx context.Context, p *Post) (*Post, error) {
	res, err := r.db.ExecContext(ctx, `
		UPDATE posts
		SET title = $1, content = $2, excerpt = $3, reading_time = $4, status = $5,
		    category_id = $6, updated_at = $7, published_at = $8
		WHERE id = $9`,
		p.Title, p.Content, p.Excerpt, p.ReadingTime, p.Status,
		p.CategoryID, p.UpdatedAt, p.PublishedAt, p.ID,
	)
	if err != nil {
		if isFKViolation(err) {
			return nil, ErrCategoryNotFound
		}
		return nil, err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return nil, ErrNotFound
	}
	return r.GetByID(ctx, p.ID)
}

func (r *postgresRepo) Delete(ctx context.Context, id uuid.UUID) error {
	res, err := r.db.ExecContext(ctx, `DELETE FROM posts WHERE id = $1`, id)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func isFKViolation(err error) bool {
	msg := strings.ToLower(err.Error())
	return strings.Contains(msg, "foreign key") || strings.Contains(msg, "23503")
}
