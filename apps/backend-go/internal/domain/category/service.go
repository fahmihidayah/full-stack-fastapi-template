package category

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
)

var (
	ErrInvalidName = errors.New("category name must be between 1 and 100 characters")
	ErrInvalidSlug = errors.New("category slug must contain alphanumeric characters and be at most 100 characters")
	ErrInvalidDesc = errors.New("category description must be at most 255 characters")
)

type Service struct {
	repo Repository
}

func NewService(repo Repository) *Service {
	return &Service{repo: repo}
}

func (s *Service) List(ctx context.Context, skip, limit int) (*CategoriesPublic, error) {
	rows, count, err := s.repo.List(ctx, skip, limit)
	if err != nil {
		return nil, err
	}
	return &CategoriesPublic{Data: rows, Count: count}, nil
}

func (s *Service) Get(ctx context.Context, id uuid.UUID) (*Category, error) {
	return s.repo.GetByID(ctx, id)
}

func (s *Service) Create(ctx context.Context, req CreateRequest) (*Category, error) {
	name := strings.TrimSpace(req.Name)
	if len(name) == 0 || len(name) > 100 {
		return nil, ErrInvalidName
	}

	var slug string
	if req.Slug != nil {
		slug = Slugify(*req.Slug)
	} else {
		slug = Slugify(name)
	}
	if len(slug) == 0 || len(slug) > 100 {
		return nil, ErrInvalidSlug
	}
	if req.Description != nil && len(*req.Description) > 255 {
		return nil, ErrInvalidDesc
	}

	c := &Category{
		ID:          uuid.New(),
		Name:        name,
		Slug:        slug,
		Description: req.Description,
		CreatedAt:   time.Now().UTC(),
	}
	return s.repo.Create(ctx, c)
}

func (s *Service) Update(ctx context.Context, id uuid.UUID, req UpdateRequest) (*Category, error) {
	c, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	if req.Name != nil {
		name := strings.TrimSpace(*req.Name)
		if len(name) == 0 || len(name) > 100 {
			return nil, ErrInvalidName
		}
		c.Name = name
	}
	if req.Slug != nil {
		slug := Slugify(*req.Slug)
		if len(slug) == 0 || len(slug) > 100 {
			return nil, ErrInvalidSlug
		}
		c.Slug = slug
	}
	if req.Description != nil {
		if len(*req.Description) > 255 {
			return nil, ErrInvalidDesc
		}
		c.Description = req.Description
	}
	return s.repo.Update(ctx, c)
}

func (s *Service) Delete(ctx context.Context, id uuid.UUID) error {
	return s.repo.Delete(ctx, id)
}
