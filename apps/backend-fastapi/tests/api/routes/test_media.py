import uuid
from collections.abc import Generator
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlmodel import Session

from app.core.config import settings
from app.core.exceptions import BadRequestError
from app.main import app
from app.media.image import ImageConversionError
from app.media.repository import MediaRepository
from app.media.service import MediaService
from app.media.storage import LocalStorageBackend, get_storage_backend
from app.user.repository import UserRepository


def _make_png_bytes(size: tuple[int, int] = (24, 16)) -> bytes:
    buf = BytesIO()
    Image.new("RGB", size, (200, 100, 50)).save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture
def local_media_storage(tmp_path: Path) -> Generator[LocalStorageBackend]:
    backend = LocalStorageBackend(base_dir=tmp_path, api_v1_str=settings.API_V1_STR)
    app.dependency_overrides[get_storage_backend] = lambda: backend
    try:
        yield backend
    finally:
        app.dependency_overrides.pop(get_storage_backend, None)


def test_upload_and_download_file(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    local_media_storage: LocalStorageBackend,
) -> None:
    response = client.post(
        f"{settings.API_V1_STR}/media/",
        headers=superuser_token_headers,
        files={"file": ("document.txt", b"hello daycare", "text/plain")},
        data={"alt_text": "Welcome note"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["filename"] == "document.txt"
    assert body["original_filename"] == "document.txt"
    assert body["content_type"] == "text/plain"
    assert body["size"] == len(b"hello daycare")
    assert body["storage_backend"] == "local"
    assert body["width"] is None
    assert body["height"] is None
    assert body["alt_text"] == "Welcome note"
    assert local_media_storage.exists(key=body["storage_key"])

    file_resp = client.get(f"{settings.API_V1_STR}/media/{body['id']}/file")
    assert file_resp.status_code == 200
    assert file_resp.content == b"hello daycare"
    assert file_resp.headers["content-type"].startswith("text/plain")
    assert file_resp.headers["x-content-type-options"] == "nosniff"
    assert file_resp.headers["content-disposition"].startswith("inline;")


def test_download_unsafe_mime_forces_attachment_and_nosniff(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    local_media_storage: LocalStorageBackend,
) -> None:
    _ = local_media_storage
    upload_resp = client.post(
        f"{settings.API_V1_STR}/media/",
        headers=superuser_token_headers,
        files={"file": ("payload.html", b"<script>alert(1)</script>", "text/html")},
    )
    assert upload_resp.status_code == 200
    media_id = upload_resp.json()["id"]

    file_resp = client.get(f"{settings.API_V1_STR}/media/{media_id}/file")
    assert file_resp.status_code == 200
    assert file_resp.headers["x-content-type-options"] == "nosniff"
    assert file_resp.headers["content-disposition"].startswith("attachment;")


def test_upload_image_with_convert_to_webp(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    local_media_storage: LocalStorageBackend,
) -> None:
    png_bytes = _make_png_bytes((48, 32))
    response = client.post(
        f"{settings.API_V1_STR}/media/",
        headers=superuser_token_headers,
        files={"file": ("avatar.png", png_bytes, "image/png")},
        data={"convert_to_webp": "true", "webp_quality": "85"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["filename"] == "avatar.webp"
    assert body["original_filename"] == "avatar.png"
    assert body["content_type"] == "image/webp"
    assert body["width"] == 48
    assert body["height"] == 32
    assert local_media_storage.exists(key=body["storage_key"])

    stored = local_media_storage.read(key=body["storage_key"])
    with Image.open(BytesIO(stored)) as img:
        assert img.format == "WEBP"
        assert img.size == (48, 32)


def test_convert_existing_media_to_webp(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    local_media_storage: LocalStorageBackend,
) -> None:
    png_bytes = _make_png_bytes((20, 10))
    upload_resp = client.post(
        f"{settings.API_V1_STR}/media/",
        headers=superuser_token_headers,
        files={"file": ("banner.png", png_bytes, "image/png")},
    )
    assert upload_resp.status_code == 200
    uploaded = upload_resp.json()
    old_key = uploaded["storage_key"]
    assert uploaded["content_type"] == "image/png"
    assert uploaded["width"] == 20
    assert uploaded["height"] == 10

    convert_resp = client.post(
        f"{settings.API_V1_STR}/media/{uploaded['id']}/convert-webp",
        headers=superuser_token_headers,
        json={"quality": 90, "lossless": False},
    )
    assert convert_resp.status_code == 200
    converted = convert_resp.json()
    assert converted["filename"] == "banner.webp"
    assert converted["content_type"] == "image/webp"
    assert converted["storage_key"] != old_key
    assert not local_media_storage.exists(key=old_key)
    assert local_media_storage.exists(key=converted["storage_key"])


def test_media_list_update_permissions_and_delete(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    normal_user_token_headers: dict[str, str],
    local_media_storage: LocalStorageBackend,
) -> None:
    upload_resp = client.post(
        f"{settings.API_V1_STR}/media/",
        headers=superuser_token_headers,
        files={"file": ("photo.png", _make_png_bytes(), "image/png")},
    )
    assert upload_resp.status_code == 200
    media = upload_resp.json()
    media_id = media["id"]

    # Metadata GET endpoints require authentication (raw /file download remains public)
    assert client.get(f"{settings.API_V1_STR}/media/{media_id}").status_code == 401
    auth_get_resp = client.get(
        f"{settings.API_V1_STR}/media/{media_id}",
        headers=superuser_token_headers,
    )
    assert auth_get_resp.status_code == 200
    assert auth_get_resp.json()["id"] == media_id

    # Normal user cannot mutate another user's media
    forbidden_resp = client.patch(
        f"{settings.API_V1_STR}/media/{media_id}",
        headers=normal_user_token_headers,
        json={"alt_text": "Unauthorized"},
    )
    assert forbidden_resp.status_code == 403

    # Update metadata
    patch_resp = client.patch(
        f"{settings.API_V1_STR}/media/{media_id}",
        headers=superuser_token_headers,
        json={"filename": "renamed.png", "alt_text": "Updated alt"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["filename"] == "renamed.png"
    assert patch_resp.json()["alt_text"] == "Updated alt"

    # List filtered by image/ requires authentication
    assert (
        client.get(f"{settings.API_V1_STR}/media/?content_type_prefix=image/").status_code
        == 401
    )
    list_resp = client.get(
        f"{settings.API_V1_STR}/media/?content_type_prefix=image/",
        headers=superuser_token_headers,
    )
    assert list_resp.status_code == 200
    assert list_resp.json()["count"] >= 1

    # Delete removes DB row and stored file
    del_resp = client.delete(
        f"{settings.API_V1_STR}/media/{media_id}",
        headers=superuser_token_headers,
    )
    assert del_resp.status_code == 200
    assert not local_media_storage.exists(key=media["storage_key"])

    not_found_resp = client.get(
        f"{settings.API_V1_STR}/media/{uuid.uuid4()}",
        headers=superuser_token_headers,
    )
    assert not_found_resp.status_code == 404


def test_upload_validation_errors(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    local_media_storage: LocalStorageBackend,
) -> None:
    _ = local_media_storage
    empty_resp = client.post(
        f"{settings.API_V1_STR}/media/",
        headers=superuser_token_headers,
        files={"file": ("empty.txt", b"", "text/plain")},
    )
    assert empty_resp.status_code == 400

    non_image_webp_resp = client.post(
        f"{settings.API_V1_STR}/media/",
        headers=superuser_token_headers,
        files={"file": ("notes.txt", b"hello", "text/plain")},
        data={"convert_to_webp": "true"},
    )
    assert non_image_webp_resp.status_code == 400


def test_upload_file_exceeds_max_size(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    local_media_storage: LocalStorageBackend,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _ = local_media_storage
    monkeypatch.setattr(settings, "MEDIA_MAX_FILE_SIZE_MB", 1)
    oversized = b"x" * (1024 * 1024 + 1)
    resp = client.post(
        f"{settings.API_V1_STR}/media/",
        headers=superuser_token_headers,
        files={"file": ("large.bin", oversized, "application/octet-stream")},
    )
    assert resp.status_code == 413


def test_upload_auto_convert_to_webp_and_opt_out(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    local_media_storage: LocalStorageBackend,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _ = local_media_storage
    monkeypatch.setattr(settings, "MEDIA_AUTO_CONVERT_IMAGES_TO_WEBP", True)
    png_bytes = _make_png_bytes((16, 16))

    auto_resp = client.post(
        f"{settings.API_V1_STR}/media/",
        headers=superuser_token_headers,
        files={"file": ("auto.png", png_bytes, "image/png")},
    )
    assert auto_resp.status_code == 200
    assert auto_resp.json()["content_type"] == "image/webp"
    assert auto_resp.json()["filename"] == "auto.webp"

    opt_out_resp = client.post(
        f"{settings.API_V1_STR}/media/",
        headers=superuser_token_headers,
        files={"file": ("keep.png", png_bytes, "image/png")},
        data={"convert_to_webp": "false"},
    )
    assert opt_out_resp.status_code == 200
    assert opt_out_resp.json()["content_type"] == "image/png"
    assert opt_out_resp.json()["filename"] == "keep.png"


def test_convert_non_image_media_to_webp_fails(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    local_media_storage: LocalStorageBackend,
) -> None:
    _ = local_media_storage
    upload_resp = client.post(
        f"{settings.API_V1_STR}/media/",
        headers=superuser_token_headers,
        files={"file": ("readme.txt", b"just text", "text/plain")},
    )
    assert upload_resp.status_code == 200
    media_id = upload_resp.json()["id"]

    convert_resp = client.post(
        f"{settings.API_V1_STR}/media/{media_id}/convert-webp",
        headers=superuser_token_headers,
    )
    assert convert_resp.status_code == 400


def test_missing_stored_file_returns_404(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    local_media_storage: LocalStorageBackend,
) -> None:
    upload_resp = client.post(
        f"{settings.API_V1_STR}/media/",
        headers=superuser_token_headers,
        files={"file": ("vanish.png", _make_png_bytes(), "image/png")},
    )
    assert upload_resp.status_code == 200
    media = upload_resp.json()
    local_media_storage.delete(key=media["storage_key"])

    download_resp = client.get(f"{settings.API_V1_STR}/media/{media['id']}/file")
    assert download_resp.status_code == 404
    assert download_resp.json()["detail"] == "Stored media file not found"

    convert_resp = client.post(
        f"{settings.API_V1_STR}/media/{media['id']}/convert-webp",
        headers=superuser_token_headers,
    )
    assert convert_resp.status_code == 404
    assert convert_resp.json()["detail"] == "Stored media file not found"


def test_media_permissions_owner_and_unauthenticated(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    normal_user_token_headers: dict[str, str],
    local_media_storage: LocalStorageBackend,
) -> None:
    # Unauthenticated write requests are rejected
    unauth_upload = client.post(
        f"{settings.API_V1_STR}/media/",
        files={"file": ("unauth.txt", b"nope", "text/plain")},
    )
    assert unauth_upload.status_code == 401

    random_id = uuid.uuid4()
    assert (
        client.patch(
            f"{settings.API_V1_STR}/media/{random_id}", json={"alt_text": "x"}
        ).status_code
        == 401
    )
    assert (
        client.post(f"{settings.API_V1_STR}/media/{random_id}/convert-webp").status_code
        == 401
    )
    assert client.delete(f"{settings.API_V1_STR}/media/{random_id}").status_code == 401

    # Superuser uploads media; normal user cannot convert or delete it
    su_upload = client.post(
        f"{settings.API_V1_STR}/media/",
        headers=superuser_token_headers,
        files={"file": ("admin.png", _make_png_bytes(), "image/png")},
    )
    assert su_upload.status_code == 200
    su_media_id = su_upload.json()["id"]

    assert (
        client.post(
            f"{settings.API_V1_STR}/media/{su_media_id}/convert-webp",
            headers=normal_user_token_headers,
        ).status_code
        == 403
    )
    assert (
        client.delete(
            f"{settings.API_V1_STR}/media/{su_media_id}",
            headers=normal_user_token_headers,
        ).status_code
        == 403
    )

    # Normal user can upload, update, convert (default body), and delete their own media
    own_upload = client.post(
        f"{settings.API_V1_STR}/media/",
        headers=normal_user_token_headers,
        files={"file": ("mine.png", _make_png_bytes(), "image/png")},
    )
    assert own_upload.status_code == 200
    own_id = own_upload.json()["id"]

    own_patch = client.patch(
        f"{settings.API_V1_STR}/media/{own_id}",
        headers=normal_user_token_headers,
        json={"alt_text": "My photo"},
    )
    assert own_patch.status_code == 200
    assert own_patch.json()["alt_text"] == "My photo"

    own_convert = client.post(
        f"{settings.API_V1_STR}/media/{own_id}/convert-webp",
        headers=normal_user_token_headers,
    )
    assert own_convert.status_code == 200
    converted_key = own_convert.json()["storage_key"]
    assert local_media_storage.exists(key=converted_key)

    own_delete = client.delete(
        f"{settings.API_V1_STR}/media/{own_id}",
        headers=normal_user_token_headers,
    )
    assert own_delete.status_code == 200
    assert not local_media_storage.exists(key=converted_key)


def test_media_not_found_endpoints(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    local_media_storage: LocalStorageBackend,
) -> None:
    _ = local_media_storage
    missing_id = uuid.uuid4()
    assert (
        client.get(f"{settings.API_V1_STR}/media/{missing_id}/file").status_code == 404
    )
    assert (
        client.patch(
            f"{settings.API_V1_STR}/media/{missing_id}",
            headers=superuser_token_headers,
            json={"alt_text": "x"},
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"{settings.API_V1_STR}/media/{missing_id}/convert-webp",
            headers=superuser_token_headers,
        ).status_code
        == 404
    )
    assert (
        client.delete(
            f"{settings.API_V1_STR}/media/{missing_id}",
            headers=superuser_token_headers,
        ).status_code
        == 404
    )


def test_upload_sanitizes_filename_and_guesses_extension(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    local_media_storage: LocalStorageBackend,
) -> None:
    _ = local_media_storage
    resp = client.post(
        f"{settings.API_V1_STR}/media/",
        headers=superuser_token_headers,
        files={"file": ("..", b"plain content", "text/plain")},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["filename"] == "upload"
    assert body["storage_key"].endswith(".txt")


def test_upload_conversion_error_and_storage_rollback(
    db: Session,
    tmp_path: Path,
) -> None:
    storage = LocalStorageBackend(base_dir=tmp_path, api_v1_str=settings.API_V1_STR)
    repo = MediaRepository(db)
    service = MediaService(repo=repo, storage=storage)
    superuser = UserRepository(db).get_by_email(settings.FIRST_SUPERUSER)
    assert superuser is not None

    # ImageConversionError during upload raises BadRequestError (400)
    with patch(
        "app.media.service.convert_image_to_webp",
        side_effect=ImageConversionError("corrupt"),
    ):
        with pytest.raises(BadRequestError) as exc_info:
            service.upload_media(
                filename="bad.png",
                content_type="image/png",
                data=_make_png_bytes(),
                current_user=superuser,
                convert_to_webp=True,
            )
        assert exc_info.value.status_code == 400

    # Storage file is cleaned up if DB create fails
    with patch.object(repo, "create", side_effect=RuntimeError("db failure")):
        with pytest.raises(RuntimeError, match="db failure"):
            service.upload_media(
                filename="orphan.txt",
                content_type="text/plain",
                data=b"orphan",
                current_user=superuser,
            )
    assert [p for p in tmp_path.rglob("*") if p.is_file()] == []

    # New WebP file is cleaned up and original file preserved if DB save fails on convert
    created = service.upload_media(
        filename="keep.png",
        content_type="image/png",
        data=_make_png_bytes(),
        current_user=superuser,
    )
    assert storage.exists(key=created.storage_key)

    with patch.object(repo, "save", side_effect=RuntimeError("save failure")):
        with pytest.raises(RuntimeError, match="save failure"):
            service.convert_media_to_webp(
                media_id=created.id,
                current_user=superuser,
            )

    remaining_files = [p for p in tmp_path.rglob("*") if p.is_file()]
    assert len(remaining_files) == 1
    assert storage.exists(key=created.storage_key)

    # Repository list_media supports filtering by owner_id
    items, count = repo.list_media(owner_id=superuser.id)
    assert count >= 1
    assert all(item.owner_id == superuser.id for item in items)
