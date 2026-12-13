package post

import (
	"bytes"
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

type Status string

const (
	StatusDraft     Status = "draft"
	StatusPublished Status = "published"
)

func (s Status) Valid() bool {
	return s == StatusDraft || s == StatusPublished
}

// NullableUUID distinguishes between an omitted JSON field and an explicit `null` value
// so PUT/PATCH /api/v1/posts/{id} with `{"category_id": null}` clears the category.
type NullableUUID struct {
	Set   bool
	Value *uuid.UUID
}

func (n *NullableUUID) UnmarshalJSON(data []byte) error {
	n.Set = true
	trimmed := bytes.TrimSpace(data)
	if bytes.Equal(trimmed, []byte("null")) {
		n.Value = nil
		return nil
	}
	var id uuid.UUID
	if err := json.Unmarshal(trimmed, &id); err != nil {
		return err
	}
	n.Value = &id
	return nil
}

// Post represents a post row with joined author & category fields.
type Post struct {
	ID           uuid.UUID  `db:"id"`
	Title        string     `db:"title"`
	Content      string     `db:"content"`
	Excerpt      *string    `db:"excerpt"`
	ReadingTime  int        `db:"reading_time"`
	Status       Status     `db:"status"`
	CategoryID   *uuid.UUID `db:"category_id"`
	AuthorID     uuid.UUID  `db:"author_id"`
	CreatedAt    time.Time  `db:"created_at"`
	UpdatedAt    time.Time  `db:"updated_at"`
	PublishedAt  *time.Time `db:"published_at"`
	AuthorName   string     `db:"author_name"`
	CategoryName *string    `db:"category_name"`
	CategorySlug *string    `db:"category_slug"`
}

type PostAuthor struct {
	ID   uuid.UUID `json:"id"`
	Name string    `json:"name"`
}

type PostCategory struct {
	ID   uuid.UUID `json:"id"`
	Name string    `json:"name"`
	Slug string    `json:"slug"`
}

// PostSummary is the feed-friendly post representation without full Lexical JSON content.
type PostSummary struct {
	ID          uuid.UUID     `json:"id"`
	Title       string        `json:"title"`
	Excerpt     *string       `json:"excerpt"`
	ReadingTime int           `json:"reading_time"`
	Status      Status        `json:"status"`
	CategoryID  *uuid.UUID    `json:"category_id"`
	AuthorID    uuid.UUID     `json:"author_id"`
	CreatedAt   time.Time     `json:"created_at"`
	UpdatedAt   time.Time     `json:"updated_at"`
	PublishedAt *time.Time    `json:"published_at"`
	Author      PostAuthor    `json:"author"`
	Category    *PostCategory `json:"category"`
}

// PostPublic includes the full serialized Lexical JSON content.
type PostPublic struct {
	PostSummary
	Content string `json:"content"`
}

type PostsPublic struct {
	Data  []PostSummary `json:"data"`
	Count int           `json:"count"`
}

type CreateRequest struct {
	Title      string     `json:"title"`
	Content    string     `json:"content"`
	Status     *Status    `json:"status,omitempty"`
	CategoryID *uuid.UUID `json:"category_id,omitempty"`
}

type UpdateRequest struct {
	Title         *string      `json:"title,omitempty"`
	Content       *string      `json:"content,omitempty"`
	Status        *Status      `json:"status,omitempty"`
	CategoryID    NullableUUID `json:"category_id,omitempty"`
	ClearCategory bool         `json:"clear_category,omitempty"`
}

type ListFilter struct {
	VisibleToUserID  *uuid.UUID // nil means anonymous (published only) unless IncludeAllDrafts is true
	IncludeAllDrafts bool
	CategoryID       *uuid.UUID
	Status           *Status
	AuthorID         *uuid.UUID
	Search           string
	Skip             int
	Limit            int
}

func ToSummary(p *Post) PostSummary {
	var cat *PostCategory
	if p.CategoryID != nil && p.CategoryName != nil && p.CategorySlug != nil {
		cat = &PostCategory{
			ID:   *p.CategoryID,
			Name: *p.CategoryName,
			Slug: *p.CategorySlug,
		}
	}
	return PostSummary{
		ID:          p.ID,
		Title:       p.Title,
		Excerpt:     p.Excerpt,
		ReadingTime: p.ReadingTime,
		Status:      p.Status,
		CategoryID:  p.CategoryID,
		AuthorID:    p.AuthorID,
		CreatedAt:   p.CreatedAt,
		UpdatedAt:   p.UpdatedAt,
		PublishedAt: p.PublishedAt,
		Author: PostAuthor{
			ID:   p.AuthorID,
			Name: p.AuthorName,
		},
		Category: cat,
	}
}

func ToPublic(p *Post) PostPublic {
	return PostPublic{
		PostSummary: ToSummary(p),
		Content:     p.Content,
	}
}
