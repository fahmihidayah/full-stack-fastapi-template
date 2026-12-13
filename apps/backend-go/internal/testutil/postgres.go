//go:build integration

package testutil

import (
	"fmt"
	"os"
	"sync"
	"testing"

	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/require"

	"codeberg.org/gmhafiz/go8/database"
)

var migrateOnce sync.Once

// OpenTestDB connects to the integration test PostgreSQL database, runs Goose migrations once,
// and truncates all application tables for test isolation.
func OpenTestDB(t *testing.T) *sqlx.DB {
	t.Helper()

	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		host := envOr("DB_HOST", "localhost")
		port := envOr("DB_PORT", "5432")
		user := envOr("DB_USER", "root")
		pass := envOr("DB_PASS", "password")
		name := envOr("DB_TEST_NAME", "go8_e2e_db")
		ssl := envOr("DB_SSL_MODE", "disable")
		dsn = fmt.Sprintf("postgres://%s:%s@%s:%s/%s?sslmode=%s", user, pass, host, port, name, ssl)
	}

	db, err := sqlx.Connect("pgx", dsn)
	require.NoError(t, err, "connect to test postgres (set TEST_DATABASE_URL or start local postgres)")
	t.Cleanup(func() { _ = db.Close() })

	migrateOnce.Do(func() {
		database.Migrator(db.DB).Up()
	})

	_, err = db.Exec(`TRUNCATE TABLE refresh_tokens, media, posts, categories, users RESTART IDENTITY CASCADE`)
	require.NoError(t, err)

	return db
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
