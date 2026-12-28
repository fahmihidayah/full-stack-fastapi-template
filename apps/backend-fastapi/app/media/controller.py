import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile
from fastapi.responses import StreamingResponse

from app.core.config import settings
from app.core.deps import CurrentUser, LimitParam, SessionDep, SkipParam
from app.core.exceptions import PayloadTooLargeError
from app.core.schemas import Message
from app.media.model import (
    MediaConvertWebpRequest,
    MediaListPublic,
    MediaPublic,
    MediaUpdate,
)
from app.media.repository import MediaRepository
from app.media.service import MediaService
from app.media.storage import StorageBackend, get_storage_backend

router = APIRouter(prefix="/media", tags=["media"])

_UPLOAD_CHUNK_SIZE = 64 * 1024
_UNSAFE_INLINE_MIME_TYPES = frozenset(
    {
        "text/html",
        "application/xhtml+xml",
        "image/svg+xml",
        "application/javascript",
        "text/javascript",
        "application/xml",
        "text/xml",
    }
)


def _read_upload_bounded(file: UploadFile, max_bytes: int) -> bytes:
    """Read an uploaded file in chunks, rejecting payloads larger than max_bytes."""
    chunks: list[bytes] = []
    total = 0
    while chunk := file.file.read(_UPLOAD_CHUNK_SIZE):
        total += len(chunk)
        if total > max_bytes:
            raise PayloadTooLargeError(
                f"File exceeds maximum size of {settings.MEDIA_MAX_FILE_SIZE_MB} MB"
            )
        chunks.append(chunk)
    return b"".join(chunks)


def _sanitize_header_filename(filename: str) -> str:
    """Strip quotes and CR/LF characters before placing filename in HTTP headers."""
    return filename.replace('"', "").replace("\r", "").replace("\n", "")


StorageBackendDep = Annotated[StorageBackend, Depends(get_storage_backend)]


def get_media_service(
    session: SessionDep,
    storage: StorageBackendDep,
) -> MediaService:
    """Build MediaService with its repository and configured storage backend."""
    return MediaService(repo=MediaRepository(session), storage=storage)


MediaServiceDep = Annotated[MediaService, Depends(get_media_service)]


@router.post("/", response_model=MediaPublic)
def upload_media(
    *,
    service: MediaServiceDep,
    current_user: CurrentUser,
    file: Annotated[UploadFile, File(description="File or image to upload")],
    alt_text: Annotated[str | None, Form(max_length=255)] = None,
    convert_to_webp: Annotated[bool | None, Form()] = None,
    webp_quality: Annotated[int | None, Form(ge=1, le=100)] = None,
    lossless: Annotated[bool, Form()] = False,
) -> MediaPublic:
    """Upload a file or image to the configured storage backend."""
    max_bytes = settings.MEDIA_MAX_FILE_SIZE_MB * 1024 * 1024
    data = _read_upload_bounded(file, max_bytes=max_bytes)
    return service.upload_media(
        filename=file.filename,
        content_type=file.content_type,
        data=data,
        current_user=current_user,
        alt_text=alt_text,
        convert_to_webp=convert_to_webp,
        webp_quality=webp_quality,
        lossless=lossless,
    )


@router.get("/", response_model=MediaListPublic)
def read_media_list(
    service: MediaServiceDep,
    _current_user: CurrentUser,
    content_type_prefix: Annotated[
        str | None, Query(description="Filter by MIME prefix, e.g. 'image/'")
    ] = None,
    skip: SkipParam = 0,
    limit: LimitParam = 100,
) -> MediaListPublic:
    """Retrieve media records."""
    return service.list_media(
        content_type_prefix=content_type_prefix,
        skip=skip,
        limit=limit,
    )


@router.get("/{id}", response_model=MediaPublic)
def read_media(
    service: MediaServiceDep,
    _current_user: CurrentUser,
    id: uuid.UUID,
) -> MediaPublic:
    """Get media metadata by ID."""
    return service.get_media(media_id=id)


@router.get("/{id}/file")
def download_media_file(
    service: MediaServiceDep,
    id: uuid.UUID,
) -> StreamingResponse:
    """Stream the raw stored file bytes for a media record."""
    media, chunks = service.stream_media_content(media_id=id)
    safe_filename = _sanitize_header_filename(media.filename)
    base_mime = media.content_type.split(";", 1)[0].strip().lower()
    disposition = "attachment" if base_mime in _UNSAFE_INLINE_MIME_TYPES else "inline"
    return StreamingResponse(
        content=chunks,
        media_type=media.content_type,
        headers={
            "Content-Disposition": f'{disposition}; filename="{safe_filename}"',
            "Content-Length": str(media.size),
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.patch("/{id}", response_model=MediaPublic)
def update_media(
    *,
    service: MediaServiceDep,
    current_user: CurrentUser,
    id: uuid.UUID,
    media_in: MediaUpdate,
) -> MediaPublic:
    """Update media metadata."""
    return service.update_media(
        media_id=id, media_in=media_in, current_user=current_user
    )


@router.post("/{id}/convert-webp", response_model=MediaPublic)
def convert_media_to_webp(
    *,
    service: MediaServiceDep,
    current_user: CurrentUser,
    id: uuid.UUID,
    body: MediaConvertWebpRequest | None = None,
) -> MediaPublic:
    """Convert an existing stored image media record to WebP format."""
    options = body or MediaConvertWebpRequest()
    return service.convert_media_to_webp(
        media_id=id,
        current_user=current_user,
        quality=options.quality,
        lossless=options.lossless,
    )


@router.delete("/{id}")
def delete_media(
    service: MediaServiceDep,
    current_user: CurrentUser,
    id: uuid.UUID,
) -> Message:
    """Delete a media record and its stored file."""
    service.delete_media(media_id=id, current_user=current_user)
    return Message(message="Media deleted successfully")
