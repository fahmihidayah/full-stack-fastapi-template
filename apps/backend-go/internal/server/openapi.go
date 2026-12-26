package server

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humachi"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"codeberg.org/gmhafiz/go8/internal/domain/category"
	"codeberg.org/gmhafiz/go8/internal/domain/media"
	"codeberg.org/gmhafiz/go8/internal/domain/post"
	"codeberg.org/gmhafiz/go8/internal/domain/user"
)

// FastAPI-matching OpenAPI schema type definitions (avoids Huma duplicate struct names
// like user.CreateRequest vs post.CreateRequest and produces identical TypeScript types).
type (
	UserCreate              user.CreateRequest
	UserRegister            user.RegisterRequest
	UserUpdateMe            user.UpdateMeRequest
	UserUpdate              user.UpdateUserRequest
	UpdatePassword          user.UpdatePasswordRequest
	NewPassword             user.ResetPasswordRequest
	RefreshTokenRequest     user.RefreshTokenRequest
	LogoutRequest           user.LogoutRequest
	VerifyEmailRequest      user.VerifyEmailRequest
	ResendVerificationReq   user.ResendVerificationRequest
	PrivateUserCreate       user.PrivateCreateRequest
	PostCreate              post.CreateRequest
	CategoryPublic          category.Category
	CategoryCreate          category.CreateRequest
	CategoryUpdate          category.UpdateRequest
	MediaUpdate             media.UpdateRequest
	MediaConvertWebpRequest media.ConvertWebPRequest
)

// Message matches FastAPI's core.schemas.Message response.
type Message struct {
	Message string `json:"message"`
}

// BuildOpenAPISpec constructs a FastAPI-parity OpenAPI 3.1 specification using Huma v2
// directly from the backend-go domain models.
func BuildOpenAPISpec(title, version string, includePrivate bool) *huma.OpenAPI {
	if title == "" {
		title = "Backend Go API"
	}
	if version == "" {
		version = "0.1.0"
	}

	cfg := huma.DefaultConfig(title, version)
	cfg.OpenAPIPath = "/api/v1/openapi"
	cfg.DocsPath = "/docs"
	cfg.Components.SecuritySchemes = map[string]*huma.SecurityScheme{
		"OAuth2PasswordBearer": {
			Type: "oauth2",
			Flows: &huma.OAuthFlows{
				Password: &huma.OAuthFlow{
					TokenURL: "/api/v1/login/access-token",
					Scopes:   map[string]string{},
				},
			},
		},
	}

	api := humachi.New(chi.NewRouter(), cfg)
	sec := []map[string][]string{{"OAuth2PasswordBearer": {}}}

	// --- Login / Auth ---
	type BodyLoginAccessToken struct {
		Username string `json:"username" form:"username" required:"true"`
		Password string `json:"password" form:"password" required:"true"`
	}
	type loginInput struct {
		Body BodyLoginAccessToken `contentType:"application/x-www-form-urlencoded"`
	}
	huma.Register(api, huma.Operation{
		OperationID: "login-login_access_token",
		Method:      http.MethodPost,
		Path:        "/api/v1/login/access-token",
		Summary:     "Login Access Token",
		Tags:        []string{"login"},
	}, func(_ context.Context, _ *loginInput) (*struct{ Body user.Token }, error) { return nil, nil })

	huma.Register(api, huma.Operation{
		OperationID: "login-refresh_token",
		Method:      http.MethodPost,
		Path:        "/api/v1/login/refresh",
		Summary:     "Refresh Access Token",
		Tags:        []string{"login"},
	}, func(_ context.Context, _ *struct{ Body RefreshTokenRequest }) (*struct{ Body user.Token }, error) {
		return nil, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "login-logout",
		Method:      http.MethodPost,
		Path:        "/api/v1/logout",
		Summary:     "Logout",
		Tags:        []string{"login"},
		Security:    sec,
	}, func(_ context.Context, _ *struct{ Body LogoutRequest }) (*struct{ Body Message }, error) {
		return nil, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "login-test_token",
		Method:      http.MethodPost,
		Path:        "/api/v1/login/test-token",
		Summary:     "Test Token",
		Tags:        []string{"login"},
		Security:    sec,
	}, func(_ context.Context, _ *struct{}) (*struct{ Body user.UserPublic }, error) { return nil, nil })

	type emailPathInput struct {
		Email string `path:"email" format:"email"`
	}
	huma.Register(api, huma.Operation{
		OperationID: "login-recover_password",
		Method:      http.MethodPost,
		Path:        "/api/v1/password-recovery/{email}",
		Summary:     "Recover Password",
		Tags:        []string{"login"},
	}, func(_ context.Context, _ *emailPathInput) (*struct{ Body Message }, error) { return nil, nil })

	huma.Register(api, huma.Operation{
		OperationID: "login-reset_password",
		Method:      http.MethodPost,
		Path:        "/api/v1/reset-password/",
		Summary:     "Reset Password",
		Tags:        []string{"login"},
	}, func(_ context.Context, _ *struct{ Body NewPassword }) (*struct{ Body Message }, error) {
		return nil, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "login-recover_password_html_content",
		Method:      http.MethodPost,
		Path:        "/api/v1/password-recovery-html-content/{email}",
		Summary:     "Recover Password Html Content",
		Tags:        []string{"login"},
		Security:    sec,
	}, func(_ context.Context, _ *emailPathInput) (*struct {
		ContentType string `header:"Content-Type"`
		Body        string
	}, error) {
		return nil, nil
	})

	// --- Users ---
	type paginationInput struct {
		Skip  int `query:"skip" default:"0" minimum:"0"`
		Limit int `query:"limit" default:"100" minimum:"1" maximum:"100"`
	}
	type userIDInput struct {
		UserID uuid.UUID `path:"user_id"`
	}

	huma.Register(api, huma.Operation{
		OperationID: "users-read_users",
		Method:      http.MethodGet,
		Path:        "/api/v1/users/",
		Summary:     "Read Users",
		Tags:        []string{"users"},
		Security:    sec,
	}, func(_ context.Context, _ *paginationInput) (*struct{ Body user.UsersPublic }, error) { return nil, nil })

	huma.Register(api, huma.Operation{
		OperationID: "users-create_user",
		Method:      http.MethodPost,
		Path:        "/api/v1/users/",
		Summary:     "Create User",
		Tags:        []string{"users"},
		Security:    sec,
	}, func(_ context.Context, _ *struct{ Body UserCreate }) (*struct{ Body user.UserPublic }, error) {
		return nil, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "users-read_user_me",
		Method:      http.MethodGet,
		Path:        "/api/v1/users/me",
		Summary:     "Read User Me",
		Tags:        []string{"users"},
		Security:    sec,
	}, func(_ context.Context, _ *struct{}) (*struct{ Body user.UserPublic }, error) { return nil, nil })

	huma.Register(api, huma.Operation{
		OperationID: "users-update_user_me",
		Method:      http.MethodPatch,
		Path:        "/api/v1/users/me",
		Summary:     "Update User Me",
		Tags:        []string{"users"},
		Security:    sec,
	}, func(_ context.Context, _ *struct{ Body UserUpdateMe }) (*struct{ Body user.UserPublic }, error) {
		return nil, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "users-update_password_me",
		Method:      http.MethodPatch,
		Path:        "/api/v1/users/me/password",
		Summary:     "Update Password Me",
		Tags:        []string{"users"},
		Security:    sec,
	}, func(_ context.Context, _ *struct{ Body UpdatePassword }) (*struct{ Body Message }, error) {
		return nil, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "users-delete_user_me",
		Method:      http.MethodDelete,
		Path:        "/api/v1/users/me",
		Summary:     "Delete User Me",
		Tags:        []string{"users"},
		Security:    sec,
	}, func(_ context.Context, _ *struct{}) (*struct{ Body Message }, error) { return nil, nil })

	huma.Register(api, huma.Operation{
		OperationID: "users-register_user",
		Method:      http.MethodPost,
		Path:        "/api/v1/users/signup",
		Summary:     "Register User",
		Tags:        []string{"users"},
	}, func(_ context.Context, _ *struct{ Body UserRegister }) (*struct{ Body user.UserPublic }, error) {
		return nil, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "users-verify_email",
		Method:      http.MethodPost,
		Path:        "/api/v1/users/verify-email",
		Summary:     "Verify Email",
		Tags:        []string{"login"},
	}, func(_ context.Context, _ *struct{ Body VerifyEmailRequest }) (*struct{ Body user.Token }, error) {
		return nil, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "users-resend_verification",
		Method:      http.MethodPost,
		Path:        "/api/v1/users/resend-verification",
		Summary:     "Resend Verification Email",
		Tags:        []string{"login"},
	}, func(_ context.Context, _ *struct{ Body ResendVerificationReq }) (*struct{ Body Message }, error) {
		return nil, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "auth-list_oauth_providers",
		Method:      http.MethodGet,
		Path:        "/api/v1/auth/providers",
		Summary:     "List Configured OAuth Providers",
		Tags:        []string{"login"},
	}, func(_ context.Context, _ *struct{}) (*struct{ Body user.OAuthProvidersResponse }, error) {
		return nil, nil
	})

	type oauthProviderInput struct {
		Provider    string `path:"provider"`
		Mode        string `query:"mode" enum:"redirect,json"`
		RedirectURI string `query:"redirect_uri"`
	}
	huma.Register(api, huma.Operation{
		OperationID: "auth-oauth_login",
		Method:      http.MethodGet,
		Path:        "/api/v1/auth/{provider}/login",
		Summary:     "Start OAuth2 PKCE Login",
		Tags:        []string{"login"},
	}, func(_ context.Context, _ *oauthProviderInput) (*struct{ Body user.OAuthStartResponse }, error) {
		return nil, nil
	})

	type oauthCallbackInput struct {
		Provider string `path:"provider"`
		Code     string `query:"code" required:"true"`
		State    string `query:"state" required:"true"`
	}
	huma.Register(api, huma.Operation{
		OperationID: "auth-oauth_callback",
		Method:      http.MethodGet,
		Path:        "/api/v1/auth/{provider}/callback",
		Summary:     "Complete OAuth2 PKCE Callback",
		Tags:        []string{"login"},
	}, func(_ context.Context, _ *oauthCallbackInput) (*struct{ Body user.Token }, error) {
		return nil, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "users-list_my_identities",
		Method:      http.MethodGet,
		Path:        "/api/v1/users/me/identities",
		Summary:     "List Linked OAuth Identities",
		Tags:        []string{"users"},
		Security:    sec,
	}, func(_ context.Context, _ *struct{}) (*struct{ Body user.UserIdentitiesPublic }, error) {
		return nil, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "users-unlink_my_identity",
		Method:      http.MethodDelete,
		Path:        "/api/v1/users/me/identities/{provider}",
		Summary:     "Unlink OAuth Identity",
		Tags:        []string{"users"},
		Security:    sec,
	}, func(_ context.Context, _ *struct {
		Provider string `path:"provider"`
	}) (*struct{ Body Message }, error) {
		return nil, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "users-read_user_by_id",
		Method:      http.MethodGet,
		Path:        "/api/v1/users/{user_id}",
		Summary:     "Read User By Id",
		Tags:        []string{"users"},
		Security:    sec,
	}, func(_ context.Context, _ *userIDInput) (*struct{ Body user.UserPublic }, error) { return nil, nil })

	huma.Register(api, huma.Operation{
		OperationID: "users-update_user",
		Method:      http.MethodPatch,
		Path:        "/api/v1/users/{user_id}",
		Summary:     "Update User",
		Tags:        []string{"users"},
		Security:    sec,
	}, func(_ context.Context, _ *struct {
		UserID uuid.UUID `path:"user_id"`
		Body   UserUpdate
	}) (*struct{ Body user.UserPublic }, error) {
		return nil, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "users-delete_user",
		Method:      http.MethodDelete,
		Path:        "/api/v1/users/{user_id}",
		Summary:     "Delete User",
		Tags:        []string{"users"},
		Security:    sec,
	}, func(_ context.Context, _ *userIDInput) (*struct{ Body Message }, error) { return nil, nil })

	// --- Posts ---
	type idPathInput struct {
		ID uuid.UUID `path:"id"`
	}
	type listPostsInput struct {
		CategoryID string `query:"category_id"`
		Status     string `query:"status" enum:"draft,published"`
		AuthorID   string `query:"author_id"`
		Q          string `query:"q" maxLength:"255"`
		Skip       int    `query:"skip" default:"0" minimum:"0"`
		Limit      int    `query:"limit" default:"100" minimum:"1" maximum:"100"`
	}
	type PostUpdate struct {
		Title      *string    `json:"title,omitempty"`
		Content    *string    `json:"content,omitempty"`
		Status     *string    `json:"status,omitempty" enum:"draft,published"`
		CategoryID *uuid.UUID `json:"category_id,omitempty"`
	}

	huma.Register(api, huma.Operation{
		OperationID: "posts-read_posts",
		Method:      http.MethodGet,
		Path:        "/api/v1/posts/",
		Summary:     "Read Posts",
		Tags:        []string{"posts"},
		Security:    sec,
	}, func(_ context.Context, _ *listPostsInput) (*struct{ Body post.PostsPublic }, error) { return nil, nil })

	huma.Register(api, huma.Operation{
		OperationID: "posts-read_post",
		Method:      http.MethodGet,
		Path:        "/api/v1/posts/{id}",
		Summary:     "Read Post",
		Tags:        []string{"posts"},
		Security:    sec,
	}, func(_ context.Context, _ *idPathInput) (*struct{ Body post.PostPublic }, error) { return nil, nil })

	huma.Register(api, huma.Operation{
		OperationID: "posts-create_post",
		Method:      http.MethodPost,
		Path:        "/api/v1/posts/",
		Summary:     "Create Post",
		Tags:        []string{"posts"},
		Security:    sec,
	}, func(_ context.Context, _ *struct{ Body PostCreate }) (*struct{ Body post.PostPublic }, error) {
		return nil, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "posts-update_post",
		Method:      http.MethodPut,
		Path:        "/api/v1/posts/{id}",
		Summary:     "Update Post",
		Tags:        []string{"posts"},
		Security:    sec,
	}, func(_ context.Context, _ *struct {
		ID   uuid.UUID `path:"id"`
		Body PostUpdate
	}) (*struct{ Body post.PostPublic }, error) {
		return nil, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "posts-delete_post",
		Method:      http.MethodDelete,
		Path:        "/api/v1/posts/{id}",
		Summary:     "Delete Post",
		Tags:        []string{"posts"},
		Security:    sec,
	}, func(_ context.Context, _ *idPathInput) (*struct{ Body Message }, error) { return nil, nil })

	// --- Categories ---
	huma.Register(api, huma.Operation{
		OperationID: "categories-read_categories",
		Method:      http.MethodGet,
		Path:        "/api/v1/categories/",
		Summary:     "Read Categories",
		Tags:        []string{"categories"},
		Security:    sec,
	}, func(_ context.Context, _ *paginationInput) (*struct{ Body category.CategoriesPublic }, error) {
		return nil, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "categories-read_category",
		Method:      http.MethodGet,
		Path:        "/api/v1/categories/{id}",
		Summary:     "Read Category",
		Tags:        []string{"categories"},
		Security:    sec,
	}, func(_ context.Context, _ *idPathInput) (*struct{ Body CategoryPublic }, error) { return nil, nil })

	huma.Register(api, huma.Operation{
		OperationID: "categories-create_category",
		Method:      http.MethodPost,
		Path:        "/api/v1/categories/",
		Summary:     "Create Category",
		Tags:        []string{"categories"},
		Security:    sec,
	}, func(_ context.Context, _ *struct{ Body CategoryCreate }) (*struct{ Body CategoryPublic }, error) {
		return nil, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "categories-update_category",
		Method:      http.MethodPut,
		Path:        "/api/v1/categories/{id}",
		Summary:     "Update Category",
		Tags:        []string{"categories"},
		Security:    sec,
	}, func(_ context.Context, _ *struct {
		ID   uuid.UUID `path:"id"`
		Body CategoryUpdate
	}) (*struct{ Body CategoryPublic }, error) {
		return nil, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "categories-delete_category",
		Method:      http.MethodDelete,
		Path:        "/api/v1/categories/{id}",
		Summary:     "Delete Category",
		Tags:        []string{"categories"},
		Security:    sec,
	}, func(_ context.Context, _ *idPathInput) (*struct{ Body Message }, error) { return nil, nil })

	// --- Media ---
	type listMediaInput struct {
		ContentTypePrefix string `query:"content_type_prefix"`
		Skip              int    `query:"skip" default:"0" minimum:"0"`
		Limit             int    `query:"limit" default:"100" minimum:"1" maximum:"100"`
	}
	type uploadMediaInput struct {
		RawBody huma.MultipartFormFiles[struct {
			File          huma.FormFile `form:"file" required:"true"`
			AltText       string        `form:"alt_text" required:"false"`
			ConvertToWebP bool          `form:"convert_to_webp" required:"false"`
		}]
	}

	huma.Register(api, huma.Operation{
		OperationID: "media-upload_media",
		Method:      http.MethodPost,
		Path:        "/api/v1/media/",
		Summary:     "Upload Media",
		Tags:        []string{"media"},
		Security:    sec,
	}, func(_ context.Context, _ *uploadMediaInput) (*struct{ Body media.MediaPublic }, error) { return nil, nil })

	huma.Register(api, huma.Operation{
		OperationID: "media-read_media_list",
		Method:      http.MethodGet,
		Path:        "/api/v1/media/",
		Summary:     "Read Media List",
		Tags:        []string{"media"},
		Security:    sec,
	}, func(_ context.Context, _ *listMediaInput) (*struct{ Body media.MediaListPublic }, error) { return nil, nil })

	huma.Register(api, huma.Operation{
		OperationID: "media-read_media",
		Method:      http.MethodGet,
		Path:        "/api/v1/media/{id}",
		Summary:     "Read Media",
		Tags:        []string{"media"},
		Security:    sec,
	}, func(_ context.Context, _ *idPathInput) (*struct{ Body media.MediaPublic }, error) { return nil, nil })

	huma.Register(api, huma.Operation{
		OperationID: "media-download_media_file",
		Method:      http.MethodGet,
		Path:        "/api/v1/media/{id}/file",
		Summary:     "Download Media File",
		Tags:        []string{"media"},
	}, func(_ context.Context, _ *idPathInput) (*struct {
		ContentType string `header:"Content-Type"`
		Body        []byte
	}, error) {
		return nil, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "media-update_media",
		Method:      http.MethodPatch,
		Path:        "/api/v1/media/{id}",
		Summary:     "Update Media",
		Tags:        []string{"media"},
		Security:    sec,
	}, func(_ context.Context, _ *struct {
		ID   uuid.UUID `path:"id"`
		Body MediaUpdate
	}) (*struct{ Body media.MediaPublic }, error) {
		return nil, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "media-convert_media_to_webp",
		Method:      http.MethodPost,
		Path:        "/api/v1/media/{id}/convert-webp",
		Summary:     "Convert Media To Webp",
		Description: "Convert an existing raster image to pure-Go lossless WebP.",
		Tags:        []string{"media"},
		Security:    sec,
	}, func(_ context.Context, _ *struct {
		ID   uuid.UUID `path:"id"`
		Body MediaConvertWebpRequest
	}) (*struct{ Body media.MediaPublic }, error) {
		return nil, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "media-delete_media",
		Method:      http.MethodDelete,
		Path:        "/api/v1/media/{id}",
		Summary:     "Delete Media",
		Tags:        []string{"media"},
		Security:    sec,
	}, func(_ context.Context, _ *idPathInput) (*struct{ Body Message }, error) { return nil, nil })

	// --- Utils ---
	huma.Register(api, huma.Operation{
		OperationID: "utils-health_check",
		Method:      http.MethodGet,
		Path:        "/api/v1/utils/health-check/",
		Summary:     "Health Check",
		Tags:        []string{"utils"},
	}, func(_ context.Context, _ *struct{}) (*struct{ Body bool }, error) { return nil, nil })

	huma.Register(api, huma.Operation{
		OperationID: "utils-test_email",
		Method:      http.MethodPost,
		Path:        "/api/v1/utils/test-email/",
		Summary:     "Test Email",
		Tags:        []string{"utils"},
		Security:    sec,
	}, func(_ context.Context, _ *struct {
		EmailTo string `query:"email_to" required:"true" format:"email"`
	}) (*struct{ Body Message }, error) {
		return nil, nil
	})

	// --- Private (development only) ---
	if includePrivate {
		huma.Register(api, huma.Operation{
			OperationID: "private-create_private_user",
			Method:      http.MethodPost,
			Path:        "/api/v1/private/users/",
			Summary:     "Create Private User",
			Tags:        []string{"private"},
		}, func(_ context.Context, _ *struct{ Body PrivateUserCreate }) (*struct{ Body user.UserPublic }, error) {
			return nil, nil
		})
	}

	spec := api.OpenAPI()

	// Align OpenAPI error responses with FastAPI's {"detail": "..."} JSON shape
	// instead of Huma's default RFC 9457 application/problem+json ErrorModel.
	detailErrSchema := &huma.Schema{
		Type: "object",
		Properties: map[string]*huma.Schema{
			"detail": {Type: "string", Description: "Human-readable error detail"},
		},
		Required: []string{"detail"},
	}
	spec.Components.Schemas.Map()["DetailError"] = detailErrSchema
	delete(spec.Components.Schemas.Map(), "ErrorModel")
	delete(spec.Components.Schemas.Map(), "ErrorDetail")

	for _, pathItem := range spec.Paths {
		for _, op := range []*huma.Operation{
			pathItem.Get, pathItem.Post, pathItem.Put, pathItem.Patch, pathItem.Delete,
		} {
			if op == nil || op.Responses == nil {
				continue
			}
			if def, ok := op.Responses["default"]; ok && def != nil {
				def.Content = map[string]*huma.MediaType{
					"application/json": {
						Schema: &huma.Schema{Ref: "#/components/schemas/DetailError"},
					},
				}
			}
		}
	}

	// Expose application/json as a secondary content type on /api/v1/login/access-token
	// while keeping application/x-www-form-urlencoded as the primary OAuth2 / FastAPI default.
	// Also alias BodyLoginAccessToken -> Body_login_login_access_token to match FastAPI's exact SDK type name.
	schemas := spec.Components.Schemas.Map()
	if formSchema, ok := schemas["BodyLoginAccessToken"]; ok {
		schemas["Body_login_login_access_token"] = formSchema
		delete(schemas, "BodyLoginAccessToken")
	}
	if loginPath, ok := spec.Paths["/api/v1/login/access-token"]; ok && loginPath.Post != nil && loginPath.Post.RequestBody != nil {
		if mt, ok := loginPath.Post.RequestBody.Content["application/x-www-form-urlencoded"]; ok {
			mt.Schema = &huma.Schema{Ref: "#/components/schemas/Body_login_login_access_token"}
		}
		loginJSONSchema := &huma.Schema{
			Type: "object",
			Properties: map[string]*huma.Schema{
				"email":    {Type: "string", Format: "email"},
				"username": {Type: "string"},
				"password": {Type: "string"},
			},
			Required: []string{"password"},
		}
		schemas["LoginRequest"] = loginJSONSchema
		loginPath.Post.RequestBody.Content["application/json"] = &huma.MediaType{
			Schema: &huma.Schema{Ref: "#/components/schemas/LoginRequest"},
		}
	}

	// Register PostStatus enum schema and reference it on post schemas/queries (matching FastAPI's PostStatus).
	schemas["PostStatus"] = &huma.Schema{
		Type: "string",
		Enum: []any{"draft", "published"},
	}
	postStatusRef := func(nullable bool) *huma.Schema {
		if nullable {
			return &huma.Schema{
				AnyOf: []*huma.Schema{
					{Ref: "#/components/schemas/PostStatus"},
					{Type: "null"},
				},
			}
		}
		return &huma.Schema{Ref: "#/components/schemas/PostStatus"}
	}
	for _, name := range []string{"PostSummary", "PostPublic"} {
		if s, ok := schemas[name]; ok && s.Properties != nil {
			s.Properties["status"] = postStatusRef(false)
		}
	}
	for _, name := range []string{"PostCreate", "PostUpdate"} {
		if s, ok := schemas[name]; ok && s.Properties != nil {
			s.Properties["status"] = postStatusRef(true)
		}
	}
	if postsPath, ok := spec.Paths["/api/v1/posts/"]; ok && postsPath.Get != nil {
		for _, p := range postsPath.Get.Parameters {
			if p.Name == "status" {
				p.Schema = postStatusRef(true)
			}
		}
	}

	// Ensure list response `data` arrays are non-nullable (Go services always return [] not null).
	for _, listSchema := range []string{"UsersPublic", "PostsPublic", "CategoriesPublic", "MediaListPublic"} {
		if s, ok := schemas[listSchema]; ok && s.Properties != nil {
			if dataProp, ok := s.Properties["data"]; ok {
				dataProp.Nullable = false
				dataProp.Type = "array"
			}
		}
	}

	// Allow explicit null on optional request fields (matching FastAPI/Pydantic `T | None = None`).
	nullableReqFields := map[string][]string{
		"PostCreate":   {"category_id"},
		"PostUpdate":   {"title", "content", "category_id"},
		"UserRegister": {"full_name"},
		"UserCreate":   {"full_name"},
		"UserUpdate":   {"email", "password", "full_name", "is_active", "is_superuser"},
		"UserUpdateMe": {"email", "full_name"},
	}
	for schemaName, fields := range nullableReqFields {
		s, ok := schemas[schemaName]
		if !ok || s.Properties == nil {
			continue
		}
		for _, field := range fields {
			if prop, ok := s.Properties[field]; ok {
				prop.Nullable = true
			}
		}
	}

	// Ensure optional multipart fields on media upload are not marked required.
	if mediaPath, ok := spec.Paths["/api/v1/media/"]; ok && mediaPath.Post != nil && mediaPath.Post.RequestBody != nil {
		if mt, ok := mediaPath.Post.RequestBody.Content["multipart/form-data"]; ok && mt.Schema != nil {
			mt.Schema.Required = []string{"file"}
			if alt, ok := mt.Schema.Properties["alt_text"]; ok {
				alt.Nullable = true
			}
		}
	}

	return spec
}

func (s *Server) initOpenAPI() {
	isDev := strings.EqualFold(s.cfg.API.Env, "development")
	if !isDev && !s.cfg.API.RunSwagger {
		return
	}
	spec := BuildOpenAPISpec(s.cfg.API.Name, s.Version, isDev)
	specBytes, err := json.MarshalIndent(spec, "", "  ")
	if err != nil {
		return
	}

	s.router.Get("/api/v1/openapi.json", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(specBytes)
	})
	s.router.Get("/docs", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`<!doctype html>
<html>
  <head>
    <title>` + s.cfg.API.Name + ` — API Docs</title>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
  </head>
  <body>
    <script id="api-reference" data-url="/api/v1/openapi.json"></script>
    <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference"></script>
  </body>
</html>`))
	})
}
