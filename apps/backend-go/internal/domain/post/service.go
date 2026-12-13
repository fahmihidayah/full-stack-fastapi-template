package post

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"

	"codeberg.org/gmhafiz/go8/internal/middleware"
)

var (
	ErrInvalidTitle  = errors.New("post title must be between 1 and 255 characters")
	ErrInvalidStatus = errors.New("post status must be 'draft' or 'published'")
	ErrForbidden     = errors.New("not enough permissions")
)

type Service struct {
	repo Repository
}

func NewService(repo Repository) *Service {
	return &Service{repo: repo}
}

func (s *Service) List(ctx context.Context, actor *middleware.AuthUser, f ListFilter) (*PostsPublic, error) {
	if actor != nil {
		if actor.IsSuperuser {
			f.IncludeAllDrafts = true
		} else {
			uid := actor.ID
			f.VisibleToUserID = &uid
		}
	}
	if f.Limit <= 0 || f.Limit > 100 {
		f.Limit = 100
	}
	if f.Skip < 0 {
		f.Skip = 0
	}

	rows, count, err := s.repo.List(ctx, f)
	if err != nil {
		return nil, err
	}
	out := make([]PostSummary, 0, len(rows))
	for _, p := range rows {
		out = append(out, ToSummary(p))
	}
	return &PostsPublic{Data: out, Count: count}, nil
}

func (s *Service) Get(ctx context.Context, actor *middleware.AuthUser, id uuid.UUID) (*PostPublic, error) {
	p, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	if p.Status == StatusDraft {
		if actor == nil || (p.AuthorID != actor.ID && !actor.IsSuperuser) {
			return nil, ErrNotFound
		}
	}
	pub := ToPublic(p)
	return &pub, nil
}

func (s *Service) Create(ctx context.Context, actor *middleware.AuthUser, req CreateRequest) (*PostPublic, error) {
	title := strings.TrimSpace(req.Title)
	if len(title) == 0 || len(title) > 255 {
		return nil, ErrInvalidTitle
	}
	validatedContent, err := ValidateContent(req.Content)
	if err != nil {
		return nil, err
	}

	status := StatusDraft
	if req.Status != nil {
		if !req.Status.Valid() {
			return nil, ErrInvalidStatus
		}
		status = *req.Status
	}

	plainText := ExtractText(validatedContent)
	excerpt := BuildExcerpt(plainText, ExcerptLength)
	readTime := ReadingTimeMinutes(plainText)

	now := time.Now().UTC()
	var publishedAt *time.Time
	if status == StatusPublished {
		publishedAt = &now
	}

	p := &Post{
		ID:          uuid.New(),
		Title:       title,
		Content:     validatedContent,
		Excerpt:     excerpt,
		ReadingTime: readTime,
		Status:      status,
		CategoryID:  req.CategoryID,
		AuthorID:    actor.ID,
		CreatedAt:   now,
		UpdatedAt:   now,
		PublishedAt: publishedAt,
	}

	created, err := s.repo.Create(ctx, p)
	if err != nil {
		return nil, err
	}
	pub := ToPublic(created)
	return &pub, nil
}

func (s *Service) Update(ctx context.Context, actor *middleware.AuthUser, id uuid.UUID, req UpdateRequest) (*PostPublic, error) {
	p, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	if p.AuthorID != actor.ID && !actor.IsSuperuser {
		return nil, ErrForbidden
	}

	if req.Title != nil {
		title := strings.TrimSpace(*req.Title)
		if len(title) == 0 || len(title) > 255 {
			return nil, ErrInvalidTitle
		}
		p.Title = title
	}
	if req.Content != nil {
		validatedContent, err := ValidateContent(*req.Content)
		if err != nil {
			return nil, err
		}
		p.Content = validatedContent
		plainText := ExtractText(validatedContent)
		p.Excerpt = BuildExcerpt(plainText, ExcerptLength)
		p.ReadingTime = ReadingTimeMinutes(plainText)
	}
	if req.ClearCategory {
		p.CategoryID = nil
	} else if req.CategoryID.Set {
		p.CategoryID = req.CategoryID.Value
	}

	now := time.Now().UTC()
	if req.Status != nil {
		if !req.Status.Valid() {
			return nil, ErrInvalidStatus
		}
		if *req.Status == StatusPublished && p.PublishedAt == nil {
			p.PublishedAt = &now
		}
		p.Status = *req.Status
	}
	p.UpdatedAt = now

	updated, err := s.repo.Update(ctx, p)
	if err != nil {
		return nil, err
	}
	pub := ToPublic(updated)
	return &pub, nil
}

func (s *Service) Delete(ctx context.Context, actor *middleware.AuthUser, id uuid.UUID) error {
	p, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return err
	}
	if p.AuthorID != actor.ID && !actor.IsSuperuser {
		return ErrForbidden
	}
	return s.repo.Delete(ctx, id)
}
