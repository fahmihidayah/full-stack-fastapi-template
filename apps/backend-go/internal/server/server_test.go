package server

import (
	"context"
	"testing"
)

func TestCloseResources_NilSafe(t *testing.T) {
	s := &Server{}
	// Must not panic when sqlx, cache, cluster, and otlp are nil (default config).
	s.closeResources(context.Background())
}
