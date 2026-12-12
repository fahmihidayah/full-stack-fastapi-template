package user_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"golang.org/x/crypto/bcrypt"

	"codeberg.org/gmhafiz/go8/config"
	"codeberg.org/gmhafiz/go8/internal/domain/email"
	"codeberg.org/gmhafiz/go8/internal/domain/user"
	"codeberg.org/gmhafiz/go8/internal/middleware"
	"codeberg.org/gmhafiz/go8/internal/utility/security"
)

type memUserRepo struct {
	nextID uint64
	users  map[uint64]*user.User
}

func newMemUserRepo() *memUserRepo {
	return &memUserRepo{nextID: 1, users: map[uint64]*user.User{}}
}

func (m *memUserRepo) GetByID(_ context.Context, id uint64) (*user.User, error) {
	u, ok := m.users[id]
	if !ok {
		return nil, user.ErrNotFound
	}
	cp := *u
	return &cp, nil
}

func (m *memUserRepo) GetByEmail(_ context.Context, emailAddr string) (*user.User, error) {
	for _, u := range m.users {
		if strings.EqualFold(u.Email, strings.TrimSpace(emailAddr)) {
			cp := *u
			return &cp, nil
		}
	}
	return nil, user.ErrNotFound
}

func (m *memUserRepo) GetAuthUserByID(ctx context.Context, id uint64) (*middleware.AuthUser, error) {
	u, err := m.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	fn := ""
	if u.FullName != nil {
		fn = *u.FullName
	}
	return &middleware.AuthUser{ID: u.ID, Email: u.Email, FullName: fn, IsActive: u.IsActive, IsSuperuser: u.IsSuperuser}, nil
}

func (m *memUserRepo) List(_ context.Context, skip, limit int) ([]*user.User, int, error) {
	all := make([]*user.User, 0, len(m.users))
	for _, u := range m.users {
		cp := *u
		all = append(all, &cp)
	}
	total := len(all)
	if skip >= total {
		return []*user.User{}, total, nil
	}
	end := skip + limit
	if end > total {
		end = total
	}
	return all[skip:end], total, nil
}

func (m *memUserRepo) Create(_ context.Context, u *user.User) (*user.User, error) {
	for _, existing := range m.users {
		if strings.EqualFold(existing.Email, u.Email) {
			return nil, user.ErrEmailConflict
		}
	}
	cp := *u
	cp.ID = m.nextID
	m.nextID++
	cp.CreatedAt = time.Now().UTC()
	m.users[cp.ID] = &cp
	out := cp
	return &out, nil
}

func (m *memUserRepo) Update(_ context.Context, u *user.User) (*user.User, error) {
	if _, ok := m.users[u.ID]; !ok {
		return nil, user.ErrNotFound
	}
	for id, existing := range m.users {
		if id != u.ID && strings.EqualFold(existing.Email, u.Email) {
			return nil, user.ErrEmailConflict
		}
	}
	cp := *u
	m.users[u.ID] = &cp
	out := cp
	return &out, nil
}

func (m *memUserRepo) UpdatePasswordHash(_ context.Context, id uint64, hash string) error {
	u, ok := m.users[id]
	if !ok {
		return user.ErrNotFound
	}
	u.HashedPassword = hash
	return nil
}

func (m *memUserRepo) Delete(_ context.Context, id uint64) error {
	if _, ok := m.users[id]; !ok {
		return user.ErrNotFound
	}
	delete(m.users, id)
	return nil
}

func TestUserAuthAndCRUDFlows(t *testing.T) {
	repo := newMemUserRepo()
	authCfg := config.Auth{
		SecretKey:                "unit-test-secret-key",
		AccessTokenExpire:        time.Hour,
		PasswordResetTokenExpire: time.Hour,
	}
	mailer := email.NewService(config.Email{}, "go8", "http://localhost:3000")
	svc := user.NewService(repo, authCfg, mailer)

	r := chi.NewRouter()
	authMW := middleware.AuthenticateJWT(authCfg.SecretKey, repo)
	user.RegisterHTTPEndPoints(r, svc, authMW, middleware.RequireSuperuser, nil)

	// 1. Signup
	signupBody := `{"email":"alice@example.com","password":"password123","full_name":"Alice"}`
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/users/signup", strings.NewReader(signupBody)))
	require.Equal(t, http.StatusCreated, rec.Code)

	// Duplicate signup -> 409
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/users/signup", strings.NewReader(signupBody)))
	assert.Equal(t, http.StatusConflict, rec.Code)

	// 2. Wrong password -> 400 (verifying auth bypass is fixed!)
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/login/access-token", strings.NewReader(`{"email":"alice@example.com","password":"wrongpassword"}`)))
	assert.Equal(t, http.StatusBadRequest, rec.Code)

	// 3. Valid OAuth2 form login -> 200 + bearer token
	form := url.Values{}
	form.Set("username", "alice@example.com")
	form.Set("password", "password123")
	req := httptest.NewRequest(http.MethodPost, "/api/v1/login/access-token", strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	require.Equal(t, http.StatusOK, rec.Code)

	var tok user.Token
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &tok))
	assert.Equal(t, "bearer", tok.TokenType)
	assert.NotEmpty(t, tok.AccessToken)

	// 4. GET /users/me & PATCH /users/me/password
	req = httptest.NewRequest(http.MethodGet, "/api/v1/users/me", nil)
	req.Header.Set("Authorization", "Bearer "+tok.AccessToken)
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusOK, rec.Code)
	assert.Contains(t, rec.Body.String(), "alice@example.com")

	pwReq := httptest.NewRequest(http.MethodPatch, "/api/v1/users/me/password", strings.NewReader(`{"current_password":"password123","new_password":"newpassword456"}`))
	pwReq.Header.Set("Authorization", "Bearer "+tok.AccessToken)
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, pwReq)
	assert.Equal(t, http.StatusOK, rec.Code)

	// 5. Password recovery returns generic 200 for unknown email
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/password-recovery/nobody@example.com", nil))
	assert.Equal(t, http.StatusOK, rec.Code)

	// 6. Reset password rejects access token (type confusion) and accepts password_reset token
	badReset, _ := json.Marshal(user.ResetPasswordRequest{Token: tok.AccessToken, NewPassword: "anotherpassword789"})
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/reset-password/", bytes.NewReader(badReset)))
	assert.Equal(t, http.StatusBadRequest, rec.Code)

	resetTok, err := security.CreateToken("alice@example.com", security.TokenTypePasswordReset, authCfg.SecretKey, time.Hour)
	require.NoError(t, err)
	goodReset, _ := json.Marshal(user.ResetPasswordRequest{Token: resetTok, NewPassword: "resetpassword789"})
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/reset-password/", bytes.NewReader(goodReset)))
	assert.Equal(t, http.StatusOK, rec.Code)

	// 7. Legacy bcrypt hash transparently upgrades to Argon2id on login
	legacyHash, _ := bcrypt.GenerateFromPassword([]byte("legacyPass99"), bcrypt.MinCost)
	legacyUser, err := repo.Create(context.Background(), &user.User{
		Email:          "legacy@example.com",
		HashedPassword: string(legacyHash),
		IsActive:       true,
	})
	require.NoError(t, err)
	_, err = svc.Login(context.Background(), "legacy@example.com", "legacyPass99")
	require.NoError(t, err)
	upgraded, _ := repo.GetByID(context.Background(), legacyUser.ID)
	assert.Contains(t, upgraded.HashedPassword, "$argon2id$")

	// 8. Superuser cannot self-delete
	admin, _ := repo.Create(context.Background(), &user.User{
		Email:       "admin@example.com",
		IsActive:    true,
		IsSuperuser: true,
	})
	err = svc.DeleteMe(context.Background(), &middleware.AuthUser{ID: admin.ID, IsSuperuser: true})
	assert.ErrorIs(t, err, user.ErrSuperuserSelfDelete)
}
