import json

import pytest
from django.contrib.auth import get_user_model

from apps.categories.models import Category
from apps.posts.content import (
    build_excerpt,
    extract_text,
    plain_text_to_lexical,
    reading_time_minutes,
    validate_content,
)
from apps.posts.models import Post, PostStatus

User = get_user_model()


def _lexical_doc(text: str) -> str:
    return plain_text_to_lexical(text)


def test_lexical_content_validation_and_helpers():
    valid = _lexical_doc("Hello world from Django posts.")
    assert validate_content(valid) == valid
    assert extract_text(valid) == "Hello world from Django posts."
    assert reading_time_minutes(" ".join(["word"] * 450)) == 3
    assert build_excerpt("short text") == "short text"
    assert build_excerpt("word " * 80, length=20).endswith("\u2026")

    # Unsafe javascript: URL must be rejected
    unsafe = json.dumps(
        {
            "root": {
                "type": "root",
                "children": [
                    {
                        "type": "link",
                        "url": "javascript:alert(1)",
                        "children": [{"type": "text", "text": "click"}],
                    }
                ],
            }
        }
    )
    with pytest.raises(ValueError, match="unsafe URL"):
        validate_content(unsafe)


@pytest.mark.django_db
def test_posts_api_lifecycle_visibility_and_permissions(client):
    superuser = User.objects.create_superuser(
        email="admin@example.com", password="secretpassword123"
    )
    alice = User.objects.create_user(
        email="alice@example.com", password="secretpassword123"
    )
    bob = User.objects.create_user(
        email="bob@example.com", password="secretpassword123"
    )
    cat = Category.objects.create(name="News", slug="news")

    # Alice creates a draft post
    client.force_login(alice)
    create_resp = client.post(
        "/api/v1/posts/",
        data=json.dumps(
            {
                "title": "Alice Draft",
                "content": _lexical_doc("First paragraph of Alice's draft post."),
                "status": "draft",
                "category_id": str(cat.id),
            }
        ),
        content_type="application/json",
    )
    assert create_resp.status_code == 200
    post_data = create_resp.json()
    post_id = post_data["id"]
    assert post_data["status"] == PostStatus.DRAFT
    assert post_data["published_at"] is None
    assert post_data["excerpt"] == "First paragraph of Alice's draft post."
    assert post_data["reading_time"] == 1
    assert post_data["category"]["slug"] == "news"

    # Bob cannot see Alice's draft
    client.force_login(bob)
    assert client.get(f"/api/v1/posts/{post_id}/").status_code == 404
    assert client.get("/api/v1/posts/").json()["count"] == 0

    # Superuser can see Alice's draft
    client.force_login(superuser)
    assert client.get(f"/api/v1/posts/{post_id}/").status_code == 200

    # Alice publishes the post
    client.force_login(alice)
    pub_resp = client.put(
        f"/api/v1/posts/{post_id}/",
        data=json.dumps({"status": "published"}),
        content_type="application/json",
    )
    assert pub_resp.status_code == 200
    assert pub_resp.json()["status"] == PostStatus.PUBLISHED
    assert pub_resp.json()["published_at"] is not None

    # Bob can now see it, but cannot update or delete it
    client.force_login(bob)
    assert client.get(f"/api/v1/posts/{post_id}/").status_code == 200
    assert (
        client.put(
            f"/api/v1/posts/{post_id}/",
            data=json.dumps({"title": "Hijack"}),
            content_type="application/json",
        ).status_code
        == 403
    )
    assert client.delete(f"/api/v1/posts/{post_id}/").status_code == 403

    # Filtering by category and search
    filtered = client.get(f"/api/v1/posts/?category_id={cat.id}&q=Alice")
    assert filtered.status_code == 200
    assert filtered.json()["count"] == 1

    # Alice deletes her post
    client.force_login(alice)
    assert client.delete(f"/api/v1/posts/{post_id}/").status_code == 200
    assert not Post.objects.filter(id=post_id).exists()


@pytest.mark.django_db
def test_posts_web_views(client):
    user = User.objects.create_user(
        email="writer@example.com", password="secretpassword123"
    )
    client.force_login(user)

    resp = client.post(
        "/posts/new/",
        data={
            "title": "My Web Post",
            "content": "Paragraph one.\n\nParagraph two.",
            "status": "published",
            "category_id": "",
        },
    )
    assert resp.status_code == 302
    post = Post.objects.get(title="My Web Post")
    detail = client.get(f"/posts/{post.id}/")
    assert detail.status_code == 200
    assert b"Paragraph one." in detail.content
