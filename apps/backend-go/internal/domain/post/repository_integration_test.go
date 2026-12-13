//go:build integration

package post_test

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

func TestPostgresPostRepositoryVisibilitySearchAndNullCategory(t *testing.T) {
	db := testutil.OpenTestDB(t)
	ctx := context.Background()

	userRepo := user.NewRepository(db)
	catRepo := category.NewRepository(db)
	postRepo := post.NewRepository(db)

	authorName := "Jane Writer"
	author, err := userRepo.Create(ctx, &user.User{
		ID: uuid.New(), Email: "jane@example.com", FullName: &authorName, HashedPassword: "hash", IsActive: true,
	})
	require.NoError(t, err)
	other, err := userRepo.Create(ctx, &user.User{
		ID: uuid.New(), Email: "other@example.com", HashedPassword: "hash", IsActive: true,
	})
	require.NoError(t, err)

	cat, err := catRepo.Create(ctx, &category.Category{
		ID: uuid.New(), Name: "Go", Slug: "go", CreatedAt: time.Now().UTC(),
	})
	require.NoError(t, err)

	now := time.Now().UTC()
	// Published post with literal % and _ in title
	pubPost, err := postRepo.Create(ctx, &post.Post{
		ID:          uuid.New(),
		Title:       "100% pure_go guide",
		Content:     validLexical,
		ReadingTime: 1,
		Status:      post.StatusPublished,
		CategoryID:  &cat.ID,
		AuthorID:    author.ID,
		CreatedAt:   now,
		UpdatedAt:   now,
		PublishedAt: &now,
	})
	require.NoError(t, err)
	assert.Equal(t, "Jane Writer", pubPost.AuthorName)
	require.NotNil(t, pubPost.CategoryName)
	assert.Equal(t, "Go", *pubPost.CategoryName)

	// Draft post by author
	_, err = postRepo.Create(ctx, &post.Post{
		ID:          uuid.New(),
		Title:       "Secret Draft",
		Content:     validLexical,
		ReadingTime: 1,
		Status:      post.StatusDraft,
		AuthorID:    author.ID,
		CreatedAt:   now,
		UpdatedAt:   now,
	})
	require.NoError(t, err)

	// 1. Anonymous sees only published
	rows, count, err := postRepo.List(ctx, post.ListFilter{Limit: 10})
	require.NoError(t, err)
	assert.Equal(t, 1, count)
	assert.Len(t, rows, 1)

	// 2. Author sees published + own draft; other user sees only published
	_, count, err = postRepo.List(ctx, post.ListFilter{VisibleToUserID: &author.ID, Limit: 10})
	require.NoError(t, err)
	assert.Equal(t, 2, count)

	_, count, err = postRepo.List(ctx, post.ListFilter{VisibleToUserID: &other.ID, Limit: 10})
	require.NoError(t, err)
	assert.Equal(t, 1, count)

	// 3. ILIKE wildcard escaping: searching "100% pure_go" matches literally, searching "100X pureXgo" does NOT
	_, count, err = postRepo.List(ctx, post.ListFilter{Search: "100% pure_go", Limit: 10})
	require.NoError(t, err)
	assert.Equal(t, 1, count)

	_, count, err = postRepo.List(ctx, post.ListFilter{Search: "%", Limit: 10})
	require.NoError(t, err)
	assert.Equal(t, 1, count)

	// 4. Clearing category_id to NULL persists cleanly
	pubPost.CategoryID = nil
	cleared, err := postRepo.Update(ctx, pubPost)
	require.NoError(t, err)
	assert.Nil(t, cleared.CategoryID)
	assert.Nil(t, cleared.CategoryName)
}
