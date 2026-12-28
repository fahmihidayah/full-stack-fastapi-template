package server

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestBuildOpenAPISpec_FastAPIParity(t *testing.T) {
	spec := BuildOpenAPISpec("Test API", "0.1.0", true)
	require.NotNil(t, spec)
	assert.Equal(t, "3.1.0", spec.OpenAPI)

	expectedPaths := []string{
		"/api/v1/login/access-token",
		"/api/v1/login/refresh",
		"/api/v1/logout",
		"/api/v1/login/test-token",
		"/api/v1/password-recovery/{email}",
		"/api/v1/reset-password/",
		"/api/v1/password-recovery-html-content/{email}",
		"/api/v1/users/",
		"/api/v1/users/me",
		"/api/v1/users/me/password",
		"/api/v1/users/signup",
		"/api/v1/users/{user_id}",
		"/api/v1/posts/",
		"/api/v1/posts/{id}",
		"/api/v1/categories/",
		"/api/v1/categories/{id}",
		"/api/v1/media/",
		"/api/v1/media/{id}",
		"/api/v1/media/{id}/file",
		"/api/v1/media/{id}/convert-webp",
		"/api/v1/utils/health-check/",
		"/api/v1/utils/test-email/",
		"/api/v1/private/users/",
	}
	for _, p := range expectedPaths {
		assert.Contains(t, spec.Paths, p, "expected path %s in OpenAPI 3.1 spec", p)
	}

	// Login schema must use lowercase username/password and application/x-www-form-urlencoded
	// so @hey-api/openapi-ts generates form-urlencoded login compatible with both Go and FastAPI.
	loginSchema := spec.Components.Schemas.Map()["Body_login_login_access_token"]
	require.NotNil(t, loginSchema)
	assert.Contains(t, loginSchema.Properties, "username")
	assert.Contains(t, loginSchema.Properties, "password")
	assert.NotContains(t, loginSchema.Properties, "Username")
	loginContent := spec.Paths["/api/v1/login/access-token"].Post.RequestBody.Content
	assert.Contains(t, loginContent, "application/x-www-form-urlencoded")
	assert.NotContains(t, loginContent, "application/json")
	assert.Contains(t, spec.Components.Schemas.Map(), "PostStatus")

	// Default error responses must use FastAPI-parity {"detail": "..."} (application/json), not problem+json
	assert.Contains(t, spec.Components.Schemas.Map(), "DetailError")
	assert.NotContains(t, spec.Components.Schemas.Map(), "ErrorModel")
	defaultErr := spec.Paths["/api/v1/users/me"].Get.Responses["default"]
	require.NotNil(t, defaultErr)
	assert.Contains(t, defaultErr.Content, "application/json")
	assert.NotContains(t, defaultErr.Content, "application/problem+json")

	// PUT /api/v1/posts/{id} must exist for frontend-tanstack SDK compatibility
	require.NotNil(t, spec.Paths["/api/v1/posts/{id}"].Put)
	assert.Equal(t, "posts-update_post", spec.Paths["/api/v1/posts/{id}"].Put.OperationID)

	// Production spec omits private dev endpoint
	prodSpec := BuildOpenAPISpec("Test API", "0.1.0", false)
	assert.NotContains(t, prodSpec.Paths, "/api/v1/private/users/")
}
