package config

import (
	"fmt"
	"strings"
	"time"

	"github.com/kelseyhightower/envconfig"
)

type Auth struct {
	SecretKey                string        `split_words:"true" default:"changethis"`
	AccessTokenExpire        time.Duration `split_words:"true" default:"192h"` // 8 days
	PasswordResetTokenExpire time.Duration `split_words:"true" default:"48h"`
	FirstSuperuser           string        `split_words:"true" default:"admin@example.com"`
	FirstSuperuserPassword   string        `split_words:"true" default:"changethis"`
	RateLimitRequests        int           `split_words:"true" default:"30"`
	RateLimitWindow          time.Duration `split_words:"true" default:"1m"`
}

func NewAuth() Auth {
	var auth Auth
	envconfig.MustProcess("AUTH", &auth)
	return auth
}

// ValidateSecrets refuses weak default secrets outside development.
func (a Auth) ValidateSecrets(env string, dbPass string) error {
	if strings.EqualFold(env, "development") || strings.EqualFold(env, "test") || env == "" {
		return nil
	}
	if a.SecretKey == "" || a.SecretKey == "changethis" {
		return fmt.Errorf("AUTH_SECRET_KEY must be set to a strong value in %s environment", env)
	}
	if a.FirstSuperuserPassword == "" || a.FirstSuperuserPassword == "changethis" {
		return fmt.Errorf("AUTH_FIRST_SUPERUSER_PASSWORD must be changed from default in %s environment", env)
	}
	if dbPass == "" || dbPass == "password" || dbPass == "changethis" {
		return fmt.Errorf("DB_PASS must be changed from default in %s environment", env)
	}
	return nil
}
