package media

import (
	"bytes"
	"errors"
	"fmt"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"strings"

	"github.com/HugoSmits86/nativewebp"
	_ "golang.org/x/image/webp"
)

var (
	ErrInvalidImage = errors.New("invalid or unsupported image data")
)

var convertibleImageTypes = map[string]bool{
	"image/jpeg": true,
	"image/jpg":  true,
	"image/png":  true,
	"image/gif":  true,
	"image/webp": true,
}

// IsConvertibleImage reports whether the MIME type is a raster image supported for WebP conversion.
func IsConvertibleImage(contentType string) bool {
	base := strings.ToLower(strings.TrimSpace(strings.Split(contentType, ";")[0]))
	return convertibleImageTypes[base]
}

// ExtractImageDimensions decodes image bounds without re-encoding.
func ExtractImageDimensions(data []byte) (width, height int, ok bool) {
	cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width <= 0 || cfg.Height <= 0 {
		return 0, 0, false
	}
	return cfg.Width, cfg.Height, true
}

// ConvertToWebP decodes a raster image (PNG, JPEG, GIF, WebP) and encodes it to pure-Go lossless WebP
// (preserving CGO_ENABLED=0 static builds without libwebp).
func ConvertToWebP(data []byte) (webpBytes []byte, width, height int, err error) {
	img, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, 0, 0, fmt.Errorf("%w: %v", ErrInvalidImage, err)
	}
	bounds := img.Bounds()
	width = bounds.Dx()
	height = bounds.Dy()
	if width <= 0 || height <= 0 {
		return nil, 0, 0, ErrInvalidImage
	}

	var buf bytes.Buffer
	if err := nativewebp.Encode(&buf, img, nil); err != nil {
		return nil, 0, 0, fmt.Errorf("encode webp: %w", err)
	}
	return buf.Bytes(), width, height, nil
}
