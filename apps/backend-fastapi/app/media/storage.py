import uuid
from collections.abc import Iterator
from functools import lru_cache
from pathlib import Path
from typing import TYPE_CHECKING, Protocol

import boto3
from botocore.exceptions import ClientError

from app.core.config import settings

if TYPE_CHECKING:
    from mypy_boto3_s3 import S3Client

_STREAM_CHUNK_SIZE = 64 * 1024


class MediaStorageError(RuntimeError):
    """Base error for media storage backend operations."""


class MediaFileNotFoundError(MediaStorageError):
    """Raised when a stored media file cannot be found."""


class StorageBackend(Protocol):
    """Interface for storing and retrieving media files."""

    backend_name: str

    def save(self, *, key: str, data: bytes, content_type: str) -> None:
        """Persist file bytes under the given key."""
        ...

    def read(self, *, key: str) -> bytes:
        """Read file bytes for the given key."""
        ...

    def iter_chunks(
        self, *, key: str, chunk_size: int = _STREAM_CHUNK_SIZE
    ) -> Iterator[bytes]:
        """Yield file bytes in chunks for streaming responses."""
        ...

    def delete(self, *, key: str) -> None:
        """Delete the stored file for the given key."""
        ...

    def exists(self, *, key: str) -> bool:
        """Return True if a file exists at the given key."""
        ...

    def get_url(self, *, key: str, media_id: uuid.UUID) -> str:
        """Return a URL to access the stored file."""
        ...


class LocalStorageBackend:
    """Stores media files on the local filesystem."""

    backend_name: str = "local"

    def __init__(
        self,
        *,
        base_dir: str | Path,
        api_v1_str: str = "/api/v1",
        public_base_url: str | None = None,
    ) -> None:
        self.base_dir = Path(base_dir).resolve()
        self.api_v1_str = api_v1_str.rstrip("/")
        self.public_base_url = public_base_url.rstrip("/") if public_base_url else None

    def _resolve_path(self, key: str) -> Path:
        clean_key = key.lstrip("/")
        target = (self.base_dir / clean_key).resolve()
        if not target.is_relative_to(self.base_dir):
            raise ValueError("Invalid storage key")
        return target

    def save(self, *, key: str, data: bytes, content_type: str) -> None:
        _ = content_type
        target = self._resolve_path(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)

    def read(self, *, key: str) -> bytes:
        target = self._resolve_path(key)
        if not target.is_file():
            raise MediaFileNotFoundError(f"Media file not found: {key}")
        return target.read_bytes()

    def iter_chunks(
        self, *, key: str, chunk_size: int = _STREAM_CHUNK_SIZE
    ) -> Iterator[bytes]:
        target = self._resolve_path(key)
        if not target.is_file():
            raise MediaFileNotFoundError(f"Media file not found: {key}")

        def _generator() -> Iterator[bytes]:
            with target.open("rb") as fh:
                while chunk := fh.read(chunk_size):
                    yield chunk

        return _generator()

    def delete(self, *, key: str) -> None:
        target = self._resolve_path(key)
        target.unlink(missing_ok=True)

    def exists(self, *, key: str) -> bool:
        target = self._resolve_path(key)
        return target.is_file()

    def get_url(self, *, key: str, media_id: uuid.UUID) -> str:
        if self.public_base_url:
            return f"{self.public_base_url}/{key.lstrip('/')}"
        return f"{self.api_v1_str}/media/{media_id}/file"


class S3StorageBackend:
    """Stores media files in an S3-compatible object storage bucket."""

    backend_name: str = "s3"

    def __init__(
        self,
        *,
        bucket: str,
        region: str = "us-east-1",
        endpoint_url: str | None = None,
        access_key_id: str | None = None,
        secret_access_key: str | None = None,
        public_url: str | None = None,
        presigned_url_expire_seconds: int = 3600,
        client: S3Client | None = None,
    ) -> None:
        self.bucket = bucket
        self.public_url = public_url.rstrip("/") if public_url else None
        self.presigned_url_expire_seconds = presigned_url_expire_seconds
        if client is not None:
            self.client: S3Client = client
        else:
            self.client = boto3.client(
                "s3",
                region_name=region,
                endpoint_url=endpoint_url,
                aws_access_key_id=access_key_id,
                aws_secret_access_key=secret_access_key,
            )

    def save(self, *, key: str, data: bytes, content_type: str) -> None:
        self.client.put_object(
            Bucket=self.bucket,
            Key=key,
            Body=data,
            ContentType=content_type,
        )

    def read(self, *, key: str) -> bytes:
        try:
            response = self.client.get_object(Bucket=self.bucket, Key=key)
        except ClientError as exc:
            error_code = exc.response.get("Error", {}).get("Code", "")
            if error_code in ("NoSuchKey", "404", "NotFound"):
                raise MediaFileNotFoundError(f"Media file not found: {key}") from exc
            raise MediaStorageError(f"Failed to read media file: {key}") from exc
        return response["Body"].read()

    def iter_chunks(
        self, *, key: str, chunk_size: int = _STREAM_CHUNK_SIZE
    ) -> Iterator[bytes]:
        try:
            response = self.client.get_object(Bucket=self.bucket, Key=key)
        except ClientError as exc:
            error_code = exc.response.get("Error", {}).get("Code", "")
            if error_code in ("NoSuchKey", "404", "NotFound"):
                raise MediaFileNotFoundError(f"Media file not found: {key}") from exc
            raise MediaStorageError(f"Failed to read media file: {key}") from exc
        body = response["Body"]

        def _generator() -> Iterator[bytes]:
            try:
                while chunk := body.read(chunk_size):
                    yield chunk
            finally:
                body.close()

        return _generator()

    def delete(self, *, key: str) -> None:
        self.client.delete_object(Bucket=self.bucket, Key=key)

    def exists(self, *, key: str) -> bool:
        try:
            self.client.head_object(Bucket=self.bucket, Key=key)
            return True
        except ClientError as exc:
            error_code = exc.response.get("Error", {}).get("Code", "")
            if error_code in ("NoSuchKey", "404", "NotFound"):
                return False
            raise MediaStorageError(f"Failed to check media file: {key}") from exc

    def get_url(self, *, key: str, media_id: uuid.UUID) -> str:
        _ = media_id
        if self.public_url:
            return f"{self.public_url}/{key.lstrip('/')}"
        return self.client.generate_presigned_url(
            "get_object",
            Params={"Bucket": self.bucket, "Key": key},
            ExpiresIn=self.presigned_url_expire_seconds,
        )


@lru_cache(maxsize=4)
def _build_local_storage(
    base_dir: str,
    api_v1_str: str,
    public_base_url: str | None,
) -> LocalStorageBackend:
    return LocalStorageBackend(
        base_dir=base_dir,
        api_v1_str=api_v1_str,
        public_base_url=public_base_url,
    )


@lru_cache(maxsize=4)
def _build_s3_storage(
    bucket: str,
    region: str,
    endpoint_url: str | None,
    access_key_id: str | None,
    secret_access_key: str | None,
    public_url: str | None,
    presigned_url_expire_seconds: int,
) -> S3StorageBackend:
    return S3StorageBackend(
        bucket=bucket,
        region=region,
        endpoint_url=endpoint_url,
        access_key_id=access_key_id,
        secret_access_key=secret_access_key,
        public_url=public_url,
        presigned_url_expire_seconds=presigned_url_expire_seconds,
    )


def get_storage_backend() -> StorageBackend:
    """Return a cached media storage backend instance for the current settings."""
    if settings.MEDIA_STORAGE_BACKEND == "s3":
        if not settings.MEDIA_S3_BUCKET:
            raise MediaStorageError(
                'MEDIA_S3_BUCKET must be set when MEDIA_STORAGE_BACKEND is "s3".'
            )
        return _build_s3_storage(
            bucket=settings.MEDIA_S3_BUCKET,
            region=settings.MEDIA_S3_REGION,
            endpoint_url=settings.MEDIA_S3_ENDPOINT_URL,
            access_key_id=settings.MEDIA_S3_ACCESS_KEY_ID,
            secret_access_key=settings.MEDIA_S3_SECRET_ACCESS_KEY,
            public_url=settings.MEDIA_S3_PUBLIC_URL,
            presigned_url_expire_seconds=settings.MEDIA_S3_PRESIGNED_URL_EXPIRE_SECONDS,
        )
    return _build_local_storage(
        base_dir=settings.MEDIA_LOCAL_DIR,
        api_v1_str=settings.API_V1_STR,
        public_base_url=settings.MEDIA_LOCAL_BASE_URL,
    )
