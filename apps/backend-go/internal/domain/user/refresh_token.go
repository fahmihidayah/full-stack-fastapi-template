package user

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
)

var ErrInvalidRefreshToken = errors.New("invalid or expired refresh token")

// RefreshToken represents a persisted opaque refresh token row.
type RefreshToken struct {
	ID             uuid.UUID  `db:"id"`
	UserID         uuid.UUID  `db:"user_id"`
	TokenHash      string     `db:"token_hash"`
	FamilyID       uuid.UUID  `db:"family_id"`
	ExpiresAt      time.Time  `db:"expires_at"`
	RevokedAt      *time.Time `db:"revoked_at"`
	ReplacedByHash *string    `db:"replaced_by_hash"`
	CreatedAt      time.Time  `db:"created_at"`
}

// RefreshTokenRepository persists and revokes opaque refresh tokens for rotation & reuse detection.
type RefreshTokenRepository interface {
	Create(ctx context.Context, rt *RefreshToken) error
	GetByHash(ctx context.Context, tokenHash string) (*RefreshToken, error)
	Rotate(ctx context.Context, oldID uuid.UUID, replacedByHash string, next *RefreshToken) error
	RevokeByHash(ctx context.Context, tokenHash string) error
	RevokeFamily(ctx context.Context, familyID uuid.UUID) error
	RevokeAllByUser(ctx context.Context, userID uuid.UUID) error
}

type postgresRefreshTokenRepo struct {
	db *sqlx.DB
}

func NewRefreshTokenRepository(db *sqlx.DB) RefreshTokenRepository {
	return &postgresRefreshTokenRepo{db: db}
}

func (r *postgresRefreshTokenRepo) Create(ctx context.Context, rt *RefreshToken) error {
	if rt.ID == uuid.Nil {
		rt.ID = uuid.New()
	}
	if rt.CreatedAt.IsZero() {
		rt.CreatedAt = time.Now().UTC()
	}
	_, err := r.db.ExecContext(ctx, `
		INSERT INTO refresh_tokens (id, user_id, token_hash, family_id, expires_at, revoked_at, replaced_by_hash, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
		rt.ID, rt.UserID, rt.TokenHash, rt.FamilyID, rt.ExpiresAt, rt.RevokedAt, rt.ReplacedByHash, rt.CreatedAt,
	)
	return err
}

func (r *postgresRefreshTokenRepo) GetByHash(ctx context.Context, tokenHash string) (*RefreshToken, error) {
	var rt RefreshToken
	err := r.db.GetContext(ctx, &rt, `
		SELECT id, user_id, token_hash, family_id, expires_at, revoked_at, replaced_by_hash, created_at
		FROM refresh_tokens
		WHERE token_hash = $1`,
		tokenHash,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrInvalidRefreshToken
		}
		return nil, err
	}
	return &rt, nil
}

// Rotate atomically revokes the old token (only if not yet revoked) and inserts its replacement.
func (r *postgresRefreshTokenRepo) Rotate(ctx context.Context, oldID uuid.UUID, replacedByHash string, next *RefreshToken) error {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	now := time.Now().UTC()
	res, err := tx.ExecContext(ctx, `
		UPDATE refresh_tokens
		SET revoked_at = $1, replaced_by_hash = $2
		WHERE id = $3 AND revoked_at IS NULL`,
		now, replacedByHash, oldID,
	)
	if err != nil {
		return err
	}
	affected, _ := res.RowsAffected()
	if affected == 0 {
		return ErrInvalidRefreshToken
	}

	if next.ID == uuid.Nil {
		next.ID = uuid.New()
	}
	if next.CreatedAt.IsZero() {
		next.CreatedAt = now
	}
	_, err = tx.ExecContext(ctx, `
		INSERT INTO refresh_tokens (id, user_id, token_hash, family_id, expires_at, revoked_at, replaced_by_hash, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
		next.ID, next.UserID, next.TokenHash, next.FamilyID, next.ExpiresAt, next.RevokedAt, next.ReplacedByHash, next.CreatedAt,
	)
	if err != nil {
		return err
	}
	return tx.Commit()
}

func (r *postgresRefreshTokenRepo) RevokeByHash(ctx context.Context, tokenHash string) error {
	_, err := r.db.ExecContext(ctx, `
		UPDATE refresh_tokens
		SET revoked_at = $1
		WHERE token_hash = $2 AND revoked_at IS NULL`,
		time.Now().UTC(), tokenHash,
	)
	return err
}

func (r *postgresRefreshTokenRepo) RevokeFamily(ctx context.Context, familyID uuid.UUID) error {
	_, err := r.db.ExecContext(ctx, `
		UPDATE refresh_tokens
		SET revoked_at = $1
		WHERE family_id = $2 AND revoked_at IS NULL`,
		time.Now().UTC(), familyID,
	)
	return err
}

func (r *postgresRefreshTokenRepo) RevokeAllByUser(ctx context.Context, userID uuid.UUID) error {
	_, err := r.db.ExecContext(ctx, `
		UPDATE refresh_tokens
		SET revoked_at = $1
		WHERE user_id = $2 AND revoked_at IS NULL`,
		time.Now().UTC(), userID,
	)
	return err
}
