package middleware

import (
	"context"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"
)

// TokenDenylist tracks revoked JWT IDs (jti) until their natural expiration so
// access tokens can be invalidated immediately on logout or password change.
type TokenDenylist interface {
	Revoke(ctx context.Context, jti string, expiresAt time.Time) error
	IsRevoked(ctx context.Context, jti string) (bool, error)
}

// MemoryTokenDenylist is a thread-safe in-memory TokenDenylist suitable for single-instance deployments and tests.
type MemoryTokenDenylist struct {
	mu      sync.Mutex
	entries map[string]time.Time
}

func NewMemoryTokenDenylist() *MemoryTokenDenylist {
	return &MemoryTokenDenylist{
		entries: make(map[string]time.Time),
	}
}

func (m *MemoryTokenDenylist) Revoke(_ context.Context, jti string, expiresAt time.Time) error {
	if jti == "" {
		return nil
	}
	now := time.Now().UTC()
	if !expiresAt.After(now) {
		return nil
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if len(m.entries) > 10000 {
		for k, exp := range m.entries {
			if !exp.After(now) {
				delete(m.entries, k)
			}
		}
	}
	m.entries[jti] = expiresAt
	return nil
}

func (m *MemoryTokenDenylist) IsRevoked(_ context.Context, jti string) (bool, error) {
	if jti == "" {
		return false, nil
	}
	now := time.Now().UTC()
	m.mu.Lock()
	defer m.mu.Unlock()
	exp, ok := m.entries[jti]
	if !ok {
		return false, nil
	}
	if !exp.After(now) {
		delete(m.entries, jti)
		return false, nil
	}
	return true, nil
}

// RedisTokenDenylist stores revoked JWT IDs in Redis with a TTL matching token expiry.
type RedisTokenDenylist struct {
	client redis.Cmdable
	prefix string
}

func NewRedisTokenDenylist(client redis.Cmdable, prefix string) *RedisTokenDenylist {
	if prefix == "" {
		prefix = "auth:denylist:"
	}
	return &RedisTokenDenylist{
		client: client,
		prefix: prefix,
	}
}

func (r *RedisTokenDenylist) Revoke(ctx context.Context, jti string, expiresAt time.Time) error {
	if jti == "" || r.client == nil {
		return nil
	}
	ttl := time.Until(expiresAt)
	if ttl <= 0 {
		return nil
	}
	return r.client.Set(ctx, r.prefix+jti, "1", ttl).Err()
}

func (r *RedisTokenDenylist) IsRevoked(ctx context.Context, jti string) (bool, error) {
	if jti == "" || r.client == nil {
		return false, nil
	}
	n, err := r.client.Exists(ctx, r.prefix+jti).Result()
	if err != nil {
		return false, err
	}
	return n > 0, nil
}
