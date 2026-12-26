package user

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"

	"codeberg.org/gmhafiz/go8/internal/middleware"
)

var (
	ErrNotFound      = errors.New("user not found")
	ErrEmailConflict = errors.New("user with this email already exists")
)

type Repository interface {
	GetByID(ctx context.Context, id uuid.UUID) (*User, error)
	GetByEmail(ctx context.Context, email string) (*User, error)
	GetAuthUserByID(ctx context.Context, id uuid.UUID) (*middleware.AuthUser, error)
	List(ctx context.Context, skip, limit int) ([]*User, int, error)
	Create(ctx context.Context, u *User) (*User, error)
	Update(ctx context.Context, u *User) (*User, error)
	UpdatePasswordHash(ctx context.Context, id uuid.UUID, hashedPassword string) error
	MarkEmailVerified(ctx context.Context, id uuid.UUID, verifiedAt time.Time) error
	UpdateLastAuthenticatedAt(ctx context.Context, id uuid.UUID, at time.Time) error
	Delete(ctx context.Context, id uuid.UUID) error
}

type postgresRepo struct {
	db *sqlx.DB
}

func NewRepository(db *sqlx.DB) Repository {
	return &postgresRepo{db: db}
}

const userColumns = `id, full_name, email, COALESCE(hashed_password, '') AS hashed_password, is_active, is_superuser, email_verified_at, scopes, last_authenticated_at, created_at`

func (r *postgresRepo) GetByID(ctx context.Context, id uuid.UUID) (*User, error) {
	var u User
	err := r.db.GetContext(ctx, &u, `SELECT `+userColumns+` FROM users WHERE id = $1`, id)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	return &u, nil
}

func (r *postgresRepo) GetByEmail(ctx context.Context, email string) (*User, error) {
	var u User
	err := r.db.GetContext(ctx, &u, `SELECT `+userColumns+` FROM users WHERE LOWER(email) = LOWER($1)`, strings.TrimSpace(email))
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	return &u, nil
}

func (r *postgresRepo) GetAuthUserByID(ctx context.Context, id uuid.UUID) (*middleware.AuthUser, error) {
	u, err := r.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	fullName := ""
	if u.FullName != nil {
		fullName = *u.FullName
	}
	scopes := make([]string, len(u.Scopes))
	copy(scopes, u.Scopes)
	return &middleware.AuthUser{
		ID:                  u.ID,
		Email:               u.Email,
		FullName:            fullName,
		IsActive:            u.IsActive,
		IsSuperuser:         u.IsSuperuser,
		EmailVerified:       u.EmailVerifiedAt != nil,
		Scopes:              scopes,
		LastAuthenticatedAt: u.LastAuthenticatedAt,
	}, nil
}

func (r *postgresRepo) List(ctx context.Context, skip, limit int) ([]*User, int, error) {
	var count int
	if err := r.db.GetContext(ctx, &count, `SELECT COUNT(*) FROM users`); err != nil {
		return nil, 0, err
	}

	var users []*User
	err := r.db.SelectContext(ctx, &users, `SELECT `+userColumns+` FROM users ORDER BY created_at DESC, id ASC LIMIT $1 OFFSET $2`, limit, skip)
	if err != nil {
		return nil, 0, err
	}
	return users, count, nil
}

func (r *postgresRepo) Create(ctx context.Context, u *User) (*User, error) {
	id := u.ID
	if id == uuid.Nil {
		id = uuid.New()
	}
	now := time.Now().UTC()
	scopes := u.Scopes
	if len(scopes) == 0 {
		scopes = pq.StringArray{"app"}
	}
	var created User
	err := r.db.GetContext(ctx, &created, `
		INSERT INTO users (id, full_name, email, hashed_password, is_active, is_superuser, email_verified_at, scopes, last_authenticated_at, created_at)
		VALUES ($1, $2, $3, NULLIF($4, ''), $5, $6, $7, $8, $9, $10)
		RETURNING `+userColumns,
		id,
		u.FullName,
		strings.ToLower(strings.TrimSpace(u.Email)),
		u.HashedPassword, u.IsActive, u.IsSuperuser, u.EmailVerifiedAt, scopes, u.LastAuthenticatedAt, now,
	)
	if err != nil {
		if isUniqueViolation(err) {
			return nil, ErrEmailConflict
		}
		return nil, err
	}
	return &created, nil
}

func (r *postgresRepo) Update(ctx context.Context, u *User) (*User, error) {
	scopes := u.Scopes
	if len(scopes) == 0 {
		scopes = pq.StringArray{"app"}
	}
	var updated User
	err := r.db.GetContext(ctx, &updated, `
		UPDATE users
		SET full_name = $1, email = $2, hashed_password = NULLIF($3, ''), is_active = $4, is_superuser = $5, scopes = $6
		WHERE id = $7
		RETURNING `+userColumns,
		u.FullName,
		strings.ToLower(strings.TrimSpace(u.Email)),
		u.HashedPassword,
		u.IsActive,
		u.IsSuperuser,
		scopes,
		u.ID,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		if isUniqueViolation(err) {
			return nil, ErrEmailConflict
		}
		return nil, err
	}
	return &updated, nil
}

func (r *postgresRepo) UpdatePasswordHash(ctx context.Context, id uuid.UUID, hashedPassword string) error {
	res, err := r.db.ExecContext(ctx, `UPDATE users SET hashed_password = NULLIF($1, '') WHERE id = $2`, hashedPassword, id)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (r *postgresRepo) MarkEmailVerified(ctx context.Context, id uuid.UUID, verifiedAt time.Time) error {
	res, err := r.db.ExecContext(ctx, `UPDATE users SET email_verified_at = $1, is_active = TRUE WHERE id = $2`, verifiedAt, id)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (r *postgresRepo) UpdateLastAuthenticatedAt(ctx context.Context, id uuid.UUID, at time.Time) error {
	res, err := r.db.ExecContext(ctx, `UPDATE users SET last_authenticated_at = $1 WHERE id = $2`, at, id)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (r *postgresRepo) Delete(ctx context.Context, id uuid.UUID) error {
	res, err := r.db.ExecContext(ctx, `DELETE FROM users WHERE id = $1`, id)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func isUniqueViolation(err error) bool {
	if err == nil {
		return false
	}
	msg := strings.ToLower(err.Error())
	return strings.Contains(msg, "duplicate key") || strings.Contains(msg, "unique constraint") || strings.Contains(msg, "23505")
}
