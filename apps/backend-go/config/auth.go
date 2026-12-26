package config

import (
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/kelseyhightower/envconfig"
)

type Auth struct {
	SecretKey                string        `split_words:"true" default:"changethis"`
	AccessTokenExpire        time.Duration `split_words:"true" default:"30m"`
	RefreshTokenExpire       time.Duration `split_words:"true" default:"168h"` // 7 days
	PasswordResetTokenExpire time.Duration `split_words:"true" default:"48h"`
	PasswordResetDebounce    time.Duration `split_words:"true" default:"2m"`
	RequireEmailVerification bool          `split_words:"true" default:"false"`
	ConfirmationTokenExpire  time.Duration `split_words:"true" default:"24h"`
	ConfirmationDebounce     time.Duration `split_words:"true" default:"2m"`
	StepUpAuthThreshold      time.Duration `split_words:"true" default:"15m"`
	DefaultScopes            []string      `split_words:"true" default:"app"`
	RateLimitRequests        int           `split_words:"true" default:"30"`
	RateLimitWindow          time.Duration `split_words:"true" default:"1m"`
	TrustedProxies           []string      `split_words:"true"`

	// OAuth2 / OIDC external identity providers
	OAuthRedirectBaseURL string `split_words:"true"`
	OAuthStateTTL        time.Duration `split_words:"true" default:"10m"`
	GoogleClientID       string `split_words:"true"`
	GoogleClientSecret   string `split_words:"true"`
	GitHubClientID       string `split_words:"true"`
	GitHubClientSecret   string `split_words:"true"`
}

func NewAuth() Auth {
	var auth Auth
	envconfig.MustProcess("AUTH", &auth)
	if _, ok := os.LookupEnv("AUTH_SECRET_KEY"); !ok {
		if v := os.Getenv("SECRET_KEY"); v != "" {
			auth.SecretKey = v
		}
	}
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
	if dbPass == "" || dbPass == "password" || dbPass == "changethis" {
		return fmt.Errorf("DB_PASS must be changed from default in %s environment", env)
	}
	return nil
}
