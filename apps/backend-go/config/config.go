package config

import (
	"log"

	"github.com/joho/godotenv"
)

type Config struct {
	API
	Admin
	Auth
	Cors
	Email
	Media

	Database
	Cache

	OpenTelemetry
}

func New() *Config {
	err := godotenv.Load()
	if err != nil {
		log.Println(err)
	}

	return &Config{
		API:           NewAPI(),
		Admin:         NewAdmin(),
		Auth:          NewAuth(),
		Cors:          NewCors(),
		Email:         NewEmail(),
		Media:         NewMedia(),
		Database:      DataStore(),
		Cache:         NewCache(),
		OpenTelemetry: NewOpenTelemetry(),
	}
}
