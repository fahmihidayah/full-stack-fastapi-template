import uuid
from io import BytesIO
from pathlib import Path
from typing import Any

import pytest
from botocore.exceptions import ClientError
from PIL import Image

from app.core.config import Settings, settings
from app.media.image import (
    ImageConversionError,
    convert_image_to_webp,
    get_image_dimensions,
    is_image_bytes,
)
from app.media.storage import (
    LocalStorageBackend,
    MediaFileNotFoundError,
    MediaStorageError,
    S3StorageBackend,
    get_storage_backend,
)


def _make_image_bytes(
    fmt: str = "PNG",
    size: tuple[int, int] = (32, 24),
    mode: str = "RGB",
    color: tuple[int, ...] = (120, 180, 240),
) -> bytes:
    buf = BytesIO()
    img = Image.new(mode, size, color)
    img.save(buf, format=fmt)
    return buf.getvalue()


class _FakeS3Body:
    def __init__(self, data: bytes) -> None:
        self._data = data
        self._offset = 0

    def read(self, amt: int | None = None) -> bytes:
        if amt is None:
            chunk = self._data[self._offset :]
            self._offset = len(self._data)
            return chunk
        chunk = self._data[self._offset : self._offset + amt]
        self._offset += len(chunk)
        return chunk

    def close(self) -> None:
        return None


class _FakeS3Client:
    def __init__(self) -> None:
        self.objects: dict[tuple[str, str], tuple[bytes, str]] = {}

    def put_object(
        self, *, Bucket: str, Key: str, Body: bytes, ContentType: str
    ) -> dict[str, Any]:
        self.objects[(Bucket, Key)] = (Body, ContentType)
        return {}

    def get_object(self, *, Bucket: str, Key: str) -> dict[str, Any]:
        if (Bucket, Key) not in self.objects:
            raise ClientError(
                {"Error": {"Code": "NoSuchKey", "Message": "Not found"}},
                "GetObject",
            )
        data, content_type = self.objects[(Bucket, Key)]
        return {"Body": _FakeS3Body(data), "ContentType": content_type}

    def delete_object(self, *, Bucket: str, Key: str) -> dict[str, Any]:
        self.objects.pop((Bucket, Key), None)
        return {}

    def head_object(self, *, Bucket: str, Key: str) -> dict[str, Any]:
        if (Bucket, Key) not in self.objects:
            raise ClientError(
                {"Error": {"Code": "404", "Message": "Not found"}},
                "HeadObject",
            )
        return {}

    def generate_presigned_url(
        self,
        ClientMethod: str,
        Params: dict[str, Any],
        ExpiresIn: int,
    ) -> str:
        return (
            f"https://s3.example.com/{Params['Bucket']}/{Params['Key']}"
            f"?method={ClientMethod}&expires={ExpiresIn}"
        )


def test_convert_png_and_jpeg_to_webp() -> None:
    png_bytes = _make_image_bytes("PNG", size=(40, 20), mode="RGB")
    converted = convert_image_to_webp(png_bytes, quality=85)
    assert converted.content_type == "image/webp"
    assert (converted.width, converted.height) == (40, 20)
    with Image.open(BytesIO(converted.data)) as img:
        assert img.format == "WEBP"
        assert img.size == (40, 20)

    jpeg_bytes = _make_image_bytes("JPEG", size=(30, 15), mode="RGB")
    converted_jpg = convert_image_to_webp(jpeg_bytes, lossless=True)
    with Image.open(BytesIO(converted_jpg.data)) as img:
        assert img.format == "WEBP"
        assert img.size == (30, 15)


def test_convert_rgba_png_preserves_alpha() -> None:
    rgba_bytes = _make_image_bytes(
        "PNG", size=(16, 16), mode="RGBA", color=(10, 20, 30, 128)
    )
    converted = convert_image_to_webp(rgba_bytes, quality=90)
    with Image.open(BytesIO(converted.data)) as img:
        assert img.format == "WEBP"
        assert img.mode == "RGBA"


def test_convert_grayscale_and_palette_images() -> None:
    buf_l = BytesIO()
    Image.new("L", (16, 12), 128).save(buf_l, format="PNG")
    converted_l = convert_image_to_webp(buf_l.getvalue(), quality=85)
    with Image.open(BytesIO(converted_l.data)) as img:
        assert img.format == "WEBP"
        assert img.mode == "RGB"
        assert img.size == (16, 12)

    buf_p = BytesIO()
    palette_img = Image.new("P", (12, 12), 0)
    palette_img.save(buf_p, format="PNG", transparency=0)
    converted_p = convert_image_to_webp(buf_p.getvalue(), quality=85)
    with Image.open(BytesIO(converted_p.data)) as img:
        assert img.format == "WEBP"
        assert img.mode == "RGBA"


def test_image_helpers_handle_invalid_inputs() -> None:
    assert get_image_dimensions(b"not an image") is None
    assert is_image_bytes(b"not an image") is False
    assert is_image_bytes(_make_image_bytes("BMP")) is True

    with pytest.raises(ImageConversionError):
        convert_image_to_webp(b"plain text")

    with pytest.raises(ImageConversionError):
        convert_image_to_webp(_make_image_bytes("PNG"), quality=0)


def test_local_storage_backend(tmp_path: Path) -> None:
    storage = LocalStorageBackend(base_dir=tmp_path, api_v1_str="/api/v1")
    media_id = uuid.uuid4()
    key = "2026/12/sample.txt"

    assert storage.exists(key=key) is False
    storage.save(key=key, data=b"hello world", content_type="text/plain")
    assert storage.exists(key=key) is True
    assert storage.read(key=key) == b"hello world"
    assert (
        storage.get_url(key=key, media_id=media_id) == f"/api/v1/media/{media_id}/file"
    )

    storage_with_base = LocalStorageBackend(
        base_dir=tmp_path,
        public_base_url="https://cdn.example.com/media/",
    )
    assert (
        storage_with_base.get_url(key=key, media_id=media_id)
        == f"https://cdn.example.com/media/{key}"
    )

    with pytest.raises(ValueError, match="Invalid storage key"):
        storage.read(key="../../etc/passwd")

    storage.delete(key=key)
    assert storage.exists(key=key) is False
    with pytest.raises(MediaFileNotFoundError):
        storage.read(key=key)


def test_s3_storage_backend() -> None:
    fake_client = _FakeS3Client()
    storage = S3StorageBackend(
        bucket="daycare-media",
        presigned_url_expire_seconds=600,
        client=fake_client,  # type: ignore[arg-type]
    )
    media_id = uuid.uuid4()
    key = "2026/12/photo.webp"

    assert storage.exists(key=key) is False
    storage.save(key=key, data=b"webp-bytes", content_type="image/webp")
    assert storage.exists(key=key) is True
    assert storage.read(key=key) == b"webp-bytes"
    assert "expires=600" in storage.get_url(key=key, media_id=media_id)

    storage_public = S3StorageBackend(
        bucket="daycare-media",
        public_url="https://assets.example.com/",
        client=fake_client,  # type: ignore[arg-type]
    )
    assert (
        storage_public.get_url(key=key, media_id=media_id)
        == f"https://assets.example.com/{key}"
    )

    storage.delete(key=key)
    assert storage.exists(key=key) is False
    with pytest.raises(MediaFileNotFoundError):
        storage.read(key=key)


def test_storage_backend_selection_and_s3_validation(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setattr(settings, "MEDIA_STORAGE_BACKEND", "local")
    monkeypatch.setattr(settings, "MEDIA_LOCAL_DIR", str(tmp_path))
    backend = get_storage_backend()
    assert isinstance(backend, LocalStorageBackend)

    monkeypatch.setattr(settings, "MEDIA_STORAGE_BACKEND", "s3")
    monkeypatch.setattr(settings, "MEDIA_S3_BUCKET", "test-bucket")
    monkeypatch.setattr(settings, "MEDIA_S3_REGION", "us-east-1")
    s3_backend = get_storage_backend()
    assert isinstance(s3_backend, S3StorageBackend)
    assert s3_backend.bucket == "test-bucket"
    # Cached instance is reused for identical settings
    assert get_storage_backend() is s3_backend

    with pytest.raises(ValueError, match="MEDIA_S3_BUCKET"):
        Settings(
            _env_file=None,  # type: ignore[call-arg]
            SECRET_KEY="super-secret-value",
            PROJECT_NAME="Test",
            DATABASE_URL="postgresql://user:secret@localhost:5432/test",  # type: ignore[arg-type]
            FIRST_SUPERUSER="admin@example.com",
            FIRST_SUPERUSER_PASSWORD="super-secret-password",
            MEDIA_STORAGE_BACKEND="s3",
            MEDIA_S3_BUCKET=None,
        )

    monkeypatch.setattr(settings, "MEDIA_STORAGE_BACKEND", "s3")
    monkeypatch.setattr(settings, "MEDIA_S3_BUCKET", None)
    with pytest.raises(MediaStorageError, match="MEDIA_S3_BUCKET"):
        get_storage_backend()


def test_s3_storage_backend_non_404_errors() -> None:
    class _FailingS3Client(_FakeS3Client):
        def get_object(self, *, Bucket: str, Key: str) -> dict[str, Any]:
            _ = (Bucket, Key)
            raise ClientError(
                {"Error": {"Code": "AccessDenied", "Message": "Forbidden"}},
                "GetObject",
            )

        def head_object(self, *, Bucket: str, Key: str) -> dict[str, Any]:
            _ = (Bucket, Key)
            raise ClientError(
                {"Error": {"Code": "AccessDenied", "Message": "Forbidden"}},
                "HeadObject",
            )

    storage = S3StorageBackend(
        bucket="daycare-media",
        client=_FailingS3Client(),  # type: ignore[arg-type]
    )
    with pytest.raises(MediaStorageError, match="Failed to read media file"):
        storage.read(key="any.txt")
    with pytest.raises(MediaStorageError, match="Failed to check media file"):
        storage.exists(key="any.txt")
