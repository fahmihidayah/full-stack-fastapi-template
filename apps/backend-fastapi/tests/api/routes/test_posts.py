import uuid

from fastapi.testclient import TestClient
from sqlmodel import Session

from app.core.config import settings
from app.core.security import get_password_hash
from app.post.model import Post, PostStatus
from app.user.model import UserCreate
from app.user.repository import UserRepository
from tests.utils.post import (
    create_random_category,
    create_random_post,
    make_lexical_doc,
)
from tests.utils.user import user_authentication_headers
from tests.utils.utils import random_email, random_lower_string


def _create_user_and_headers(
    client: TestClient,
    db: Session,
    *,
    full_name: str | None = None,
) -> tuple[uuid.UUID, str, dict[str, str]]:
    email = random_email()
    password = random_lower_string()
    user = UserRepository(db).create(
        user_create=UserCreate(email=email, password=password, full_name=full_name),
        hashed_password=get_password_hash(password),
    )
    headers = user_authentication_headers(client=client, email=email, password=password)
    return user.id, email, headers


def test_posts_require_authentication(
    client: TestClient,
    db: Session,
    superuser_token_headers: dict[str, str],
) -> None:
    fake_id = uuid.uuid4()
    # Anonymous callers can list published posts and read published posts,
    # while draft posts remain hidden and write endpoints require authentication.
    draft_resp = client.post(
        f"{settings.API_V1_STR}/posts/",
        headers=superuser_token_headers,
        json={"title": "Anon Hidden Draft", "content": make_lexical_doc(), "status": "draft"},
    )
    assert draft_resp.status_code == 200
    draft_id = draft_resp.json()["id"]

    pub_resp = client.post(
        f"{settings.API_V1_STR}/posts/",
        headers=superuser_token_headers,
        json={
            "title": "Anon Visible Published",
            "content": make_lexical_doc(),
            "status": "published",
        },
    )
    assert pub_resp.status_code == 200
    pub_id = pub_resp.json()["id"]

    anon_list = client.get(f"{settings.API_V1_STR}/posts/")
    assert anon_list.status_code == 200
    anon_ids = {p["id"] for p in anon_list.json()["data"]}
    assert pub_id in anon_ids
    assert draft_id not in anon_ids

    assert client.get(f"{settings.API_V1_STR}/posts/{pub_id}").status_code == 200
    assert client.get(f"{settings.API_V1_STR}/posts/{draft_id}").status_code == 404
    assert client.get(f"{settings.API_V1_STR}/posts/{fake_id}").status_code == 404
    assert (
        client.post(
            f"{settings.API_V1_STR}/posts/",
            json={"title": "T", "content": make_lexical_doc()},
        ).status_code
        == 401
    )
    assert (
        client.put(
            f"{settings.API_V1_STR}/posts/{fake_id}",
            json={"title": "T"},
        ).status_code
        == 401
    )
    assert client.delete(f"{settings.API_V1_STR}/posts/{fake_id}").status_code == 401
    _ = db


def test_create_post_defaults_and_derived_fields(
    client: TestClient, db: Session
) -> None:
    user_id, email, headers = _create_user_and_headers(client, db, full_name=None)
    body_text = " ".join(["word"] * 250)
    content = make_lexical_doc(body_text)

    resp = client.post(
        f"{settings.API_V1_STR}/posts/",
        headers=headers,
        json={
            "title": "   My First Post   ",
            "content": content,
            # Forged server fields should be ignored
            "author_id": str(uuid.uuid4()),
            "reading_time": 99,
            "excerpt": "forged",
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["title"] == "My First Post"
    assert data["status"] == "draft"
    assert data["published_at"] is None
    assert data["category_id"] is None
    assert data["category"] is None
    assert data["author_id"] == str(user_id)
    assert data["author"]["name"] == email.split("@", 1)[0]
    assert data["reading_time"] == 2
    assert data["excerpt"] is not None
    assert data["excerpt"].endswith("…")
    assert data["content"] == content


def test_create_post_with_unknown_category_returns_400(
    client: TestClient, normal_user_token_headers: dict[str, str]
) -> None:
    resp = client.post(
        f"{settings.API_V1_STR}/posts/",
        headers=normal_user_token_headers,
        json={
            "title": "Bad Category",
            "content": make_lexical_doc(),
            "category_id": str(uuid.uuid4()),
        },
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == "Category not found"


def test_create_post_validation_errors(
    client: TestClient, normal_user_token_headers: dict[str, str]
) -> None:
    # Blank title
    r1 = client.post(
        f"{settings.API_V1_STR}/posts/",
        headers=normal_user_token_headers,
        json={"title": "   ", "content": make_lexical_doc()},
    )
    assert r1.status_code == 422

    # Too long title
    r2 = client.post(
        f"{settings.API_V1_STR}/posts/",
        headers=normal_user_token_headers,
        json={"title": "a" * 256, "content": make_lexical_doc()},
    )
    assert r2.status_code == 422

    # Malformed Lexical JSON
    r3 = client.post(
        f"{settings.API_V1_STR}/posts/",
        headers=normal_user_token_headers,
        json={"title": "Valid", "content": '{"not_root": true}'},
    )
    assert r3.status_code == 422

    # Unsafe javascript: URL
    unsafe_content = (
        '{"root":{"type":"root","children":[{"type":"paragraph","children":'
        '[{"type":"link","url":"javascript:alert(1)","children":[{"type":"text","text":"x"}]}]}]}}'
    )
    r4 = client.post(
        f"{settings.API_V1_STR}/posts/",
        headers=normal_user_token_headers,
        json={"title": "XSS", "content": unsafe_content},
    )
    assert r4.status_code == 422


def test_visibility_matrix_and_list_omits_content(
    client: TestClient,
    db: Session,
    superuser_token_headers: dict[str, str],
) -> None:
    author_id, _, author_headers = _create_user_and_headers(
        client, db, full_name="Alice Author"
    )
    _, _, other_headers = _create_user_and_headers(client, db, full_name="Bob Reader")

    # Author creates draft and published post
    draft_resp = client.post(
        f"{settings.API_V1_STR}/posts/",
        headers=author_headers,
        json={"title": "Alice Secret Draft", "content": make_lexical_doc("secret")},
    )
    assert draft_resp.status_code == 200
    draft_id = draft_resp.json()["id"]

    pub_resp = client.post(
        f"{settings.API_V1_STR}/posts/",
        headers=author_headers,
        json={
            "title": "Alice Public Post",
            "content": make_lexical_doc("public"),
            "status": "published",
        },
    )
    assert pub_resp.status_code == 200
    pub_id = pub_resp.json()["id"]

    # Author sees own draft and published
    assert client.get(f"{settings.API_V1_STR}/posts/{draft_id}", headers=author_headers).status_code == 200
    assert client.get(f"{settings.API_V1_STR}/posts/{pub_id}", headers=author_headers).status_code == 200

    # Other user gets 404 on draft, 200 on published
    assert client.get(f"{settings.API_V1_STR}/posts/{draft_id}", headers=other_headers).status_code == 404
    assert client.get(f"{settings.API_V1_STR}/posts/{pub_id}", headers=other_headers).status_code == 200

    # Other user cannot discover author's draft via list filters
    list_other = client.get(
        f"{settings.API_V1_STR}/posts/",
        headers=other_headers,
        params={"author_id": str(author_id), "status": "draft"},
    )
    assert list_other.status_code == 200
    assert list_other.json()["count"] == 0
    assert list_other.json()["data"] == []

    # Superuser sees draft
    assert client.get(f"{settings.API_V1_STR}/posts/{draft_id}", headers=superuser_token_headers).status_code == 200
    list_su = client.get(
        f"{settings.API_V1_STR}/posts/",
        headers=superuser_token_headers,
        params={"author_id": str(author_id)},
    )
    assert list_su.status_code == 200
    assert list_su.json()["count"] == 2
    for item in list_su.json()["data"]:
        assert "content" not in item


def test_search_escapes_like_wildcards_and_pagination(
    client: TestClient,
    db: Session,
    superuser_token_headers: dict[str, str],
) -> None:
    cat = create_random_category(db)
    create_random_post(
        db,
        category_id=cat.id,
        status=PostStatus.PUBLISHED,
        title="100% Pure Python_Guide",
    )
    create_random_post(
        db,
        category_id=cat.id,
        status=PostStatus.PUBLISHED,
        title="1000 Pure PythonXGuide",
    )

    resp = client.get(
        f"{settings.API_V1_STR}/posts/",
        headers=superuser_token_headers,
        params={"q": "100% Pure Python_Guide", "category_id": str(cat.id)},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["count"] == 1
    assert body["data"][0]["title"] == "100% Pure Python_Guide"

    # Pagination bounds
    bad_limit = client.get(
        f"{settings.API_V1_STR}/posts/",
        headers=superuser_token_headers,
        params={"limit": 101},
    )
    assert bad_limit.status_code == 422


def test_update_post_lifecycle_and_ownership(
    client: TestClient,
    db: Session,
    superuser_token_headers: dict[str, str],
) -> None:
    author_id, _, author_headers = _create_user_and_headers(client, db, full_name="Writer")
    _, _, other_headers = _create_user_and_headers(client, db, full_name="Other")

    # Create draft
    created = client.post(
        f"{settings.API_V1_STR}/posts/",
        headers=author_headers,
        json={"title": "Draft Title", "content": make_lexical_doc("v1")},
    ).json()
    post_id = created["id"]
    assert created["published_at"] is None

    # Other user updating draft -> 404
    r_other_draft = client.put(
        f"{settings.API_V1_STR}/posts/{post_id}",
        headers=other_headers,
        json={"title": "Hacked"},
    )
    assert r_other_draft.status_code == 404

    # Publish -> sets published_at
    r_pub = client.put(
        f"{settings.API_V1_STR}/posts/{post_id}",
        headers=author_headers,
        json={"status": "published", "title": None},  # explicit null ignored
    )
    assert r_pub.status_code == 200
    pub_data = r_pub.json()
    assert pub_data["title"] == "Draft Title"
    assert pub_data["status"] == "published"
    first_published_at = pub_data["published_at"]
    assert first_published_at is not None

    # Edit while published -> preserves published_at
    r_edit = client.put(
        f"{settings.API_V1_STR}/posts/{post_id}",
        headers=author_headers,
        json={"title": "Updated Title", "content": make_lexical_doc("v2 updated")},
    )
    assert r_edit.status_code == 200
    assert r_edit.json()["published_at"] == first_published_at
    assert r_edit.json()["excerpt"] == "v2 updated"

    # Other user updating published -> 403
    r_other_pub = client.put(
        f"{settings.API_V1_STR}/posts/{post_id}",
        headers=other_headers,
        json={"title": "Hacked"},
    )
    assert r_other_pub.status_code == 403

    # Superuser updating published -> 200 and preserves original author_id
    r_su = client.put(
        f"{settings.API_V1_STR}/posts/{post_id}",
        headers=superuser_token_headers,
        json={"title": "Moderated Title"},
    )
    assert r_su.status_code == 200
    assert r_su.json()["author_id"] == str(author_id)

    # Unpublish -> clears published_at
    r_unpub = client.put(
        f"{settings.API_V1_STR}/posts/{post_id}",
        headers=author_headers,
        json={"status": "draft"},
    )
    assert r_unpub.status_code == 200
    assert r_unpub.json()["status"] == "draft"
    assert r_unpub.json()["published_at"] is None


def test_delete_post_ownership_and_category_restrict_and_user_cascade(
    client: TestClient,
    db: Session,
    superuser_token_headers: dict[str, str],
) -> None:
    author_id, _, author_headers = _create_user_and_headers(client, db, full_name="DelUser")
    _, _, other_headers = _create_user_and_headers(client, db, full_name="OtherDel")

    # Create category via API as superuser
    cat_resp = client.post(
        f"{settings.API_V1_STR}/categories/",
        headers=superuser_token_headers,
        json={"name": f"Tech {random_lower_string()[:6]}"},
    )
    assert cat_resp.status_code == 200
    cat_id = cat_resp.json()["id"]

    # Create published post in category
    post_resp = client.post(
        f"{settings.API_V1_STR}/posts/",
        headers=author_headers,
        json={
            "title": "Categorized Post",
            "content": make_lexical_doc("body"),
            "status": "published",
            "category_id": cat_id,
        },
    )
    assert post_resp.status_code == 200
    post_id = post_resp.json()["id"]

    # Category with posts cannot be deleted (409)
    del_cat_blocked = client.delete(
        f"{settings.API_V1_STR}/categories/{cat_id}",
        headers=superuser_token_headers,
    )
    assert del_cat_blocked.status_code == 409

    # Other user cannot delete published post (403)
    assert (
        client.delete(
            f"{settings.API_V1_STR}/posts/{post_id}",
            headers=other_headers,
        ).status_code
        == 403
    )

    # Author deletes post -> 200
    del_resp = client.delete(
        f"{settings.API_V1_STR}/posts/{post_id}",
        headers=author_headers,
    )
    assert del_resp.status_code == 200
    assert del_resp.json()["message"] == "Post deleted successfully"

    # Now category can be deleted
    del_cat_ok = client.delete(
        f"{settings.API_V1_STR}/categories/{cat_id}",
        headers=superuser_token_headers,
    )
    assert del_cat_ok.status_code == 200

    # Cascade delete when user is deleted
    p2 = client.post(
        f"{settings.API_V1_STR}/posts/",
        headers=author_headers,
        json={"title": "Cascade Test", "content": make_lexical_doc("bye")},
    ).json()
    p2_id = uuid.UUID(p2["id"])

    del_user = client.delete(
        f"{settings.API_V1_STR}/users/{author_id}",
        headers=superuser_token_headers,
    )
    assert del_user.status_code == 200
    db.expire_all()
    assert db.get(Post, p2_id) is None
