package security_test

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"golang.org/x/crypto/bcrypt"

	"codeberg.org/gmhafiz/go8/config"
	"codeberg.org/gmhafiz/go8/internal/utility/security"
)

func TestPasswordHashAndVerify(t *testing.T) {
	hash, err := security.HashPassword("super-secret-pass")
	require.NoError(t, err)
	assert.Contains(t, hash, "$argon2id$")

	ok, upgraded, err := security.VerifyAndUpdatePassword("super-secret-pass", hash)
	require.NoError(t, err)
	assert.True(t, ok)
	assert.Empty(t, upgraded)

	ok, upgraded, err = security.VerifyAndUpdatePassword("wrong-pass", hash)
	require.NoError(t, err)
	assert.False(t, ok)
	assert.Empty(t, upgraded)
}

func TestBcryptAutoUpgradeToArgon2id(t *testing.T) {
	legacy, err := bcrypt.GenerateFromPassword([]byte("legacy-pass-123"), bcrypt.MinCost)
	require.NoError(t, err)

	ok, upgraded, err := security.VerifyAndUpdatePassword("legacy-pass-123", string(legacy))
	require.NoError(t, err)
	assert.True(t, ok)
	assert.Contains(t, upgraded, "$argon2id$")

	// Wrong password against legacy bcrypt fails without upgrade.
	ok, upgraded, err = security.VerifyAndUpdatePassword("nope", string(legacy))
	require.NoError(t, err)
	assert.False(t, ok)
	assert.Empty(t, upgraded)
}

func TestVerifyDummyAndSHA256(t *testing.T) {
	security.VerifyDummy("anything")
	d1 := security.HashTokenSHA256("token-a")
	d2 := security.HashTokenSHA256("token-a")
	d3 := security.HashTokenSHA256("token-b")
	assert.Len(t, d1, 64)
	assert.Equal(t, d1, d2)
	assert.NotEqual(t, d1, d3)
}

func TestJWTCreateVerifyAndTypeConfusion(t *testing.T) {
	secret := "test-secret-key-at-least-32-bytes"

	accessTok, err := security.CreateToken("42", security.TokenTypeAccess, secret, time.Hour)
	require.NoError(t, err)

	claims, err := security.VerifyToken(accessTok, security.TokenTypeAccess, secret)
	require.NoError(t, err)
	assert.Equal(t, "42", claims.Sub)
	assert.Equal(t, security.TokenTypeAccess, claims.Type)

	// Reject access token when password_reset token is expected.
	_, err = security.VerifyToken(accessTok, security.TokenTypePasswordReset, secret)
	assert.ErrorIs(t, err, security.ErrWrongTokenType)

	// Reject wrong secret.
	_, err = security.VerifyToken(accessTok, security.TokenTypeAccess, "wrong-secret")
	assert.ErrorIs(t, err, security.ErrInvalidToken)

	// Reject expired token.
	expiredTok, err := security.CreateToken("42", security.TokenTypeAccess, secret, -time.Second)
	require.NoError(t, err)
	_, err = security.VerifyToken(expiredTok, security.TokenTypeAccess, secret)
	assert.ErrorIs(t, err, security.ErrExpiredToken)
}

func TestConfigValidateSecrets(t *testing.T) {
	cfg := config.Auth{SecretKey: "changethis"}
	assert.NoError(t, cfg.ValidateSecrets("development", "password"))
	assert.Error(t, cfg.ValidateSecrets("production", "password"))

	strong := config.Auth{SecretKey: "very-strong-secret"}
	assert.NoError(t, strong.ValidateSecrets("production", "strong-db-pass"))
	assert.Error(t, strong.ValidateSecrets("production", "password"))

	weakAdmin := config.Admin{Email: "admin@example.com", Password: "changethis"}
	assert.NoError(t, weakAdmin.ValidateSecrets("development"))
	assert.Error(t, weakAdmin.ValidateSecrets("production"))

	strongAdmin := config.Admin{Email: "admin@example.com", Password: "strong-admin-password"}
	assert.NoError(t, strongAdmin.ValidateSecrets("production"))
}
