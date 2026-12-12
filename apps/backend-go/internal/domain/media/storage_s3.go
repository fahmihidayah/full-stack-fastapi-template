package media

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"time"

	"codeberg.org/gmhafiz/go8/config"
)

// S3StorageBackend implements StorageBackend for AWS S3, MinIO, Cloudflare R2, and other S3-compatible services
// using pure-Go AWS Signature Version 4 signing (no heavy external SDK required).
type S3StorageBackend struct {
	bucket          string
	region          string
	endpointURL     string
	accessKeyID     string
	secretAccessKey string
	publicURL       string
	presignExpire   int
	httpClient      *http.Client
}

func NewS3StorageBackend(cfg config.Media) (*S3StorageBackend, error) {
	if strings.TrimSpace(cfg.S3Bucket) == "" {
		return nil, errors.New("MEDIA_S3_BUCKET is required when MEDIA_STORAGE_BACKEND=s3")
	}
	region := strings.TrimSpace(cfg.S3Region)
	if region == "" {
		region = "us-east-1"
	}
	expire := cfg.S3PresignedURLExpireSecs
	if expire <= 0 {
		expire = 3600
	}
	return &S3StorageBackend{
		bucket:          strings.TrimSpace(cfg.S3Bucket),
		region:          region,
		endpointURL:     strings.TrimRight(strings.TrimSpace(cfg.S3EndpointURL), "/"),
		accessKeyID:     strings.TrimSpace(cfg.S3AccessKeyID),
		secretAccessKey: strings.TrimSpace(cfg.S3SecretAccessKey),
		publicURL:       strings.TrimRight(strings.TrimSpace(cfg.S3PublicURL), "/"),
		presignExpire:   expire,
		httpClient:      &http.Client{Timeout: 30 * time.Second},
	}, nil
}

func (s *S3StorageBackend) Name() string {
	return "s3"
}

// SetHTTPClient overrides the underlying HTTP client (useful for custom transports or testing).
func (s *S3StorageBackend) SetHTTPClient(client *http.Client) {
	if client != nil {
		s.httpClient = client
	}
}

func (s *S3StorageBackend) objectURL(key string) string {
	cleanKey := strings.TrimLeft(key, "/")
	if s.endpointURL != "" {
		return fmt.Sprintf("%s/%s/%s", s.endpointURL, s.bucket, cleanKey)
	}
	return fmt.Sprintf("https://%s.s3.%s.amazonaws.com/%s", s.bucket, s.region, cleanKey)
}

func (s *S3StorageBackend) Save(ctx context.Context, key string, data []byte, contentType string) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodPut, s.objectURL(key), bytes.NewReader(data))
	if err != nil {
		return err
	}
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	s.signRequest(req, data, time.Now().UTC())

	resp, err := s.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("s3 put object: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("s3 put object failed with status %d", resp.StatusCode)
	}
	return nil
}

func (s *S3StorageBackend) Read(ctx context.Context, key string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, s.objectURL(key), nil)
	if err != nil {
		return nil, err
	}
	s.signRequest(req, nil, time.Now().UTC())

	resp, err := s.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("s3 get object: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return nil, ErrStorageNotFound
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("s3 get object failed with status %d", resp.StatusCode)
	}
	return io.ReadAll(resp.Body)
}

func (s *S3StorageBackend) Delete(ctx context.Context, key string) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, s.objectURL(key), nil)
	if err != nil {
		return err
	}
	s.signRequest(req, nil, time.Now().UTC())

	resp, err := s.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("s3 delete object: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound || (resp.StatusCode >= 200 && resp.StatusCode < 300) {
		return nil
	}
	return fmt.Errorf("s3 delete object failed with status %d", resp.StatusCode)
}

func (s *S3StorageBackend) Exists(ctx context.Context, key string) (bool, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodHead, s.objectURL(key), nil)
	if err != nil {
		return false, err
	}
	s.signRequest(req, nil, time.Now().UTC())

	resp, err := s.httpClient.Do(req)
	if err != nil {
		return false, fmt.Errorf("s3 head object: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return false, nil
	}
	if resp.StatusCode >= 200 && resp.StatusCode < 300 {
		return true, nil
	}
	return false, fmt.Errorf("s3 head object failed with status %d", resp.StatusCode)
}

func (s *S3StorageBackend) URL(key string, _ string) string {
	cleanKey := strings.TrimLeft(key, "/")
	if s.publicURL != "" {
		return s.publicURL + "/" + cleanKey
	}
	return s.presignGetURL(cleanKey, time.Now().UTC())
}

func (s *S3StorageBackend) signRequest(req *http.Request, payload []byte, now time.Time) {
	if s.accessKeyID == "" || s.secretAccessKey == "" {
		return
	}
	amzDate := now.Format("20060102T150405Z")
	dateStamp := now.Format("20060102")
	payloadHash := sha256Hex(payload)

	req.Header.Set("X-Amz-Date", amzDate)
	req.Header.Set("X-Amz-Content-Sha256", payloadHash)

	canonicalHeaders := fmt.Sprintf("host:%s\nx-amz-content-sha256:%s\nx-amz-date:%s\n", req.URL.Host, payloadHash, amzDate)
	signedHeaders := "host;x-amz-content-sha256;x-amz-date"

	canonicalRequest := strings.Join([]string{
		req.Method,
		canonicalURI(req.URL.Path),
		req.URL.Query().Encode(),
		canonicalHeaders,
		signedHeaders,
		payloadHash,
	}, "\n")

	credentialScope := fmt.Sprintf("%s/%s/s3/aws4_request", dateStamp, s.region)
	stringToSign := strings.Join([]string{
		"AWS4-HMAC-SHA256",
		amzDate,
		credentialScope,
		sha256Hex([]byte(canonicalRequest)),
	}, "\n")

	signingKey := deriveSigningKey(s.secretAccessKey, dateStamp, s.region, "s3")
	signature := hex.EncodeToString(hmacSHA256(signingKey, stringToSign))

	authHeader := fmt.Sprintf(
		"AWS4-HMAC-SHA256 Credential=%s/%s, SignedHeaders=%s, Signature=%s",
		s.accessKeyID, credentialScope, signedHeaders, signature,
	)
	req.Header.Set("Authorization", authHeader)
}

func (s *S3StorageBackend) presignGetURL(key string, now time.Time) string {
	rawURL := s.objectURL(key)
	if s.accessKeyID == "" || s.secretAccessKey == "" {
		return rawURL
	}
	parsed, err := url.Parse(rawURL)
	if err != nil {
		return rawURL
	}

	amzDate := now.Format("20060102T150405Z")
	dateStamp := now.Format("20060102")
	credentialScope := fmt.Sprintf("%s/%s/s3/aws4_request", dateStamp, s.region)

	q := url.Values{}
	q.Set("X-Amz-Algorithm", "AWS4-HMAC-SHA256")
	q.Set("X-Amz-Credential", s.accessKeyID+"/"+credentialScope)
	q.Set("X-Amz-Date", amzDate)
	q.Set("X-Amz-Expires", fmt.Sprintf("%d", s.presignExpire))
	q.Set("X-Amz-SignedHeaders", "host")

	canonicalQuery := encodeCanonicalQuery(q)
	canonicalRequest := strings.Join([]string{
		http.MethodGet,
		canonicalURI(parsed.Path),
		canonicalQuery,
		"host:" + parsed.Host + "\n",
		"host",
		"UNSIGNED-PAYLOAD",
	}, "\n")

	stringToSign := strings.Join([]string{
		"AWS4-HMAC-SHA256",
		amzDate,
		credentialScope,
		sha256Hex([]byte(canonicalRequest)),
	}, "\n")

	signingKey := deriveSigningKey(s.secretAccessKey, dateStamp, s.region, "s3")
	signature := hex.EncodeToString(hmacSHA256(signingKey, stringToSign))

	parsed.RawQuery = canonicalQuery + "&X-Amz-Signature=" + signature
	return parsed.String()
}

func canonicalURI(path string) string {
	if path == "" {
		return "/"
	}
	return path
}

func encodeCanonicalQuery(q url.Values) string {
	keys := make([]string, 0, len(q))
	for k := range q {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	parts := make([]string, 0, len(keys))
	for _, k := range keys {
		vals := q[k]
		sort.Strings(vals)
		for _, v := range vals {
			parts = append(parts, url.QueryEscape(k)+"="+url.QueryEscape(v))
		}
	}
	return strings.Join(parts, "&")
}

func sha256Hex(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func hmacSHA256(key []byte, data string) []byte {
	h := hmac.New(sha256.New, key)
	h.Write([]byte(data))
	return h.Sum(nil)
}

func deriveSigningKey(secret, dateStamp, region, service string) []byte {
	kDate := hmacSHA256([]byte("AWS4"+secret), dateStamp)
	kRegion := hmacSHA256(kDate, region)
	kService := hmacSHA256(kRegion, service)
	return hmacSHA256(kService, "aws4_request")
}
