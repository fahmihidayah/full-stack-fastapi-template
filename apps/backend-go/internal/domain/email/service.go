package email

import (
	"bytes"
	"context"
	"crypto/tls"
	"embed"
	"errors"
	"fmt"
	"html/template"
	"log/slog"
	"net"
	"net/mail"
	"net/smtp"
	"strings"
	"time"

	"codeberg.org/gmhafiz/go8/config"
)

//go:embed templates/*.html
var templatesFS embed.FS

var parsedTemplates = template.Must(template.ParseFS(templatesFS, "templates/*.html"))

// Message represents a rendered outbound email.
type Message struct {
	Subject     string
	HTMLContent string
	TextContent string
}

// Sender defines the email sending interface for easy mocking in tests.
type Sender interface {
	Enabled() bool
	Send(ctx context.Context, emailTo string, msg Message) error
	SendAsync(emailTo string, msg Message)
	BuildTestEmail(emailTo string) (Message, error)
	BuildResetPasswordEmail(emailTo, username, token string, validHours int) (Message, error)
	BuildNewAccountEmail(emailTo, username string) (Message, error)
	BuildVerificationEmail(emailTo, username, token string, validHours int) (Message, error)
}

type Service struct {
	cfg          config.Email
	projectName  string
	frontendHost string
}

func NewService(cfg config.Email, projectName, frontendHost string) *Service {
	if projectName == "" {
		projectName = "go8"
	}
	if cfg.Timeout <= 0 {
		cfg.Timeout = 15 * time.Second
	}
	return &Service{
		cfg:          cfg,
		projectName:  projectName,
		frontendHost: strings.TrimRight(frontendHost, "/"),
	}
}

func (s *Service) Enabled() bool {
	return s.cfg.Enabled()
}

// SendAsync dispatches an email in a background goroutine with a bounded timeout.
func (s *Service) SendAsync(emailTo string, msg Message) {
	if !s.Enabled() {
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), s.cfg.Timeout)
		defer cancel()
		if err := s.Send(ctx, emailTo, msg); err != nil {
			slog.Error("failed to send async email", "to", emailTo, "subject", msg.Subject, "error", err)
		}
	}()
}

// Send delivers an email over SMTP with STARTTLS or implicit TLS support.
func (s *Service) Send(ctx context.Context, emailTo string, msg Message) error {
	if !s.Enabled() {
		return errors.New("email sending is not configured (EMAIL_SMTP_HOST and EMAIL_FROM_EMAIL required)")
	}
	toAddr, err := mail.ParseAddress(strings.TrimSpace(emailTo))
	if err != nil {
		return fmt.Errorf("invalid recipient email: %w", err)
	}
	fromAddr, err := mail.ParseAddress(strings.TrimSpace(s.cfg.FromEmail))
	if err != nil {
		return fmt.Errorf("invalid sender email: %w", err)
	}

	raw := buildMIMEMessage(fromAddr.Address, sanitizeHeader(s.cfg.FromName), toAddr.Address, sanitizeHeader(msg.Subject), msg.TextContent, msg.HTMLContent)

	addr := net.JoinHostPort(s.cfg.SMTPHost, fmt.Sprintf("%d", s.cfg.SMTPPort))
	dialer := &net.Dialer{Timeout: s.cfg.Timeout}
	tlsConfig := &tls.Config{
		ServerName: s.cfg.SMTPHost,
		MinVersion: tls.VersionTLS12,
	}

	var client *smtp.Client
	if s.cfg.SMTPSSL {
		conn, err := tls.DialWithDialer(dialer, "tcp", addr, tlsConfig)
		if err != nil {
			return fmt.Errorf("smtp tls dial: %w", err)
		}
		client, err = smtp.NewClient(conn, s.cfg.SMTPHost)
		if err != nil {
			_ = conn.Close()
			return fmt.Errorf("smtp client: %w", err)
		}
	} else {
		conn, err := dialer.DialContext(ctx, "tcp", addr)
		if err != nil {
			return fmt.Errorf("smtp dial: %w", err)
		}
		client, err = smtp.NewClient(conn, s.cfg.SMTPHost)
		if err != nil {
			_ = conn.Close()
			return fmt.Errorf("smtp client: %w", err)
		}
		if s.cfg.SMTPTLS {
			if ok, _ := client.Extension("STARTTLS"); ok {
				if err := client.StartTLS(tlsConfig); err != nil {
					_ = client.Close()
					return fmt.Errorf("smtp starttls: %w", err)
				}
			}
		}
	}
	defer client.Close()

	if s.cfg.SMTPUser != "" {
		auth := smtp.PlainAuth("", s.cfg.SMTPUser, s.cfg.SMTPPassword, s.cfg.SMTPHost)
		if err := client.Auth(auth); err != nil {
			return fmt.Errorf("smtp auth: %w", err)
		}
	}

	if err := client.Mail(fromAddr.Address); err != nil {
		return fmt.Errorf("smtp mail from: %w", err)
	}
	if err := client.Rcpt(toAddr.Address); err != nil {
		return fmt.Errorf("smtp rcpt to: %w", err)
	}
	w, err := client.Data()
	if err != nil {
		return fmt.Errorf("smtp data: %w", err)
	}
	if _, err := w.Write(raw); err != nil {
		return fmt.Errorf("smtp write: %w", err)
	}
	if err := w.Close(); err != nil {
		return fmt.Errorf("smtp close data: %w", err)
	}
	return client.Quit()
}

func (s *Service) BuildTestEmail(emailTo string) (Message, error) {
	html, err := renderTemplate("test_email.html", map[string]any{
		"ProjectName": s.projectName,
		"Email":       emailTo,
	})
	if err != nil {
		return Message{}, err
	}
	return Message{
		Subject:     fmt.Sprintf("%s - Test email", s.projectName),
		HTMLContent: html,
		TextContent: fmt.Sprintf("%s - Test email sent to %s.", s.projectName, emailTo),
	}, nil
}

func (s *Service) BuildResetPasswordEmail(emailTo, username, token string, validHours int) (Message, error) {
	link := fmt.Sprintf("%s/reset-password?token=%s", s.frontendHost, token)
	html, err := renderTemplate("reset_password.html", map[string]any{
		"ProjectName": s.projectName,
		"Username":    username,
		"Email":       emailTo,
		"Link":        link,
		"ValidHours":  validHours,
	})
	if err != nil {
		return Message{}, err
	}
	return Message{
		Subject:     fmt.Sprintf("%s - Password recovery for user %s", s.projectName, username),
		HTMLContent: html,
		TextContent: fmt.Sprintf("Reset your %s password using this link (valid %d hours): %s", s.projectName, validHours, link),
	}, nil
}

func (s *Service) BuildNewAccountEmail(emailTo, username string) (Message, error) {
	html, err := renderTemplate("new_account.html", map[string]any{
		"ProjectName": s.projectName,
		"Username":    username,
		"Email":       emailTo,
		"Link":        s.frontendHost,
	})
	if err != nil {
		return Message{}, err
	}
	return Message{
		Subject:     fmt.Sprintf("%s - New account for user %s", s.projectName, username),
		HTMLContent: html,
		TextContent: fmt.Sprintf("Welcome to %s, %s! Sign in at %s.", s.projectName, username, s.frontendHost),
	}, nil
}

func (s *Service) BuildVerificationEmail(emailTo, username, token string, validHours int) (Message, error) {
	link := fmt.Sprintf("%s/verify-email?token=%s", s.frontendHost, token)
	html, err := renderTemplate("verify_email.html", map[string]any{
		"ProjectName": s.projectName,
		"Username":    username,
		"Email":       emailTo,
		"Link":        link,
		"ValidHours":  validHours,
	})
	if err != nil {
		return Message{}, err
	}
	return Message{
		Subject:     fmt.Sprintf("%s - Verify your email address", s.projectName),
		HTMLContent: html,
		TextContent: fmt.Sprintf("Verify your %s email address using this link (valid %d hours): %s", s.projectName, validHours, link),
	}, nil
}

func renderTemplate(name string, data map[string]any) (string, error) {
	var buf bytes.Buffer
	if err := parsedTemplates.ExecuteTemplate(&buf, name, data); err != nil {
		return "", fmt.Errorf("render template %s: %w", name, err)
	}
	return buf.String(), nil
}

func sanitizeHeader(v string) string {
	v = strings.ReplaceAll(v, "\r", "")
	v = strings.ReplaceAll(v, "\n", "")
	return strings.TrimSpace(v)
}

func buildMIMEMessage(fromEmail, fromName, toEmail, subject, textBody, htmlBody string) []byte {
	const boundary = "go8-multipart-alt-boundary"
	fromHeader := fromEmail
	if fromName != "" {
		fromHeader = fmt.Sprintf("%s <%s>", fromName, fromEmail)
	}

	var b strings.Builder
	b.WriteString("From: " + fromHeader + "\r\n")
	b.WriteString("To: " + toEmail + "\r\n")
	b.WriteString("Subject: " + subject + "\r\n")
	b.WriteString("MIME-Version: 1.0\r\n")
	b.WriteString("Content-Type: multipart/alternative; boundary=\"" + boundary + "\"\r\n\r\n")

	if textBody != "" {
		b.WriteString("--" + boundary + "\r\n")
		b.WriteString("Content-Type: text/plain; charset=\"UTF-8\"\r\n\r\n")
		b.WriteString(textBody + "\r\n\r\n")
	}

	b.WriteString("--" + boundary + "\r\n")
	b.WriteString("Content-Type: text/html; charset=\"UTF-8\"\r\n\r\n")
	b.WriteString(htmlBody + "\r\n\r\n")
	b.WriteString("--" + boundary + "--\r\n")
	return []byte(b.String())
}
