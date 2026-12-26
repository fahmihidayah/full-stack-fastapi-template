package user

import (
	"time"

	"github.com/google/uuid"
	"github.com/lib/pq"
)

// User represents a row in the users table.
type User struct {
	ID                  uuid.UUID      `db:"id"`
	FullName            *string        `db:"full_name"`
	Email               string         `db:"email"`
	HashedPassword      string         `db:"hashed_password"`
	IsActive            bool           `db:"is_active"`
	IsSuperuser         bool           `db:"is_superuser"`
	EmailVerifiedAt     *time.Time     `db:"email_verified_at"`
	Scopes              pq.StringArray `db:"scopes"`
	LastAuthenticatedAt *time.Time     `db:"last_authenticated_at"`
	CreatedAt           time.Time      `db:"created_at"`
}

// UserPublic is the safe JSON representation of a user (never exposes password).
type UserPublic struct {
	ID              uuid.UUID  `json:"id"`
	Email           string     `json:"email"`
	FullName        *string    `json:"full_name"`
	IsActive        bool       `json:"is_active"`
	IsSuperuser     bool       `json:"is_superuser"`
	EmailVerified   bool       `json:"email_verified"`
	EmailVerifiedAt *time.Time `json:"email_verified_at,omitempty"`
	Scopes          []string   `json:"scopes,omitempty"`
	CreatedAt       time.Time  `json:"created_at"`
}

func ToPublic(u *User) UserPublic {
	if u == nil {
		return UserPublic{}
	}
	scopes := make([]string, len(u.Scopes))
	copy(scopes, u.Scopes)
	return UserPublic{
		ID:              u.ID,
		Email:           u.Email,
		FullName:        u.FullName,
		IsActive:        u.IsActive,
		IsSuperuser:     u.IsSuperuser,
		EmailVerified:   u.EmailVerifiedAt != nil,
		EmailVerifiedAt: u.EmailVerifiedAt,
		Scopes:          scopes,
		CreatedAt:       u.CreatedAt,
	}
}

type UsersPublic struct {
	Data  []UserPublic `json:"data"`
	Count int          `json:"count"`
}

type Token struct {
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token,omitempty"`
	TokenType    string `json:"token_type"`
}

type RefreshTokenRequest struct {
	RefreshToken string `json:"refresh_token"`
}

type LogoutRequest struct {
	RefreshToken string `json:"refresh_token,omitempty"`
}

type LoginRequest struct {
	Email    string `json:"email,omitempty"`
	Username string `json:"username,omitempty"`
	Password string `json:"password"`
}

type RegisterRequest struct {
	Email    string  `json:"email"`
	Password string  `json:"password"`
	FullName *string `json:"full_name,omitempty"`
}

type CreateRequest struct {
	Email       string   `json:"email"`
	Password    string   `json:"password"`
	FullName    *string  `json:"full_name,omitempty"`
	IsActive    *bool    `json:"is_active,omitempty"`
	IsSuperuser *bool    `json:"is_superuser,omitempty"`
	Scopes      []string `json:"scopes,omitempty"`
}

// PrivateCreateRequest matches FastAPI's PrivateUserCreate payload (dev-only).
type PrivateCreateRequest struct {
	Email      string `json:"email"`
	Password   string `json:"password"`
	FullName   string `json:"full_name"`
	IsVerified bool   `json:"is_verified,omitempty"`
}

type UpdateMeRequest struct {
	Email    *string `json:"email,omitempty"`
	FullName *string `json:"full_name,omitempty"`
}

type UpdateUserRequest struct {
	Email       *string  `json:"email,omitempty"`
	Password    *string  `json:"password,omitempty"`
	FullName    *string  `json:"full_name,omitempty"`
	IsActive    *bool    `json:"is_active,omitempty"`
	IsSuperuser *bool    `json:"is_superuser,omitempty"`
	Scopes      []string `json:"scopes,omitempty"`
}

type UpdatePasswordRequest struct {
	CurrentPassword string `json:"current_password"`
	NewPassword     string `json:"new_password"`
}

type ResetPasswordRequest struct {
	Token       string `json:"token"`
	NewPassword string `json:"new_password"`
}

type VerifyEmailRequest struct {
	Token string `json:"token"`
}

type ResendVerificationRequest struct {
	Email string `json:"email"`
}

type OAuthStartResponse struct {
	Provider string `json:"provider"`
	AuthURL  string `json:"auth_url"`
	State    string `json:"state"`
}

type OAuthProvidersResponse struct {
	Providers []string `json:"providers"`
}

type UserIdentityPublic struct {
	ID             uuid.UUID `json:"id"`
	Provider       string    `json:"provider"`
	ProviderUserID string    `json:"provider_user_id"`
	Email          *string   `json:"email,omitempty"`
	CreatedAt      time.Time `json:"created_at"`
}

type UserIdentitiesPublic struct {
	Data  []UserIdentityPublic `json:"data"`
	Count int                  `json:"count"`
}
