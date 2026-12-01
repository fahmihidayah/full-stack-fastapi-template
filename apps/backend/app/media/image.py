from dataclasses import dataclass
from io import BytesIO

from PIL import Image, ImageOps, UnidentifiedImageError


class ImageConversionError(ValueError):
    """Raised when an image cannot be decoded or converted to WebP."""


@dataclass(frozen=True, slots=True)
class ConvertedImage:
    """Result of converting an image to WebP format."""

    data: bytes
    width: int
    height: int
    content_type: str = "image/webp"


def get_image_dimensions(data: bytes) -> tuple[int, int] | None:
    """Return (width, height) if data is a valid image, otherwise None."""
    try:
        with Image.open(BytesIO(data)) as img:
            transposed = ImageOps.exif_transpose(img)
            return transposed.size
    except UnidentifiedImageError, OSError:
        return None


def is_image_bytes(data: bytes) -> bool:
    """Return True if the given bytes represent a valid Pillow-supported image."""
    return get_image_dimensions(data) is not None


def convert_image_to_webp(
    data: bytes,
    *,
    quality: int = 80,
    lossless: bool = False,
) -> ConvertedImage:
    """Convert any Pillow-supported image bytes to WebP format.

    Preserves alpha channels when present and normalizes EXIF orientation.
    """
    if not 1 <= quality <= 100:
        raise ImageConversionError("WebP quality must be between 1 and 100.")

    try:
        with Image.open(BytesIO(data)) as raw_img:
            img = ImageOps.exif_transpose(raw_img)
            has_alpha = img.mode in ("RGBA", "LA") or (
                img.mode == "P" and "transparency" in img.info
            )
            target_mode = "RGBA" if has_alpha else "RGB"
            if img.mode != target_mode:
                img = img.convert(target_mode)

            output = BytesIO()
            img.save(
                output,
                format="WEBP",
                quality=quality,
                lossless=lossless,
                method=4,
            )
            width, height = img.size
            return ConvertedImage(
                data=output.getvalue(),
                width=width,
                height=height,
            )
    except UnidentifiedImageError, OSError:
        raise ImageConversionError("Provided file is not a valid image.")
