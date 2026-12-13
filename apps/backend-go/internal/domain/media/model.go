package media

import (
	"time"

	"github.com/google/uuid"
)

// Media represents a stored file or image record in the media table.
type Media struct {
	ID               uuid.UUID `db:"id"`
	Filename         string    `db:"filename"`
	OriginalFilename string    `db:"original_filename"`
	ContentType      string    `db:"content_type"`
	Size             int64     `db:"size"`
	StorageBackend   string    `db:"storage_backend"`
	StorageKey       string    `db:"storage_key"`
	Width            *int      `db:"width"`
	Height           *int      `db:"height"`
	AltText          *string   `db:"alt_text"`
	OwnerID          uuid.UUID `db:"owner_id"`
	CreatedAt        time.Time `db:"created_at"`
}

// MediaPublic is the API response representation of a media record.
type MediaPublic struct {
	ID               uuid.UUID `json:"id"`
	Filename         string    `json:"filename"`
	OriginalFilename string    `json:"original_filename"`
	ContentType      string    `json:"content_type"`
	Size             int64     `json:"size"`
	StorageBackend   string    `json:"storage_backend"`
	StorageKey       string    `json:"storage_key"`
	Width            *int      `json:"width"`
	Height           *int      `json:"height"`
	AltText          *string   `json:"alt_text"`
	OwnerID          uuid.UUID `json:"owner_id"`
	CreatedAt        time.Time `json:"created_at"`
	URL              string    `json:"url"`
}

type MediaListPublic struct {
	Data  []MediaPublic `json:"data"`
	Count int           `json:"count"`
}

type UpdateRequest struct {
	Filename *string `json:"filename,omitempty"`
	AltText  *string `json:"alt_text,omitempty"`
}

// ConvertWebPRequest is accepted for FastAPI client compatibility.
// Note: backend-go uses pure-Go lossless WebP encoding (CGO_ENABLED=0), so lossy quality tuning is not applied.
type ConvertWebPRequest struct{}
