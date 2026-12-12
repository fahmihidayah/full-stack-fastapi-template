package main

import (
	"context"
	"fmt"
	"log"

	"codeberg.org/gmhafiz/go8/config"
	"codeberg.org/gmhafiz/go8/database"

	db "codeberg.org/gmhafiz/go8/third_party/database"
)

func main() {
	cfg := config.New()
	store := db.NewSqlx(cfg.Database)
	defer store.Close()

	seeder := database.Seeder(store.DB, cfg.Auth)
	created, err := seeder.SeedSuperuser(context.Background())
	if err != nil {
		log.Fatalf("seeding failed: %v", err)
	}
	if created {
		fmt.Printf("superuser seeded: %s\n", cfg.Auth.FirstSuperuser)
	} else {
		fmt.Printf("superuser already exists: %s (skipped)\n", cfg.Auth.FirstSuperuser)
	}
}
