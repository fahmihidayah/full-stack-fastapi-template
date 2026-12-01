import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, Query, Response, UploadFile

from app.core.deps import CurrentUser, SessionDep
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
    data = file.file.read()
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
    current_user: CurrentUser,
    content_type_prefix: Annotated[
        str | None, Query(description="Filter by MIME prefix, e.g. 'image/'")
    ] = None,
    skip: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 100,
) -> MediaListPublic:
    """Retrieve media records."""
    return service.list_media(
        current_user=current_user,
        content_type_prefix=content_type_prefix,
        skip=skip,
        limit=limit,
    )


@router.get("/{id}", response_model=MediaPublic)
def read_media(
    service: MediaServiceDep,
    current_user: CurrentUser,
    id: uuid.UUID,
) -> MediaPublic:
    """Get media metadata by ID."""
    return service.get_media(media_id=id, current_user=current_user)


@router.get("/{id}/file")
def download_media_file(
    service: MediaServiceDep,
    current_user: CurrentUser,
    id: uuid.UUID,
) -> Response:
    """Download the raw stored file bytes for a media record."""
    media, data = service.get_media_content(media_id=id, current_user=current_user)
    safe_filename = media.filename.replace('"', "")
    return Response(
        content=data,
        media_type=media.content_type,
        headers={
            "Content-Disposition": f'inline; filename="{safe_filename}"',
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
