package user

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
)

var (
	ErrIdentityNotFound  = errors.New("external identity not found")
	ErrIdentityConflict  = errors.New("external identity already linked to another account")
	ErrCannotUnlinkLast  = errors.New("cannot unlink the only authentication method; set a password first")
)

// UserIdentity links an external OAuth2/OIDC provider subject to a local User.
type UserIdentity struct {
	ID             uuid.UUID `db:"id"`
	UserID         uuid.UUID `db:"user_id"`
	Provider       string    `db:"provider"`
	ProviderUserID string    `db:"provider_user_id"`
	Email          *string   `db:"email"`
	CreatedAt      time.Time `db:"created_at"`
	UpdatedAt      time.Time `db:"updated_at"`
}

func ToIdentityPublic(id *UserIdentity) UserIdentityPublic {
	if id == nil {
		return UserIdentityPublic{}
	}
	return UserIdentityPublic{
		ID:             id.ID,
		Provider:       id.Provider,
		ProviderUserID: id.ProviderUserID,
		Email:          id.Email,
		CreatedAt:      id.CreatedAt,
	}
}

// IdentityRepository persists external OAuth2/OIDC account links.
type IdentityRepository interface {
	GetByProviderSubject(ctx context.Context, provider, providerUserID string) (*UserIdentity, error)
	ListByUserID(ctx context.Context, userID uuid.UUID) ([]*UserIdentity, error)
	Create(ctx context.Context, identity *UserIdentity) (*UserIdentity, error)
	DeleteByUserAndProvider(ctx context.Context, userID uuid.UUID, provider string) error
}

type postgresIdentityRepo struct {
	db *sqlx.DB
}

func NewIdentityRepository(db *sqlx.DB) IdentityRepository {
	return &postgresIdentityRepo{db: db}
}

func (r *postgresIdentityRepo) GetByProviderSubject(ctx context.Context, provider, providerUserID string) (*UserIdentity, error) {
	var id UserIdentity
	err := r.db.GetContext(ctx, &id, `
		SELECT id, user_id, provider, provider_user_id, email, created_at, updated_at
		FROM user_identities
		WHERE LOWER(provider) = LOWER($1) AND provider_user_id = $2`,
		strings.TrimSpace(provider), strings.TrimSpace(providerUserID),
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrIdentityNotFound
		}
		return nil, err
	}
	return &id, nil
}

func (r *postgresIdentityRepo) ListByUserID(ctx context.Context, userID uuid.UUID) ([]*UserIdentity, error) {
	var out []*UserIdentity
	err := r.db.SelectContext(ctx, &out, `
		SELECT id, user_id, provider, provider_user_id, email, created_at, updated_at
		FROM user_identities
		WHERE user_id = $1
		ORDER BY created_at ASC`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	if out == nil {
		out = []*UserIdentity{}
	}
	return out, nil
}

func (r *postgresIdentityRepo) Create(ctx context.Context, identity *UserIdentity) (*UserIdentity, error) {
	id := identity.ID
	if id == uuid.Nil {
		id = uuid.New()
	}
	now := time.Now().UTC()
	var created UserIdentity
	err := r.db.GetContext(ctx, &created, `
		INSERT INTO user_identities (id, user_id, provider, provider_user_id, email, created_at, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING id, user_id, provider, provider_user_id, email, created_at, updated_at`,
		id,
		identity.UserID,
		strings.ToLower(strings.TrimSpace(identity.Provider)),
		strings.TrimSpace(identity.ProviderUserID),
		identity.Email,
		now,
		now,
	)
	if err != nil {
		if isUniqueViolation(err) {
			return nil, ErrIdentityConflict
		}
		return nil, err
	}
	return &created, nil
}

func (r *postgresIdentityRepo) DeleteByUserAndProvider(ctx context.Context, userID uuid.UUID, provider string) error {
	res, err := r.db.ExecContext(ctx, `
		DELETE FROM user_identities
		WHERE user_id = $1 AND LOWER(provider) = LOWER($2)`,
		userID, strings.TrimSpace(provider),
	)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrIdentityNotFound
	}
	return nil
}
