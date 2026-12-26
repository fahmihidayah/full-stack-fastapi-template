package email_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"codeberg.org/gmhafiz/go8/config"
	"codeberg.org/gmhafiz/go8/internal/domain/email"
)

func TestEmailTemplatesAutoEscapeAndNoPlaintextPassword(t *testing.T) {
	svc := email.NewService(config.Email{
		SMTPHost:  "localhost",
		SMTPPort:  1025,
		FromEmail: "noreply@example.com",
		FromName:  "Go8",
	}, "Go8App", "https://app.example.com")

	assert.True(t, svc.Enabled())

	testMsg, err := svc.BuildTestEmail(`user@example.com`)
	require.NoError(t, err)
	assert.Contains(t, testMsg.Subject, "Test email")
	assert.Contains(t, testMsg.HTMLContent, "user@example.com")

	resetMsg, err := svc.BuildResetPasswordEmail("u@example.com", "<script>alert(1)</script>", "tok123", 48)
	require.NoError(t, err)
	assert.NotContains(t, resetMsg.HTMLContent, "<script>")
	assert.Contains(t, resetMsg.HTMLContent, "&lt;script&gt;")
	assert.Contains(t, resetMsg.HTMLContent, "https://app.example.com/reset-password?token=tok123")

	welcomeMsg, err := svc.BuildNewAccountEmail("u@example.com", "Alice")
	require.NoError(t, err)
	assert.Contains(t, welcomeMsg.HTMLContent, "Alice")
	assert.NotContains(t, welcomeMsg.HTMLContent, "Password:")

	verifyMsg, err := svc.BuildVerificationEmail("u@example.com", "<b>Alice</b>", "verif123", 24)
	require.NoError(t, err)
	assert.Contains(t, verifyMsg.HTMLContent, "&lt;b&gt;Alice&lt;/b&gt;")
	assert.Contains(t, verifyMsg.HTMLContent, "https://app.example.com/verify-email?token=verif123")
}

type fakeSender struct {
	enabled bool
	sentTo  []string
}

func (f *fakeSender) Enabled() bool                                  { return f.enabled }
func (f *fakeSender) Send(_ context.Context, _ string, _ email.Message) error { return nil }
func (f *fakeSender) SendAsync(to string, _ email.Message)           { f.sentTo = append(f.sentTo, to) }
func (f *fakeSender) BuildTestEmail(to string) (email.Message, error) {
	return email.Message{Subject: "test", HTMLContent: "<p>" + to + "</p>"}, nil
}
func (f *fakeSender) BuildResetPasswordEmail(_, _, _ string, _ int) (email.Message, error) {
	return email.Message{Subject: "reset", HTMLContent: "<p>reset</p>"}, nil
}
func (f *fakeSender) BuildNewAccountEmail(_, _ string) (email.Message, error) {
	return email.Message{Subject: "welcome", HTMLContent: "<p>welcome</p>"}, nil
}
func (f *fakeSender) BuildVerificationEmail(_, _, _ string, _ int) (email.Message, error) {
	return email.Message{Subject: "verify", HTMLContent: "<p>verify</p>"}, nil
}

func TestEmailHandlers(t *testing.T) {
	r := chi.NewRouter()
	sender := &fakeSender{enabled: true}
	email.RegisterHTTPEndPoints(r, sender, nil, nil)

	// Health check
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/utils/health-check/", nil))
	assert.Equal(t, http.StatusOK, rec.Code)
	assert.Equal(t, "true", rec.Body.String())

	// Invalid email
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/utils/test-email/?email_to=not-an-email", nil))
	assert.Equal(t, http.StatusBadRequest, rec.Code)

	// Valid email
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/utils/test-email/?email_to=dev@example.com", nil))
	assert.Equal(t, http.StatusCreated, rec.Code)
	assert.Equal(t, []string{"dev@example.com"}, sender.sentTo)
}
