package database

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"codeberg.org/gmhafiz/go8/config"
	"codeberg.org/gmhafiz/go8/internal/utility/security"
)

// Seed provides idempotent initial-data seeding for the database.
type Seed struct {
	DB  *sql.DB
	Cfg config.Admin
}

// Seeder constructs a Seed runner with the given database and admin config.
func Seeder(db *sql.DB, cfg config.Admin) *Seed {
	return &Seed{
		DB:  db,
		Cfg: cfg,
	}
}

// SeedSuperuser idempotently creates the configured initial admin account if it does not exist.
// Returns created=true if a new superuser row was inserted, or created=false if it already existed.
func (m *Seed) SeedSuperuser(ctx context.Context) (bool, error) {
	email := strings.TrimSpace(strings.ToLower(m.Cfg.Email))
	password := m.Cfg.Password
	if email == "" || password == "" {
		return false, errors.New("ADMIN_EMAIL and ADMIN_PASSWORD must be configured")
	}
	if !strings.Contains(email, "@") {
		return false, errors.New("ADMIN_EMAIL must be a valid email address")
	}

	var exists bool
	err := m.DB.QueryRowContext(
		ctx,
		`SELECT EXISTS(SELECT 1 FROM users WHERE LOWER(email) = LOWER($1))`,
		email,
	).Scan(&exists)
	if err != nil {
		return false, fmt.Errorf("check existing superuser: %w", err)
	}
	if exists {
		return false, nil
	}

	hashed, err := security.HashPassword(password)
	if err != nil {
		return false, fmt.Errorf("hash superuser password: %w", err)
	}

	now := time.Now().UTC()
	res, err := m.DB.ExecContext(
		ctx,
		`INSERT INTO users (first_name, last_name, full_name, email, password, is_active, is_superuser, verified_at, created_at)
		 VALUES ($1, $2, $3, $4, $5, TRUE, TRUE, $6, $6)
		 ON CONFLICT (email) DO NOTHING`,
		"Admin",
		"User",
		"Admin User",
		email,
		hashed,
		now,
	)
	if err != nil {
		return false, fmt.Errorf("insert superuser: %w", err)
	}

	rows, _ := res.RowsAffected()
	return rows > 0, nil
}
