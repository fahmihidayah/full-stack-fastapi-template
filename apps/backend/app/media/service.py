import mimetypes
import re
import uuid
from datetime import UTC, datetime
from pathlib import Path

from fastapi import HTTPException, status

from app.core.config import settings
from app.media.image import (
    ImageConversionError,
    convert_image_to_webp,
    get_image_dimensions,
)
from app.media.model import Media, MediaListPublic, MediaPublic, MediaUpdate
from app.media.repository import MediaRepository
from app.media.storage import MediaFileNotFoundError, StorageBackend
from app.user.model import User

_SAFE_EXT_RE = re.compile(r"^\.[a-z0-9]{1,16}$")


def _sanitize_filename(filename: str | None) -> str:
    """Strip path components and ensure a non-empty filename within length limits."""
    name = Path(filename or "upload").name.strip()
    if not name or name in {".", ".."}:
        name = "upload"
    return name[:255]


def _with_webp_extension(filename: str) -> str:
    """Return filename with a .webp extension."""
    stem = Path(filename).stem or "image"
    return f"{stem[:250]}.webp"


def _build_storage_key(filename: str, content_type: str) -> str:
    """Generate a date-partitioned unique storage key."""
    suffix = Path(filename).suffix.lower()
    if not _SAFE_EXT_RE.match(suffix):
        guessed = mimetypes.guess_extension(content_type) or ""
        suffix = guessed.lower() if _SAFE_EXT_RE.match(guessed.lower()) else ""
    now = datetime.now(UTC)
    return f"{now:%Y/%m}/{uuid.uuid4().hex}{suffix}"


class MediaService:
    """Business logic for media uploads, storage, and WebP conversion."""

    def __init__(self, *, repo: MediaRepository, storage: StorageBackend) -> None:
        self.repo = repo
        self.storage = storage

    def _to_public(self, media: Media) -> MediaPublic:
        url = self.storage.get_url(key=media.storage_key, media_id=media.id)
        return MediaPublic.model_validate(media, update={"url": url})

    def _get_authorized_media(
        self, *, media_id: uuid.UUID, current_user: User
    ) -> Media:
        media = self.repo.get_by_id(media_id)
        if not media:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Media not found"
            )
        if not current_user.is_superuser and media.owner_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN, detail="Not enough permissions"
            )
        return media

    def list_media(
        self,
        *,
        current_user: User,
        content_type_prefix: str | None = None,
        skip: int = 0,
        limit: int = 100,
    ) -> MediaListPublic:
        """List media visible to the current user."""
        owner_id = None if current_user.is_superuser else current_user.id
        items, count = self.repo.list_media(
            owner_id=owner_id,
            content_type_prefix=content_type_prefix,
            skip=skip,
            limit=limit,
        )
        return MediaListPublic(
            data=[self._to_public(item) for item in items],
            count=count,
        )

    def get_media(self, *, media_id: uuid.UUID, current_user: User) -> MediaPublic:
        """Get a single media record by ID."""
        media = self._get_authorized_media(media_id=media_id, current_user=current_user)
        return self._to_public(media)

    def get_media_content(
        self, *, media_id: uuid.UUID, current_user: User
    ) -> tuple[Media, bytes]:
        """Read raw bytes of an authorized media record from storage."""
        media = self._get_authorized_media(media_id=media_id, current_user=current_user)
        try:
            data = self.storage.read(key=media.storage_key)
        except MediaFileNotFoundError:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Stored media file not found",
            )
        return media, data

    def upload_media(
        self,
        *,
        filename: str | None,
        content_type: str | None,
        data: bytes,
        current_user: User,
        alt_text: str | None = None,
        convert_to_webp: bool | None = None,
        webp_quality: int | None = None,
        lossless: bool = False,
    ) -> MediaPublic:
        """Store an uploaded file (optionally converting images to WebP) and save metadata."""
        if not data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded file is empty",
            )

        max_bytes = settings.MEDIA_MAX_FILE_SIZE_MB * 1024 * 1024
        if len(data) > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail=f"File exceeds maximum size of {settings.MEDIA_MAX_FILE_SIZE_MB} MB",
            )

        original_filename = _sanitize_filename(filename)
        stored_filename = original_filename
        resolved_content_type = (
            content_type
            or mimetypes.guess_type(original_filename)[0]
            or "application/octet-stream"
        )
        file_bytes = data
        dimensions = get_image_dimensions(data)
        width: int | None = dimensions[0] if dimensions else None
        height: int | None = dimensions[1] if dimensions else None

        should_convert = (
            settings.MEDIA_AUTO_CONVERT_IMAGES_TO_WEBP
            if convert_to_webp is None
            else convert_to_webp
        )
        if should_convert:
            if dimensions is None:
                if convert_to_webp is True:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Only valid image files can be converted to WebP",
                    )
            else:
                quality = (
                    settings.MEDIA_WEBP_QUALITY
                    if webp_quality is None
                    else webp_quality
                )
                try:
                    converted = convert_image_to_webp(
                        data, quality=quality, lossless=lossless
                    )
                except ImageConversionError as exc:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=str(exc),
                    )
                file_bytes = converted.data
                width = converted.width
                height = converted.height
                resolved_content_type = converted.content_type
                stored_filename = _with_webp_extension(original_filename)

        storage_key = _build_storage_key(stored_filename, resolved_content_type)
        self.storage.save(
            key=storage_key,
            data=file_bytes,
            content_type=resolved_content_type,
        )

        media = Media(
            filename=stored_filename,
            original_filename=original_filename,
            content_type=resolved_content_type,
            size=len(file_bytes),
            storage_backend=self.storage.backend_name,
            storage_key=storage_key,
            width=width,
            height=height,
            alt_text=alt_text,
            owner_id=current_user.id,
        )
        try:
            created = self.repo.create(media=media)
        except Exception:
            self.storage.delete(key=storage_key)
            raise
        return self._to_public(created)

    def convert_media_to_webp(
        self,
        *,
        media_id: uuid.UUID,
        current_user: User,
        quality: int | None = None,
        lossless: bool = False,
    ) -> MediaPublic:
        """Convert an existing stored image media record to WebP."""
        media = self._get_authorized_media(media_id=media_id, current_user=current_user)
        try:
            raw_bytes = self.storage.read(key=media.storage_key)
        except MediaFileNotFoundError:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Stored media file not found",
            )

        resolved_quality = settings.MEDIA_WEBP_QUALITY if quality is None else quality
        try:
            converted = convert_image_to_webp(
                raw_bytes, quality=resolved_quality, lossless=lossless
            )
        except ImageConversionError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=str(exc),
            )

        new_filename = _with_webp_extension(media.filename)
        new_key = _build_storage_key(new_filename, converted.content_type)
        old_key = media.storage_key

        self.storage.save(
            key=new_key,
            data=converted.data,
            content_type=converted.content_type,
        )

        media.filename = new_filename
        media.content_type = converted.content_type
        media.size = len(converted.data)
        media.storage_backend = self.storage.backend_name
        media.storage_key = new_key
        media.width = converted.width
        media.height = converted.height

        try:
            updated = self.repo.save(db_media=media)
        except Exception:
            self.storage.delete(key=new_key)
            raise

        if old_key != new_key:
            self.storage.delete(key=old_key)

        return self._to_public(updated)

    def update_media(
        self,
        *,
        media_id: uuid.UUID,
        media_in: MediaUpdate,
        current_user: User,
    ) -> MediaPublic:
        """Update metadata of an existing media record."""
        media = self._get_authorized_media(media_id=media_id, current_user=current_user)
        if media_in.filename is not None:
            media_in = media_in.model_copy(
                update={"filename": _sanitize_filename(media_in.filename)}
            )
        updated = self.repo.update(db_media=media, media_in=media_in)
        return self._to_public(updated)

    def delete_media(self, *, media_id: uuid.UUID, current_user: User) -> None:
        """Delete a media record and its stored file."""
        media = self._get_authorized_media(media_id=media_id, current_user=current_user)
        storage_key = media.storage_key
        self.repo.delete(db_media=media)
        self.storage.delete(key=storage_key)
