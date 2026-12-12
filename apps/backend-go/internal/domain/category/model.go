package category

import (
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
)

var slugRe = regexp.MustCompile(`[^a-z0-9]+`)

// Slugify converts a string into a URL-safe lowercase slug.
func Slugify(value string) string {
	s := strings.ToLower(strings.TrimSpace(value))
	s = slugRe.ReplaceAllString(s, "-")
	return strings.Trim(s, "-")
}

type Category struct {
	ID          uuid.UUID `db:"id" json:"id"`
	Name        string    `db:"name" json:"name"`
	Slug        string    `db:"slug" json:"slug"`
	Description *string   `db:"description" json:"description,omitempty"`
	CreatedAt   time.Time `db:"created_at" json:"created_at"`
}

type CategoriesPublic struct {
	Data  []Category `json:"data"`
	Count int        `json:"count"`
}

type CreateRequest struct {
	Name        string  `json:"name"`
	Slug        *string `json:"slug,omitempty"`
	Description *string `json:"description,omitempty"`
}

type UpdateRequest struct {
	Name        *string `json:"name,omitempty"`
	Slug        *string `json:"slug,omitempty"`
	Description *string `json:"description,omitempty"`
}
