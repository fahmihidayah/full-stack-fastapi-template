package config

import (
	"time"

	"github.com/kelseyhightower/envconfig"
)

type Email struct {
	SMTPHost     string        `split_words:"true" default:""`
	SMTPPort     int           `split_words:"true" default:"587"`
	SMTPTLS      bool          `split_words:"true" default:"true"`
	SMTPSSL      bool          `split_words:"true" default:"false"`
	SMTPUser     string        `split_words:"true" default:""`
	SMTPPassword string        `split_words:"true" default:""`
	FromEmail    string        `split_words:"true" default:""`
	FromName     string        `split_words:"true" default:"go8_api"`
	Timeout      time.Duration `split_words:"true" default:"15s"`
}

func NewEmail() Email {
	var email Email
	envconfig.MustProcess("EMAIL", &email)
	return email
}

func (e Email) Enabled() bool {
	return e.SMTPHost != "" && e.FromEmail != ""
}
