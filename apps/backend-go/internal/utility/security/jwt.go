package security

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
)

const (
	TokenTypeAccess        = "access"
	TokenTypePasswordReset = "password_reset"
)

var (
	ErrInvalidToken      = errors.New("invalid token")
	ErrExpiredToken      = errors.New("token has expired")
	ErrWrongTokenType    = errors.New("unexpected token type")
	ErrUnsupportedAlg    = errors.New("unsupported signing algorithm")
	ErrMissingSecretKey  = errors.New("secret key must not be empty")
)

type jwtHeader struct {
	Alg string `json:"alg"`
	Typ string `json:"typ"`
}

// TokenClaims represents the signed payload of an HS256 JWT.
type TokenClaims struct {
	JTI  string `json:"jti,omitempty"`
	Sub  string `json:"sub"`
	Type string `json:"type"`
	Pwf  string `json:"pwf,omitempty"`
	Iat  int64  `json:"iat"`
	Exp  int64  `json:"exp"`
}

// PasswordFingerprint returns a short irreversible fingerprint of a password hash
// used to bind password-reset tokens to the user's current password so they self-invalidate after use.
func PasswordFingerprint(hashedPassword string) string {
	sum := sha256.Sum256([]byte(hashedPassword))
	return base64.RawURLEncoding.EncodeToString(sum[:12])
}

// GenerateOpaqueToken returns a cryptographically secure random URL-safe token and its SHA-256 hex digest.
func GenerateOpaqueToken() (plain string, hash string, err error) {
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return "", "", err
	}
	plain = base64.RawURLEncoding.EncodeToString(buf)
	return plain, HashOpaqueToken(plain), nil
}

// HashOpaqueToken returns the hex-encoded SHA-256 hash of an opaque token for safe DB storage.
func HashOpaqueToken(plain string) string {
	sum := sha256.Sum256([]byte(plain))
	return hex.EncodeToString(sum[:])
}

// CreateToken signs an HS256 JWT with subject, token type, and expiration duration.
func CreateToken(subject, tokenType, secretKey string, ttl time.Duration) (string, error) {
	if secretKey == "" {
		return "", ErrMissingSecretKey
	}
	now := time.Now().UTC()
	claims := TokenClaims{
		JTI:  uuid.NewString(),
		Sub:  subject,
		Type: tokenType,
		Iat:  now.Unix(),
		Exp:  now.Add(ttl).Unix(),
	}
	return signClaims(claims, secretKey)
}

// CreatePasswordResetToken signs a single-use password reset JWT bound to the user's current password hash.
func CreatePasswordResetToken(email, hashedPassword, secretKey string, ttl time.Duration) (string, error) {
	if secretKey == "" {
		return "", ErrMissingSecretKey
	}
	now := time.Now().UTC()
	claims := TokenClaims{
		JTI:  uuid.NewString(),
		Sub:  email,
		Type: TokenTypePasswordReset,
		Pwf:  PasswordFingerprint(hashedPassword),
		Iat:  now.Unix(),
		Exp:  now.Add(ttl).Unix(),
	}
	return signClaims(claims, secretKey)
}

func signClaims(claims TokenClaims, secretKey string) (string, error) {
	headerBytes, err := json.Marshal(jwtHeader{Alg: "HS256", Typ: "JWT"})
	if err != nil {
		return "", err
	}
	claimsBytes, err := json.Marshal(claims)
	if err != nil {
		return "", err
	}

	enc := base64.RawURLEncoding
	signingInput := enc.EncodeToString(headerBytes) + "." + enc.EncodeToString(claimsBytes)

	mac := hmac.New(sha256.New, []byte(secretKey))
	mac.Write([]byte(signingInput))
	sig := enc.EncodeToString(mac.Sum(nil))

	return signingInput + "." + sig, nil
}

// VerifyToken validates an HS256 JWT's signature, expiration, and required token type.
func VerifyToken(tokenStr, expectedType, secretKey string) (*TokenClaims, error) {
	if secretKey == "" {
		return nil, ErrMissingSecretKey
	}
	parts := strings.Split(tokenStr, ".")
	if len(parts) != 3 {
		return nil, ErrInvalidToken
	}

	enc := base64.RawURLEncoding
	headerBytes, err := enc.DecodeString(parts[0])
	if err != nil {
		return nil, ErrInvalidToken
	}
	var hdr jwtHeader
	if err := json.Unmarshal(headerBytes, &hdr); err != nil {
		return nil, ErrInvalidToken
	}
	if hdr.Alg != "HS256" {
		return nil, fmt.Errorf("%w: %s", ErrUnsupportedAlg, hdr.Alg)
	}

	signingInput := parts[0] + "." + parts[1]
	mac := hmac.New(sha256.New, []byte(secretKey))
	mac.Write([]byte(signingInput))
	expectedSig := mac.Sum(nil)

	gotSig, err := enc.DecodeString(parts[2])
	if err != nil {
		return nil, ErrInvalidToken
	}
	if !hmac.Equal(expectedSig, gotSig) {
		return nil, ErrInvalidToken
	}

	claimsBytes, err := enc.DecodeString(parts[1])
	if err != nil {
		return nil, ErrInvalidToken
	}
	var claims TokenClaims
	if err := json.Unmarshal(claimsBytes, &claims); err != nil {
		return nil, ErrInvalidToken
	}

	if claims.Exp <= time.Now().UTC().Unix() {
		return nil, ErrExpiredToken
	}
	if expectedType != "" && claims.Type != expectedType {
		return nil, ErrWrongTokenType
	}
	if claims.Sub == "" {
		return nil, ErrInvalidToken
	}

	return &claims, nil
}
