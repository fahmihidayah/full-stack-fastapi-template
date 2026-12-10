import json

import pytest
from django.contrib.auth import get_user_model

from apps.categories.models import Category
from apps.posts.content import plain_text_to_lexical
from apps.posts.models import Post

User = get_user_model()


@pytest.mark.django_db
def test_category_crud_api_superuser_and_permissions(client):
    superuser = User.objects.create_superuser(
        email="admin@example.com", password="secretpassword123"
    )
    regular_user = User.objects.create_user(
        email="user@example.com", password="secretpassword123"
    )

    # Unauthenticated rejected
    resp = client.get("/api/v1/categories/")
    assert resp.status_code == 401

    # Regular user cannot create
    client.force_login(regular_user)
    resp = client.post(
        "/api/v1/categories/",
        data=json.dumps({"name": "Engineering"}),
        content_type="application/json",
    )
    assert resp.status_code == 403

    # Superuser creates category with auto-slug
    client.force_login(superuser)
    resp = client.post(
        "/api/v1/categories/",
        data=json.dumps({"name": "Web & API", "description": "Backend topics"}),
        content_type="application/json",
    )
    assert resp.status_code == 200
    created = resp.json()
    assert created["name"] == "Web & API"
    assert created["slug"] == "web-api"
    assert created["description"] == "Backend topics"
    cat_id = created["id"]

    # Duplicate name -> 409
    dup = client.post(
        "/api/v1/categories/",
        data=json.dumps({"name": "Web & API"}),
        content_type="application/json",
    )
    assert dup.status_code == 409

    # Regular user can list and retrieve
    client.force_login(regular_user)
    list_resp = client.get("/api/v1/categories/")
    assert list_resp.status_code == 200
    assert list_resp.json()["count"] == 1

    detail_resp = client.get(f"/api/v1/categories/{cat_id}/")
    assert detail_resp.status_code == 200
    assert detail_resp.json()["slug"] == "web-api"

    # Superuser updates category
    client.force_login(superuser)
    upd = client.put(
        f"/api/v1/categories/{cat_id}/",
        data=json.dumps({"name": "Engineering", "slug": "eng-notes"}),
        content_type="application/json",
    )
    assert upd.status_code == 200
    assert upd.json()["name"] == "Engineering"
    assert upd.json()["slug"] == "eng-notes"

    # Cannot delete category with posts
    Post.objects.create(
        title="Hello",
        content=plain_text_to_lexical("Body text"),
        author=superuser,
        category_id=cat_id,
    )
    del_blocked = client.delete(f"/api/v1/categories/{cat_id}/")
    assert del_blocked.status_code == 409

    # After removing posts, deletion succeeds
    Post.objects.filter(category_id=cat_id).delete()
    del_ok = client.delete(f"/api/v1/categories/{cat_id}/")
    assert del_ok.status_code == 200
    assert Category.objects.filter(id=cat_id).count() == 0


@pytest.mark.django_db
def test_category_web_views(client):
    superuser = User.objects.create_superuser(
        email="webadmin@example.com", password="secretpassword123"
    )
    client.force_login(superuser)

    resp = client.post(
        "/categories/new/",
        data={"name": "Tutorials", "slug": "", "description": "Step by step"},
    )
    assert resp.status_code == 302
    assert Category.objects.filter(slug="tutorials").exists()

    list_resp = client.get("/categories/")
    assert list_resp.status_code == 200
    assert b"Tutorials" in list_resp.content
