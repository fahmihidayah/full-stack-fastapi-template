package main

import (
	"encoding/json"
	"fmt"
	"os"
	"strings"

	"codeberg.org/gmhafiz/go8/internal/server"
)

func main() {
	env := os.Getenv("API_ENV")
	if env == "" {
		env = "development"
	}
	title := os.Getenv("API_NAME")
	if title == "" {
		title = "Backend Go API"
	}
	includePrivate := strings.EqualFold(env, "development")

	spec := server.BuildOpenAPISpec(title, "0.1.0", includePrivate)
	data, err := json.MarshalIndent(spec, "", "  ")
	if err != nil {
		fmt.Fprintf(os.Stderr, "marshal openapi spec: %v\n", err)
		os.Exit(1)
	}
	fmt.Println(string(data))
}
