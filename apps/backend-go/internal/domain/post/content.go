package post

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/url"
	"regexp"
	"strings"
)

const (
	MaxContentLength = 1_000_000
	ExcerptLength    = 200
	WordsPerMinute   = 200
)

var (
	ErrContentTooLong = fmt.Errorf("content exceeds maximum length of %d characters", MaxContentLength)
	ErrInvalidJSON    = errors.New("content must be valid JSON")
	ErrInvalidLexical = errors.New("content must contain a valid Lexical root node")
	ErrUnsafeURL      = errors.New("lexical node contains an invalid or unsafe URL")
)

var (
	allowedURLSchemes = map[string]bool{
		"http":   true,
		"https":  true,
		"mailto": true,
		"tel":    true,
	}
	urlKeysByNodeType = map[string]string{
		"link":     "url",
		"autolink": "url",
		"image":    "src",
	}
	inlineElementTypes = map[string]bool{
		"link":     true,
		"autolink": true,
	}
	whitespaceRe = regexp.MustCompile(`\s+`)
)

func isSafeURL(raw any) bool {
	s, ok := raw.(string)
	if !ok {
		return false
	}
	trimmed := strings.TrimSpace(s)
	if trimmed == "" {
		return false
	}
	u, err := url.Parse(trimmed)
	if err != nil {
		return false
	}
	scheme := strings.ToLower(u.Scheme)
	return scheme == "" || allowedURLSchemes[scheme]
}

// ValidateContent validates serialized Lexical JSON structure iteratively (avoiding recursion DoS)
// and enforces safe URL schemes on link, autolink, and image nodes.
func ValidateContent(content string) (string, error) {
	if len(content) > MaxContentLength {
		return "", ErrContentTooLong
	}

	var data map[string]any
	if err := json.Unmarshal([]byte(content), &data); err != nil || data == nil {
		return "", ErrInvalidJSON
	}

	root, ok := data["root"].(map[string]any)
	if !ok || root["type"] != "root" {
		return "", ErrInvalidLexical
	}
	if _, ok := root["children"].([]any); !ok {
		return "", fmt.Errorf("%w: root node must contain a children list", ErrInvalidLexical)
	}

	stack := []map[string]any{root}
	for len(stack) > 0 {
		node := stack[len(stack)-1]
		stack = stack[:len(stack)-1]

		if nodeType, ok := node["type"].(string); ok {
			if urlKey, needsCheck := urlKeysByNodeType[nodeType]; needsCheck {
				if !isSafeURL(node[urlKey]) {
					return "", fmt.Errorf("%w: node type %q", ErrUnsafeURL, nodeType)
				}
			}
		}

		if rawChildren, hasChildren := node["children"]; hasChildren {
			children, ok := rawChildren.([]any)
			if !ok {
				return "", fmt.Errorf("%w: children must be a list", ErrInvalidLexical)
			}
			for i := len(children) - 1; i >= 0; i-- {
				child, ok := children[i].(map[string]any)
				if !ok {
					return "", fmt.Errorf("%w: child nodes must be JSON objects", ErrInvalidLexical)
				}
				stack = append(stack, child)
			}
		}
	}

	return content, nil
}

// ExtractText extracts normalized plain text from serialized Lexical JSON in document order.
func ExtractText(content string) string {
	var data map[string]any
	if err := json.Unmarshal([]byte(content), &data); err != nil || data == nil {
		return ""
	}
	root, ok := data["root"].(map[string]any)
	if !ok {
		return ""
	}

	type stackItem struct {
		node map[string]any
		sep  string
	}

	var parts []string
	stack := []stackItem{{node: root}}
	for len(stack) > 0 {
		item := stack[len(stack)-1]
		stack = stack[:len(stack)-1]

		if item.node == nil {
			parts = append(parts, item.sep)
			continue
		}

		nodeType, _ := item.node["type"].(string)
		if text, ok := item.node["text"].(string); ok {
			parts = append(parts, text)
		} else if nodeType == "linebreak" {
			parts = append(parts, " ")
		}

		if children, ok := item.node["children"].([]any); ok {
			isBlock := !inlineElementTypes[nodeType]
			if isBlock {
				parts = append(parts, " ")
				stack = append(stack, stackItem{sep: " "})
			}
			for i := len(children) - 1; i >= 0; i-- {
				if child, ok := children[i].(map[string]any); ok {
					stack = append(stack, stackItem{node: child})
				}
			}
		}
	}

	joined := whitespaceRe.ReplaceAllString(strings.Join(parts, ""), " ")
	return strings.TrimSpace(joined)
}

// BuildExcerpt builds a word-boundary truncated excerpt with a trailing ellipsis.
func BuildExcerpt(text string, length int) *string {
	if length <= 0 {
		length = ExcerptLength
	}
	if text == "" {
		return nil
	}
	runes := []rune(text)
	if len(runes) <= length {
		out := text
		return &out
	}
	truncated := string(runes[:length])
	if idx := strings.LastIndex(truncated, " "); idx > 0 {
		truncated = truncated[:idx]
	}
	truncated = strings.TrimRight(truncated, " ,.;:")
	out := truncated + "…"
	return &out
}

// ReadingTimeMinutes estimates reading time at 200 WPM (minimum 1 minute).
func ReadingTimeMinutes(text string) int {
	words := len(strings.Fields(text))
	if words == 0 {
		return 1
	}
	mins := int(math.Ceil(float64(words) / float64(WordsPerMinute)))
	if mins < 1 {
		return 1
	}
	return mins
}
