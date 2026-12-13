package config

import (
	"time"

	"github.com/kelseyhightower/envconfig"
)

type API struct {
	Name              string        `default:"go8_api"`
	Env               string        `default:"development"`
	Host              string        `default:"0.0.0.0"`
	Port              string        `default:"3080"`
	FrontendHost      string        `split_words:"true" default:"http://localhost:3000"`
	ReadHeaderTimeout time.Duration `split_words:"true" default:"60s"`
	GracefulTimeout   time.Duration `split_words:"true" default:"8s"`

	LogLevel   string `split_words:"true" default:"info"`
	LogFormat  string `split_words:"true" default:""`
	RequestLog bool   `split_words:"true" default:"true"`
	RunSwagger bool   `split_words:"true" default:"false"`
}

func NewAPI() API {
	var api API
	envconfig.MustProcess("API", &api)

	return api
}
