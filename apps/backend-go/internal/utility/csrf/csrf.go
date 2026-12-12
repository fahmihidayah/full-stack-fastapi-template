package csrf

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
)

// ValidToken Checks if CSRF token is valid
func ValidToken(ctx context.Context, db *sql.DB, token string) bool {
	if token == "" {
		return false
	}
	hash := sum(token)

	var exists bool
	row := db.QueryRowContext(ctx, `
			SELECT EXISTS(
				SELECT token FROM sessions 
				WHERE token = $1 
				  AND current_timestamp < expiry
			) `, hash)
	if err := row.Scan(&exists); err != nil {
		return false
	}
	return exists
}

// ValidAndDeleteToken deletes the token from the store if and only if token is valid.
// Useful for one-time token use.
func ValidAndDeleteToken(ctx context.Context, db *sql.DB, token string) error {
	if token == "" {
		return errors.New("csrf token is required")
	}
	hash := sum(token)

	res, err := db.ExecContext(ctx, `
		DELETE FROM sessions WHERE token = $1 AND current_timestamp < expiry
	`, hash)
	if err != nil {
		return err
	}

	rowsAffected, err := res.RowsAffected()
	if err != nil {
		return errors.New("token not found")
	}

	if rowsAffected != 1 {
		return errors.New("no csrf token was found")
	}
	return nil
}

func sum(token string) string {
	h := sha256.Sum256([]byte(token))
	return hex.EncodeToString(h[:])
}
