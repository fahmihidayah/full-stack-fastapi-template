package config

import (
	"fmt"
	"os"
	"strings"

	"github.com/kelseyhightower/envconfig"
)

type Admin struct {
	Email    string `default:"admin@example.com"`
	Password string `default:"changethis"`
}

func NewAdmin() Admin {
	var admin Admin
	envconfig.MustProcess("ADMIN", &admin)
	if _, ok := os.LookupEnv("ADMIN_EMAIL"); !ok {
		if v := os.Getenv("FIRST_SUPERUSER"); v != "" {
			admin.Email = v
		} else if legacy := os.Getenv("AUTH_FIRST_SUPERUSER"); legacy != "" {
			admin.Email = legacy
		}
	}
	if _, ok := os.LookupEnv("ADMIN_PASSWORD"); !ok {
		if v := os.Getenv("FIRST_SUPERUSER_PASSWORD"); v != "" {
			admin.Password = v
		} else if legacy := os.Getenv("AUTH_FIRST_SUPERUSER_PASSWORD"); legacy != "" {
			admin.Password = legacy
		}
	}
	return admin
}

// ValidateSecrets refuses weak default admin credentials outside development/test.
func (a Admin) ValidateSecrets(env string) error {
	if strings.EqualFold(env, "development") || strings.EqualFold(env, "test") || env == "" {
		return nil
	}
	if a.Password == "" || a.Password == "changethis" {
		return fmt.Errorf("ADMIN_PASSWORD must be changed from default in %s environment", env)
	}
	return nil
}
