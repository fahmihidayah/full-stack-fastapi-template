package security

import (
	"crypto/sha256"
	"encoding/hex"
	"strings"

	"github.com/alexedwards/argon2id"
	"golang.org/x/crypto/bcrypt"
)

// DummyHash is used to perform a constant-cost hash verification when a user
// email is not found during login, mitigating user-enumeration timing attacks.
var DummyHash string

func init() {
	h, err := argon2id.CreateHash("dummy-password-for-timing-mitigation", argon2id.DefaultParams)
	if err == nil {
		DummyHash = h
	}
}

// HashPassword hashes a plaintext password using Argon2id.
func HashPassword(password string) (string, error) {
	return argon2id.CreateHash(password, argon2id.DefaultParams)
}

// VerifyAndUpdatePassword verifies a password against an Argon2id or legacy bcrypt hash.
// If the hash is valid bcrypt, it returns an upgraded Argon2id hash in upgradedHash.
func VerifyAndUpdatePassword(password, encodedHash string) (valid bool, upgradedHash string, err error) {
	if encodedHash == "" {
		return false, "", nil
	}

	if strings.HasPrefix(encodedHash, "$2a$") || strings.HasPrefix(encodedHash, "$2b$") || strings.HasPrefix(encodedHash, "$2y$") {
		if err := bcrypt.CompareHashAndPassword([]byte(encodedHash), []byte(password)); err != nil {
			return false, "", nil
		}
		upgraded, hashErr := HashPassword(password)
		if hashErr != nil {
			return true, "", nil
		}
		return true, upgraded, nil
	}

	match, err := argon2id.ComparePasswordAndHash(password, encodedHash)
	if err != nil {
		return false, "", err
	}
	return match, "", nil
}

// VerifyDummy runs a password comparison against DummyHash to equalize login latency.
func VerifyDummy(password string) {
	if DummyHash != "" {
		_, _ = argon2id.ComparePasswordAndHash(password, DummyHash)
	}
}

// HashTokenSHA256 computes a cryptographic SHA-256 hex digest of a token.
func HashTokenSHA256(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}
