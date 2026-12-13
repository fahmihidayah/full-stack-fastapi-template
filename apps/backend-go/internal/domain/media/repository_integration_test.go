//go:build integration

package media_test

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"codeberg.org/gmhafiz/go8/internal/domain/media"
	"codeberg.org/gmhafiz/go8/internal/domain/user"
	"codeberg.org/gmhafiz/go8/internal/testutil"
)

func TestPostgresMediaRepositoryOwnerScopeAndKeys(t *testing.T) {
	db := testutil.OpenTestDB(t)
	ctx := context.Background()

	userRepo := user.NewRepository(db)
	mediaRepo := media.NewRepository(db)

	u1, err := userRepo.Create(ctx, &user.User{
		ID: uuid.New(), Email: "u1@example.com", HashedPassword: "hash", IsActive: true,
	})
	require.NoError(t, err)
	u2, err := userRepo.Create(ctx, &user.User{
		ID: uuid.New(), Email: "u2@example.com", HashedPassword: "hash", IsActive: true,
	})
	require.NoError(t, err)

	now := time.Now().UTC()
	_, err = mediaRepo.Create(ctx, &media.Media{
		ID: uuid.New(), Filename: "a.webp", OriginalFilename: "a.png",
		ContentType: "image/webp", Size: 120, StorageBackend: "local",
		StorageKey: "2026/12/a.webp", OwnerID: u1.ID, CreatedAt: now,
	})
	require.NoError(t, err)
	_, err = mediaRepo.Create(ctx, &media.Media{
		ID: uuid.New(), Filename: "b.pdf", OriginalFilename: "b.pdf",
		ContentType: "application/pdf", Size: 500, StorageBackend: "local",
		StorageKey: "2026/12/b.pdf", OwnerID: u2.ID, CreatedAt: now,
	})
	require.NoError(t, err)

	// Owner-scoped list for u1 returns only u1's media
	rows, count, err := mediaRepo.List(ctx, &u1.ID, "", 0, 10)
	require.NoError(t, err)
	assert.Equal(t, 1, count)
	assert.Equal(t, "a.webp", rows[0].Filename)

	// Superuser (nil owner) + MIME prefix filter
	rows, count, err = mediaRepo.List(ctx, nil, "image/", 0, 10)
	require.NoError(t, err)
	assert.Equal(t, 1, count)
	assert.Equal(t, "image/webp", rows[0].ContentType)

	// ListKeysByOwner returns u1's keys for user-delete cleanup
	keys, err := mediaRepo.ListKeysByOwner(ctx, u1.ID)
	require.NoError(t, err)
	assert.Equal(t, []string{"2026/12/a.webp"}, keys)

	// Deleting user cascades media rows
	require.NoError(t, userRepo.Delete(ctx, u1.ID))
	keys, err = mediaRepo.ListKeysByOwner(ctx, u1.ID)
	require.NoError(t, err)
	assert.Empty(t, keys)
}
