//go:build integration

package user_test

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"codeberg.org/gmhafiz/go8/internal/domain/user"
	"codeberg.org/gmhafiz/go8/internal/testutil"
	"codeberg.org/gmhafiz/go8/internal/utility/security"
)

func TestPostgresUserAndRefreshTokenRepositories(t *testing.T) {
	db := testutil.OpenTestDB(t)
	ctx := context.Background()

	repo := user.NewRepository(db)
	refreshRepo := user.NewRefreshTokenRepository(db)

	// 1. Create user & verify UUID + case-insensitive lookup
	fullName := "Alice Example"
	hash, err := security.HashPassword("password123")
	require.NoError(t, err)

	created, err := repo.Create(ctx, &user.User{
		ID:             uuid.New(),
		Email:          "Alice@Example.com",
		FullName:       &fullName,
		HashedPassword: hash,
		IsActive:       true,
		IsSuperuser:    false,
	})
	require.NoError(t, err)
	assert.NotEqual(t, uuid.Nil, created.ID)
	assert.Equal(t, "alice@example.com", created.Email)

	byEmail, err := repo.GetByEmail(ctx, "ALICE@EXAMPLE.COM")
	require.NoError(t, err)
	assert.Equal(t, created.ID, byEmail.ID)

	// 2. Duplicate email -> ErrEmailConflict
	_, err = repo.Create(ctx, &user.User{
		ID:             uuid.New(),
		Email:          "alice@example.com",
		HashedPassword: hash,
		IsActive:       true,
	})
	assert.ErrorIs(t, err, user.ErrEmailConflict)

	// 3. Update & UpdatePasswordHash
	newName := "Alice Updated"
	created.FullName = &newName
	updated, err := repo.Update(ctx, created)
	require.NoError(t, err)
	require.NotNil(t, updated.FullName)
	assert.Equal(t, "Alice Updated", *updated.FullName)

	newHash, err := security.HashPassword("newpassword456")
	require.NoError(t, err)
	require.NoError(t, repo.UpdatePasswordHash(ctx, created.ID, newHash))

	reloaded, err := repo.GetByID(ctx, created.ID)
	require.NoError(t, err)
	assert.Equal(t, newHash, reloaded.HashedPassword)

	// 4. Refresh token create, rotate, double-rotate rejection, and family revocation
	familyID := uuid.New()
	_, hash1, err := security.GenerateOpaqueToken()
	require.NoError(t, err)
	rt1 := &user.RefreshToken{
		ID:        uuid.New(),
		UserID:    created.ID,
		TokenHash: hash1,
		FamilyID:  familyID,
		ExpiresAt: time.Now().UTC().Add(time.Hour),
	}
	require.NoError(t, refreshRepo.Create(ctx, rt1))

	got1, err := refreshRepo.GetByHash(ctx, hash1)
	require.NoError(t, err)
	assert.Nil(t, got1.RevokedAt)

	_, hash2, err := security.GenerateOpaqueToken()
	require.NoError(t, err)
	rt2 := &user.RefreshToken{
		ID:        uuid.New(),
		UserID:    created.ID,
		TokenHash: hash2,
		FamilyID:  familyID,
		ExpiresAt: time.Now().UTC().Add(time.Hour),
	}
	require.NoError(t, refreshRepo.Rotate(ctx, rt1.ID, hash2, rt2))

	// Re-rotating rt1 must fail with ErrInvalidRefreshToken
	_, hash3, err := security.GenerateOpaqueToken()
	require.NoError(t, err)
	err = refreshRepo.Rotate(ctx, rt1.ID, hash3, &user.RefreshToken{
		ID: uuid.New(), UserID: created.ID, TokenHash: hash3, FamilyID: familyID, ExpiresAt: time.Now().UTC().Add(time.Hour),
	})
	assert.ErrorIs(t, err, user.ErrInvalidRefreshToken)

	// RevokeFamily revokes rt2
	require.NoError(t, refreshRepo.RevokeFamily(ctx, familyID))
	got2, err := refreshRepo.GetByHash(ctx, hash2)
	require.NoError(t, err)
	assert.NotNil(t, got2.RevokedAt)

	// 5. List & Delete (cascades refresh_tokens)
	list, count, err := repo.List(ctx, 0, 10)
	require.NoError(t, err)
	assert.Equal(t, 1, count)
	assert.Len(t, list, 1)

	require.NoError(t, repo.Delete(ctx, created.ID))
	_, err = repo.GetByID(ctx, created.ID)
	assert.ErrorIs(t, err, user.ErrNotFound)
}
