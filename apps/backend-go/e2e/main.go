package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"strings"
)

func main() {
	baseURL := os.Getenv("API_BASE_URL")
	if baseURL == "" {
		baseURL = "http://localhost:3080"
	}
	adminEmail := os.Getenv("ADMIN_EMAIL")
	if adminEmail == "" {
		adminEmail = "admin@example.com"
	}
	adminPassword := os.Getenv("ADMIN_PASSWORD")
	if adminPassword == "" {
		adminPassword = "changethis"
	}

	client := &http.Client{}

	// 1. Health check
	resp, err := client.Get(baseURL + "/api/v1/utils/health-check/")
	mustStatus(resp, err, http.StatusOK, "health-check")

	// 2. OpenAPI 3.1 spec
	resp, err = client.Get(baseURL + "/api/v1/openapi.json")
	mustStatus(resp, err, http.StatusOK, "openapi.json")

	// 3. Login with OAuth2 form
	form := url.Values{}
	form.Set("username", adminEmail)
	form.Set("password", adminPassword)
	req, _ := http.NewRequest(http.MethodPost, baseURL+"/api/v1/login/access-token", strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err = client.Do(req)
	body := mustStatus(resp, err, http.StatusOK, "login")

	var tok struct {
		AccessToken string `json:"access_token"`
		TokenType   string `json:"token_type"`
	}
	if err := json.Unmarshal(body, &tok); err != nil || tok.AccessToken == "" {
		log.Fatalf("login did not return access_token: %s", string(body))
	}

	// 4. GET /api/v1/users/me
	req, _ = http.NewRequest(http.MethodGet, baseURL+"/api/v1/users/me", nil)
	req.Header.Set("Authorization", "Bearer "+tok.AccessToken)
	resp, err = client.Do(req)
	mustStatus(resp, err, http.StatusOK, "users/me")

	// 5. Create + PUT update + delete post
	postPayload := `{"title":"E2E Smoke Post","content":"{\"root\":{\"type\":\"root\",\"children\":[{\"type\":\"paragraph\",\"children\":[{\"type\":\"text\",\"text\":\"Hello E2E\"}]}]}}","status":"draft"}`
	req, _ = http.NewRequest(http.MethodPost, baseURL+"/api/v1/posts/", bytes.NewBufferString(postPayload))
	req.Header.Set("Authorization", "Bearer "+tok.AccessToken)
	req.Header.Set("Content-Type", "application/json")
	resp, err = client.Do(req)
	body = mustStatus(resp, err, http.StatusCreated, "create post")

	var created struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(body, &created); err != nil || created.ID == "" {
		log.Fatalf("create post missing id: %s", string(body))
	}

	req, _ = http.NewRequest(http.MethodPut, baseURL+"/api/v1/posts/"+created.ID, bytes.NewBufferString(`{"status":"published"}`))
	req.Header.Set("Authorization", "Bearer "+tok.AccessToken)
	req.Header.Set("Content-Type", "application/json")
	resp, err = client.Do(req)
	mustStatus(resp, err, http.StatusOK, "update post via PUT")

	req, _ = http.NewRequest(http.MethodDelete, baseURL+"/api/v1/posts/"+created.ID, nil)
	req.Header.Set("Authorization", "Bearer "+tok.AccessToken)
	resp, err = client.Do(req)
	mustStatus(resp, err, http.StatusOK, "delete post")

	fmt.Println("backend-go E2E smoke checks passed!")
}

func mustStatus(resp *http.Response, err error, want int, label string) []byte {
	if err != nil {
		log.Fatalf("%s request failed: %v", label, err)
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != want {
		log.Fatalf("%s expected HTTP %d, got %d: %s", label, want, resp.StatusCode, string(body))
	}
	return body
}
