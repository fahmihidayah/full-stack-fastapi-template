package database_test

import (
	"context"
	"testing"

	"github.com/stretchr/testify/assert"

	"codeberg.org/gmhafiz/go8/config"
	"codeberg.org/gmhafiz/go8/database"
)

func TestSeedSuperuserValidation(t *testing.T) {
	ctx := context.Background()

	tests := []struct {
		name    string
		cfg     config.Admin
		wantErr string
	}{
		{
			name:    "empty email and password",
			cfg:     config.Admin{},
			wantErr: "ADMIN_EMAIL and ADMIN_PASSWORD must be configured",
		},
		{
			name:    "empty password",
			cfg:     config.Admin{Email: "admin@example.com"},
			wantErr: "ADMIN_EMAIL and ADMIN_PASSWORD must be configured",
		},
		{
			name:    "empty email",
			cfg:     config.Admin{Password: "secret-pass"},
			wantErr: "ADMIN_EMAIL and ADMIN_PASSWORD must be configured",
		},
		{
			name:    "invalid email format",
			cfg:     config.Admin{Email: "not-an-email", Password: "secret-pass"},
			wantErr: "ADMIN_EMAIL must be a valid email address",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			seeder := database.Seeder(nil, tc.cfg)
			created, err := seeder.SeedSuperuser(ctx)
			assert.False(t, created)
			assert.EqualError(t, err, tc.wantErr)
		})
	}
}
