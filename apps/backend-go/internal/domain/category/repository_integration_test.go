//go:build integration

package category_test

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"codeberg.org/gmhafiz/go8/internal/domain/category"
	"codeberg.org/gmhafiz/go8/internal/domain/post"
	"codeberg.org/gmhafiz/go8/internal/domain/user"
	"codeberg.org/gmhafiz/go8/internal/testutil"
)

func TestPostgresCategoryRepositoryConstraints(t *testing.T) {
	db := testutil.OpenTestDB(t)
	ctx := context.Background()

	catRepo := category.NewRepository(db)
	userRepo := user.NewRepository(db)
	postRepo := post.NewRepository(db)

	// 1. Create & duplicate conflict
	desc := "Engineering articles"
	c, err := catRepo.Create(ctx, &category.Category{
		ID:          uuid.New(),
		Name:        "Engineering",
		Slug:        "engineering",
		Description: &desc,
		CreatedAt:   time.Now().UTC(),
	})
	require.NoError(t, err)

	_, err = catRepo.Create(ctx, &category.Category{
		ID:        uuid.New(),
		Name:      "Engineering",
		Slug:      "engineering-2",
		CreatedAt: time.Now().UTC(),
	})
	assert.ErrorIs(t, err, category.ErrConflict)

	// 2. ON DELETE RESTRICT returns ErrInUse when referenced by a post
	author, err := userRepo.Create(ctx, &user.User{
		ID: uuid.New(), Email: "author@example.com", HashedPassword: "hash", IsActive: true,
	})
	require.NoError(t, err)

	now := time.Now().UTC()
	p, err := postRepo.Create(ctx, &post.Post{
		ID:          uuid.New(),
		Title:       "Categorized Post",
		Content:     `{"root":{"type":"root","children":[]}}`,
		ReadingTime: 1,
		Status:      post.StatusPublished,
		CategoryID:  &c.ID,
		AuthorID:    author.ID,
		CreatedAt:   now,
		UpdatedAt:   now,
		PublishedAt: &now,
	})
	require.NoError(t, err)

	err = catRepo.Delete(ctx, c.ID)
	assert.ErrorIs(t, err, category.ErrInUse)

	// 3. Delete succeeds once referencing post is deleted
	require.NoError(t, postRepo.Delete(ctx, p.ID))
	require.NoError(t, catRepo.Delete(ctx, c.ID))
}
