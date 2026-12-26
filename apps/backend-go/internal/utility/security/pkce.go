package security

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
)

// GeneratePKCEVerifier returns a cryptographically secure RFC 7636 PKCE code_verifier
// (64 random bytes base64url-encoded = 86 characters, within the 43-128 character spec range).
func GeneratePKCEVerifier() (string, error) {
	buf := make([]byte, 64)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(buf), nil
}

// PKCEChallengeS256 derives the RFC 7636 S256 code_challenge from a code_verifier.
func PKCEChallengeS256(verifier string) string {
	sum := sha256.Sum256([]byte(verifier))
	return base64.RawURLEncoding.EncodeToString(sum[:])
}
