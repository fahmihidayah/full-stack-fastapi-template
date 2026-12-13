package middleware

import (
	"context"
	"log/slog"
	"math"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"
)

// RateLimitStore abstracts rate-limit counter persistence (in-memory or Redis).
type RateLimitStore interface {
	Allow(ctx context.Context, key string, limit int, window time.Duration, now time.Time) (allowed bool, retryAfter time.Duration, err error)
}

type rateBucket struct {
	count   int
	resetAt time.Time
}

// MemoryRateLimitStore is a single-instance fixed-window in-memory rate limit store with a hard bucket cap.
type MemoryRateLimitStore struct {
	mu      sync.Mutex
	buckets map[string]*rateBucket
}

func NewMemoryRateLimitStore() *MemoryRateLimitStore {
	return &MemoryRateLimitStore{
		buckets: make(map[string]*rateBucket),
	}
}

func (m *MemoryRateLimitStore) Allow(_ context.Context, key string, limit int, window time.Duration, now time.Time) (bool, time.Duration, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	if len(m.buckets) > 10000 {
		for k, b := range m.buckets {
			if now.After(b.resetAt) {
				delete(m.buckets, k)
			}
		}
		if len(m.buckets) > 10000 {
			for k := range m.buckets {
				delete(m.buckets, k)
				if len(m.buckets) <= 8000 {
					break
				}
			}
		}
	}

	b, ok := m.buckets[key]
	if !ok || now.After(b.resetAt) {
		m.buckets[key] = &rateBucket{
			count:   1,
			resetAt: now.Add(window),
		}
		return true, 0, nil
	}

	if b.count >= limit {
		retryAfter := b.resetAt.Sub(now)
		if retryAfter < time.Second {
			retryAfter = time.Second
		}
		return false, retryAfter, nil
	}
	b.count++
	return true, 0, nil
}

// redisFixedWindowScript atomically increments a rate-limit key, sets its TTL on first hit,
// and returns {current_count, pttl_ms}.
var redisFixedWindowScript = redis.NewScript(`
local current = redis.call("INCR", KEYS[1])
if current == 1 then
	redis.call("PEXPIRE", KEYS[1], ARGV[1])
end
local ttl = redis.call("PTTL", KEYS[1])
return {current, ttl}
`)

// RedisRateLimitStore implements distributed fixed-window rate limiting backed by Redis or Redis Cluster.
type RedisRateLimitStore struct {
	client redis.UniversalClient
	prefix string
}

func NewRedisRateLimitStore(client redis.UniversalClient, prefix string) *RedisRateLimitStore {
	if prefix == "" {
		prefix = "ratelimit:"
	}
	return &RedisRateLimitStore{
		client: client,
		prefix: prefix,
	}
}

func (rs *RedisRateLimitStore) Allow(ctx context.Context, key string, limit int, window time.Duration, _ time.Time) (bool, time.Duration, error) {
	res, err := redisFixedWindowScript.Run(ctx, rs.client, []string{rs.prefix + key}, window.Milliseconds()).Int64Slice()
	if err != nil {
		return false, 0, err
	}
	if len(res) < 2 {
		return true, 0, nil
	}
	count := int(res[0])
	ttlMs := res[1]
	if count > limit {
		retryAfter := time.Duration(ttlMs) * time.Millisecond
		if retryAfter < time.Second {
			retryAfter = time.Second
		}
		return false, retryAfter, nil
	}
	return true, 0, nil
}

// RateLimiter provides a per-IP rate limiter middleware with pluggable storage and trusted-proxy support.
type RateLimiter struct {
	store          RateLimitStore
	fallback       *MemoryRateLimitStore
	limit          int
	window         time.Duration
	trustedProxies []*net.IPNet
}

// NewRateLimiter creates an in-memory per-IP rate limiter allowing up to limit requests per window.
func NewRateLimiter(limit int, window time.Duration, trustedProxies ...string) *RateLimiter {
	return NewRateLimiterWithStore(NewMemoryRateLimitStore(), limit, window, trustedProxies...)
}

// NewRateLimiterWithStore creates a per-IP rate limiter backed by the given RateLimitStore (e.g., RedisRateLimitStore).
// If the primary store returns an error at runtime, it gracefully falls back to an in-memory store.
func NewRateLimiterWithStore(store RateLimitStore, limit int, window time.Duration, trustedProxies ...string) *RateLimiter {
	if limit <= 0 {
		limit = 30
	}
	if window <= 0 {
		window = time.Minute
	}
	fallback := NewMemoryRateLimitStore()
	if store == nil {
		store = fallback
	}
	return &RateLimiter{
		store:          store,
		fallback:       fallback,
		limit:          limit,
		window:         window,
		trustedProxies: parseTrustedProxies(trustedProxies),
	}
}

func parseTrustedProxies(entries []string) []*net.IPNet {
	var nets []*net.IPNet
	for _, raw := range entries {
		s := strings.TrimSpace(raw)
		if s == "" {
			continue
		}
		if !strings.Contains(s, "/") {
			ip := net.ParseIP(s)
			if ip == nil {
				continue
			}
			bits := 32
			if ip.To4() == nil {
				bits = 128
			}
			nets = append(nets, &net.IPNet{IP: ip, Mask: net.CIDRMask(bits, bits)})
			continue
		}
		if _, cidr, err := net.ParseCIDR(s); err == nil {
			nets = append(nets, cidr)
		}
	}
	return nets
}

func (rl *RateLimiter) Allow(key string, now time.Time) bool {
	allowed, _ := rl.allowWithRetryAfter(context.Background(), key, now)
	return allowed
}

func (rl *RateLimiter) allowWithRetryAfter(ctx context.Context, key string, now time.Time) (bool, time.Duration) {
	allowed, retryAfter, err := rl.store.Allow(ctx, key, rl.limit, rl.window, now)
	if err != nil {
		slog.WarnContext(ctx, "rate_limiter_store_error_fallback_memory", "error", err)
		allowed, retryAfter, _ = rl.fallback.Allow(ctx, key, rl.limit, rl.window, now)
	}
	return allowed, retryAfter
}

// Middleware rejects requests exceeding the configured per-IP rate limit with HTTP 429.
func (rl *RateLimiter) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ip := rl.clientIP(r)
		allowed, retryAfter := rl.allowWithRetryAfter(r.Context(), ip, time.Now())
		if !allowed {
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("Retry-After", strconv.Itoa(int(math.Ceil(retryAfter.Seconds()))))
			w.WriteHeader(http.StatusTooManyRequests)
			_, _ = w.Write([]byte(`{"detail":"Too many requests. Please try again later."}`))
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (rl *RateLimiter) isTrustedProxy(remoteHost string) bool {
	if len(rl.trustedProxies) == 0 {
		return false
	}
	ip := net.ParseIP(remoteHost)
	if ip == nil {
		return false
	}
	for _, cidr := range rl.trustedProxies {
		if cidr.Contains(ip) {
			return true
		}
	}
	return false
}

func (rl *RateLimiter) clientIP(r *http.Request) string {
	remoteHost, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		remoteHost = r.RemoteAddr
	}
	if rl.isTrustedProxy(remoteHost) {
		if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
			if first, _, ok := strings.Cut(xff, ","); ok {
				return strings.TrimSpace(first)
			}
			return strings.TrimSpace(xff)
		}
	}
	return remoteHost
}
