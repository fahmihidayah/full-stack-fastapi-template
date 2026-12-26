package user

import (
	"context"
	"database/sql"
	"errors"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/redis/go-redis/v9"
)

var (
	ErrInvalidConfirmationToken = errors.New("invalid or expired email confirmation token")
)

// ConfirmationToken represents a persisted single-use opaque email confirmation token.
type ConfirmationToken struct {
	ID         uuid.UUID  `db:"id"`
	UserID     uuid.UUID  `db:"user_id"`
	TokenHash  string     `db:"token_hash"`
	ExpiresAt  time.Time  `db:"expires_at"`
	ConsumedAt *time.Time `db:"consumed_at"`
	CreatedAt  time.Time  `db:"created_at"`
}

// ConfirmationTokenRepository persists and consumes email confirmation tokens.
type ConfirmationTokenRepository interface {
	Create(ctx context.Context, tok *ConfirmationToken) error
	GetByHash(ctx context.Context, tokenHash string) (*ConfirmationToken, error)
	HasRecent(ctx context.Context, userID uuid.UUID, since time.Time) (bool, error)
	Consume(ctx context.Context, id uuid.UUID) error
}

type postgresConfirmationTokenRepo struct {
	db *sqlx.DB
}

func NewConfirmationTokenRepository(db *sqlx.DB) ConfirmationTokenRepository {
	return &postgresConfirmationTokenRepo{db: db}
}

func (r *postgresConfirmationTokenRepo) Create(ctx context.Context, tok *ConfirmationToken) error {
	if tok.ID == uuid.Nil {
		tok.ID = uuid.New()
	}
	if tok.CreatedAt.IsZero() {
		tok.CreatedAt = time.Now().UTC()
	}
	_, err := r.db.ExecContext(ctx, `
		INSERT INTO confirmation_tokens (id, user_id, token_hash, expires_at, consumed_at, created_at)
		VALUES ($1, $2, $3, $4, $5, $6)`,
		tok.ID, tok.UserID, tok.TokenHash, tok.ExpiresAt, tok.ConsumedAt, tok.CreatedAt,
	)
	return err
}

func (r *postgresConfirmationTokenRepo) GetByHash(ctx context.Context, tokenHash string) (*ConfirmationToken, error) {
	var tok ConfirmationToken
	err := r.db.GetContext(ctx, &tok, `
		SELECT id, user_id, token_hash, expires_at, consumed_at, created_at
		FROM confirmation_tokens
		WHERE token_hash = $1`,
		tokenHash,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrInvalidConfirmationToken
		}
		return nil, err
	}
	return &tok, nil
}

func (r *postgresConfirmationTokenRepo) HasRecent(ctx context.Context, userID uuid.UUID, since time.Time) (bool, error) {
	var exists bool
	err := r.db.GetContext(ctx, &exists, `
		SELECT EXISTS(
			SELECT 1 FROM confirmation_tokens
			WHERE user_id = $1 AND created_at > $2 AND expires_at > $3 AND consumed_at IS NULL
		)`,
		userID, since, time.Now().UTC(),
	)
	return exists, err
}

func (r *postgresConfirmationTokenRepo) Consume(ctx context.Context, id uuid.UUID) error {
	res, err := r.db.ExecContext(ctx, `
		UPDATE confirmation_tokens
		SET consumed_at = $1
		WHERE id = $2 AND consumed_at IS NULL`,
		time.Now().UTC(), id,
	)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrInvalidConfirmationToken
	}
	return nil
}

// CooldownStore tracks per-key debounce windows (e.g. password reset email cooldowns).
type CooldownStore interface {
	// Acquire returns true if the key is not currently in cooldown and sets the cooldown TTL.
	Acquire(ctx context.Context, key string, ttl time.Duration) (bool, error)
}

// MemoryCooldownStore is an in-memory CooldownStore for single-instance deployments and tests.
type MemoryCooldownStore struct {
	mu      sync.Mutex
	entries map[string]time.Time
}

func NewMemoryCooldownStore() *MemoryCooldownStore {
	return &MemoryCooldownStore{entries: make(map[string]time.Time)}
}

func (m *MemoryCooldownStore) Acquire(_ context.Context, key string, ttl time.Duration) (bool, error) {
	if ttl <= 0 {
		return true, nil
	}
	now := time.Now().UTC()
	m.mu.Lock()
	defer m.mu.Unlock()
	if exp, ok := m.entries[key]; ok && exp.After(now) {
		return false, nil
	}
	if len(m.entries) > 10000 {
		for k, exp := range m.entries {
			if !exp.After(now) {
				delete(m.entries, k)
			}
		}
	}
	m.entries[key] = now.Add(ttl)
	return true, nil
}

// RedisCooldownStore implements distributed debounce cooldowns backed by Redis.
type RedisCooldownStore struct {
	client redis.Cmdable
	prefix string
}

func NewRedisCooldownStore(client redis.Cmdable, prefix string) *RedisCooldownStore {
	if prefix == "" {
		prefix = "auth:cooldown:"
	}
	return &RedisCooldownStore{client: client, prefix: prefix}
}

func (r *RedisCooldownStore) Acquire(ctx context.Context, key string, ttl time.Duration) (bool, error) {
	if ttl <= 0 || r.client == nil {
		return true, nil
	}
	return r.client.SetNX(ctx, r.prefix+key, "1", ttl).Result()
}
