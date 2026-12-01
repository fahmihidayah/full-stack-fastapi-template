import uuid
from io import BytesIO
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.core.config import settings
from app.main import app
from app.media.controller import get_storage_backend
from app.media.storage import LocalStorageBackend


def _make_png_bytes(size: tuple[int, int] = (24, 16)) -> bytes:
    buf = BytesIO()
    Image.new("RGB", size, (200, 100, 50)).save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture
def local_media_storage(tmp_path: Path) -> LocalStorageBackend:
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

    # Public GET endpoints work without authentication
    public_get_resp = client.get(f"{settings.API_V1_STR}/media/{media_id}")
    assert public_get_resp.status_code == 200
    assert public_get_resp.json()["id"] == media_id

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

    # List filtered by image/ without authentication
    list_resp = client.get(f"{settings.API_V1_STR}/media/?content_type_prefix=image/")
    assert list_resp.status_code == 200
    assert list_resp.json()["count"] >= 1

    # Delete removes DB row and stored file
    del_resp = client.delete(
        f"{settings.API_V1_STR}/media/{media_id}",
        headers=superuser_token_headers,
    )
    assert del_resp.status_code == 200
    assert not local_media_storage.exists(key=media["storage_key"])

    not_found_resp = client.get(f"{settings.API_V1_STR}/media/{uuid.uuid4()}")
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
