package config_test

import (
	"os"
	"testing"

	"github.com/stretchr/testify/assert"

	"codeberg.org/gmhafiz/go8/config"
)

func unsetEnv(t *testing.T, keys ...string) {
	t.Helper()
	for _, k := range keys {
		orig, had := os.LookupEnv(k)
		_ = os.Unsetenv(k)
		t.Cleanup(func() {
			if had {
				_ = os.Setenv(k, orig)
			} else {
				_ = os.Unsetenv(k)
			}
		})
	}
}

func TestNewAdminDefaults(t *testing.T) {
	unsetEnv(t, "ADMIN_EMAIL", "ADMIN_PASSWORD", "AUTH_FIRST_SUPERUSER", "AUTH_FIRST_SUPERUSER_PASSWORD")

	adm := config.NewAdmin()
	assert.Equal(t, "admin@example.com", adm.Email)
	assert.Equal(t, "changethis", adm.Password)
}

func TestNewAdminFromEnv(t *testing.T) {
	unsetEnv(t, "ADMIN_EMAIL", "ADMIN_PASSWORD", "AUTH_FIRST_SUPERUSER", "AUTH_FIRST_SUPERUSER_PASSWORD")
	t.Setenv("ADMIN_EMAIL", "owner@example.com")
	t.Setenv("ADMIN_PASSWORD", "super-strong-password")

	adm := config.NewAdmin()
	assert.Equal(t, "owner@example.com", adm.Email)
	assert.Equal(t, "super-strong-password", adm.Password)
}

func TestNewAdminLegacyFallbackAndPrecedence(t *testing.T) {
	unsetEnv(t, "ADMIN_EMAIL", "ADMIN_PASSWORD", "AUTH_FIRST_SUPERUSER", "AUTH_FIRST_SUPERUSER_PASSWORD")
	t.Setenv("AUTH_FIRST_SUPERUSER", "legacy@example.com")
	t.Setenv("AUTH_FIRST_SUPERUSER_PASSWORD", "legacy-pass")

	adm := config.NewAdmin()
	assert.Equal(t, "legacy@example.com", adm.Email)
	assert.Equal(t, "legacy-pass", adm.Password)

	// ADMIN_EMAIL and ADMIN_PASSWORD take precedence over legacy vars.
	t.Setenv("ADMIN_EMAIL", "primary@example.com")
	t.Setenv("ADMIN_PASSWORD", "primary-pass")

	adm = config.NewAdmin()
	assert.Equal(t, "primary@example.com", adm.Email)
	assert.Equal(t, "primary-pass", adm.Password)
}

func TestAdminValidateSecrets(t *testing.T) {
	weak := config.Admin{Email: "admin@example.com", Password: "changethis"}
	assert.NoError(t, weak.ValidateSecrets("development"))
	assert.NoError(t, weak.ValidateSecrets("test"))
	assert.NoError(t, weak.ValidateSecrets(""))
	assert.Error(t, weak.ValidateSecrets("production"))

	empty := config.Admin{Email: "admin@example.com", Password: ""}
	assert.Error(t, empty.ValidateSecrets("production"))

	strong := config.Admin{Email: "admin@example.com", Password: "unique-strong-password"}
	assert.NoError(t, strong.ValidateSecrets("production"))
}
