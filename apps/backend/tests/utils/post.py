import json
import uuid

from sqlmodel import Session

from app.category.model import Category
from app.core.schemas import get_datetime_utc
from app.post.content import build_excerpt, extract_text, reading_time_minutes
from app.post.model import Post, PostStatus
from app.user.model import User
from tests.utils.user import create_random_user
from tests.utils.utils import random_lower_string


def make_lexical_doc(text: str = "Hello world") -> str:
    """Build a valid serialized Lexical JSON document with a single paragraph."""
    return json.dumps(
        {
            "root": {
                "type": "root",
                "version": 1,
                "children": [
                    {
                        "type": "paragraph",
                        "version": 1,
                        "children": [
                            {
                                "type": "text",
                                "version": 1,
                                "text": text,
                            }
                        ],
                    }
                ],
            }
        }
    )


def create_random_category(
    db: Session,
    *,
    name: str | None = None,
    slug: str | None = None,
) -> Category:
    """Create and persist a random Category."""
    suffix = random_lower_string()[:8]
    cat_name = name or f"Category {suffix}"
    cat_slug = slug or f"category-{suffix}"
    category = Category(name=cat_name, slug=cat_slug)
    db.add(category)
    db.commit()
    db.refresh(category)
    return category


def create_random_post(
    db: Session,
    *,
    author: User | None = None,
    category_id: uuid.UUID | None = None,
    status: PostStatus = PostStatus.DRAFT,
    title: str | None = None,
    text: str = "Sample post body content.",
) -> Post:
    """Create and persist a random Post."""
    if author is None:
        author = create_random_user(db)
    content = make_lexical_doc(text)
    plain = extract_text(content)
    now = get_datetime_utc()
    post = Post(
        title=title or f"Post {random_lower_string()[:8]}",
        content=content,
        excerpt=build_excerpt(plain),
        reading_time=reading_time_minutes(plain),
        status=status,
        category_id=category_id,
        author_id=author.id,
        created_at=now,
        updated_at=now,
        published_at=now if status == PostStatus.PUBLISHED else None,
    )
    db.add(post)
    db.commit()
    db.refresh(post)
    return post
