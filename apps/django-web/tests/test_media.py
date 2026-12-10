from io import BytesIO
import json

import pytest
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image

from apps.media.models import Media
from apps.media.storage import LocalStorageBackend, S3StorageBackend

User = get_user_model()


def _make_png_bytes(size=(32, 24), color=(10, 120, 220)) -> bytes:
    buf = BytesIO()
    Image.new("RGB", size, color).save(buf, format="PNG")
    return buf.getvalue()


def test_local_storage_path_traversal_blocked(tmp_path):
    storage = LocalStorageBackend(base_dir=tmp_path)
    with pytest.raises(ValueError, match="Invalid storage key"):
        storage.save(key="../escape.txt", data=b"nope", content_type="text/plain")


def test_s3_storage_backend_with_mock_client():
    stored = {}

    class FakeBody:
        def __init__(self, data: bytes):
            self._buf = BytesIO(data)

        def read(self, n=-1):
            return self._buf.read(n)

        def close(self):
            self._buf.close()

    class FakeS3Client:
        def put_object(self, Bucket, Key, Body, ContentType):
            stored[(Bucket, Key)] = (Body, ContentType)

        def get_object(self, Bucket, Key):
            return {"Body": FakeBody(stored[(Bucket, Key)][0])}

        def head_object(self, Bucket, Key):
            if (Bucket, Key) not in stored:
                raise KeyError(Key)

        def delete_object(self, Bucket, Key):
            stored.pop((Bucket, Key), None)

        def generate_presigned_url(self, op, Params, ExpiresIn):
            return f"https://s3.example/{Params['Bucket']}/{Params['Key']}?exp={ExpiresIn}"

    s3 = S3StorageBackend(bucket="demo-bucket", client=FakeS3Client())
    s3.save(key="2026/12/a.png", data=b"abc", content_type="image/png")
    assert s3.exists(key="2026/12/a.png")
    assert s3.read(key="2026/12/a.png") == b"abc"
    assert "demo-bucket/2026/12/a.png" in s3.get_url(
        key="2026/12/a.png", media_id="00000000-0000-0000-0000-000000000000"
    )
    s3.delete(key="2026/12/a.png")


@pytest.mark.django_db
def test_media_upload_download_webp_and_permissions(client, settings, tmp_path):
    settings.MEDIA_STORAGE_BACKEND = "local"
    settings.MEDIA_LOCAL_DIR = str(tmp_path)
    settings.MEDIA_AUTO_CONVERT_IMAGES_TO_WEBP = False

    alice = User.objects.create_user(
        email="alice@example.com", password="secretpassword123"
    )
    bob = User.objects.create_user(
        email="bob@example.com", password="secretpassword123"
    )

    client.force_login(alice)
    png_bytes = _make_png_bytes((40, 20))
    upload = SimpleUploadedFile("sample.png", png_bytes, content_type="image/png")
    resp = client.post(
        "/api/v1/media/",
        data={"file": upload, "alt_text": "Sample banner"},
    )
    assert resp.status_code == 200
    payload = resp.json()
    media_id = payload["id"]
    assert payload["filename"] == "sample.png"
    assert payload["width"] == 40
    assert payload["height"] == 20
    assert payload["content_type"] == "image/png"
    assert payload["alt_text"] == "Sample banner"

    # Download streams raw bytes inline
    dl = client.get(f"/api/v1/media/{media_id}/file/")
    assert dl.status_code == 200
    assert dl["X-Content-Type-Options"] == "nosniff"
    assert dl["Content-Disposition"].startswith("inline;")
    assert b"".join(dl.streaming_content) == png_bytes

    # Convert existing image to WebP
    conv = client.post(
        f"/api/v1/media/{media_id}/convert-webp/",
        data=json.dumps({"quality": 85, "lossless": False}),
        content_type="application/json",
    )
    assert conv.status_code == 200
    conv_data = conv.json()
    assert conv_data["content_type"] == "image/webp"
    assert conv_data["filename"] == "sample.webp"
    assert conv_data["width"] == 40
    assert conv_data["height"] == 20

    # Bob cannot PATCH or DELETE Alice's media
    client.force_login(bob)
    assert (
        client.patch(
            f"/api/v1/media/{media_id}/",
            data=json.dumps({"alt_text": "Hijacked"}),
            content_type="application/json",
        ).status_code
        == 403
    )
    assert client.delete(f"/api/v1/media/{media_id}/").status_code == 403

    # Unsafe SVG file must be served as attachment
    svg_upload = SimpleUploadedFile(
        "icon.svg", b"<svg></svg>", content_type="image/svg+xml"
    )
    svg_resp = client.post("/api/v1/media/", data={"file": svg_upload})
    assert svg_resp.status_code == 200
    svg_dl = client.get(f"/api/v1/media/{svg_resp.json()['id']}/file/")
    assert svg_dl["Content-Disposition"].startswith("attachment;")

    # Alice updates and deletes her media
    client.force_login(alice)
    patch_resp = client.patch(
        f"/api/v1/media/{media_id}/",
        data=json.dumps({"filename": "renamed.webp", "alt_text": "Updated alt"}),
        content_type="application/json",
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["filename"] == "renamed.webp"

    storage_key = Media.objects.get(id=media_id).storage_key
    del_resp = client.delete(f"/api/v1/media/{media_id}/")
    assert del_resp.status_code == 200
    assert not Media.objects.filter(id=media_id).exists()
    assert not (tmp_path / storage_key).exists()
