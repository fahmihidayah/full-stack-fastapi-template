from typing import Any, Dict, List, Optional, Tuple
from uuid import UUID

from django.db.models import Q

from apps.categories.models import Category
from apps.misc.exceptions import BadRequestError, ForbiddenError, NotFoundError
from apps.posts.content import validate_content
from apps.posts.models import Post, PostStatus

_UNSET = object()


def _serialize_author(user) -> Dict[str, Any]:
    email = getattr(user, "email", "") or ""
    full_name = getattr(user, "full_name", None)
    name = full_name or (email.split("@", 1)[0] if "@" in email else email)
    return {"id": str(user.id), "name": name}


def _serialize_category(category: Optional[Category]) -> Optional[Dict[str, Any]]:
    if category is None:
        return None
    return {
        "id": str(category.id),
        "name": category.name,
        "slug": category.slug,
    }


def serialize_post_summary(post: Post) -> Dict[str, Any]:
    """Serialize a Post instance to a feed-friendly summary dict matching backend."""
    return {
        "id": str(post.id),
        "title": post.title,
        "excerpt": post.excerpt,
        "reading_time": post.reading_time,
        "status": post.status,
        "category_id": str(post.category_id) if post.category_id else None,
        "author_id": str(post.author_id),
        "created_at": post.created_at.isoformat() if post.created_at else None,
        "updated_at": post.updated_at.isoformat() if post.updated_at else None,
        "published_at": post.published_at.isoformat() if post.published_at else None,
        "author": _serialize_author(post.author),
        "category": _serialize_category(post.category),
    }


def serialize_post_public(post: Post) -> Dict[str, Any]:
    """Serialize a full Post instance including Lexical JSON content."""
    data = serialize_post_summary(post)
    data["content"] = post.content
    return data


def _validate_title(value: Any) -> str:
    if not isinstance(value, str) or not value.strip():
        raise BadRequestError("Post title must not be blank")
    stripped = value.strip()
    if len(stripped) > 255:
        raise BadRequestError("Post title must be at most 255 characters")
    return stripped


def _validate_status(value: Any) -> str:
    if value not in (PostStatus.DRAFT, PostStatus.PUBLISHED):
        raise BadRequestError(
            f"Invalid post status. Must be '{PostStatus.DRAFT}' or '{PostStatus.PUBLISHED}'"
        )
    return value


def _validate_post_content(value: Any) -> str:
    try:
        return validate_content(value)
    except ValueError as exc:
        raise BadRequestError(str(exc))


def _resolve_category(category_id: Optional[Any]) -> Optional[Category]:
    if category_id is None or category_id == "":
        return None
    try:
        parsed_id = category_id if isinstance(category_id, UUID) else UUID(str(category_id))
    except (ValueError, TypeError):
        raise BadRequestError("Invalid category_id")
    category = Category.objects.filter(id=parsed_id).first()
    if category is None:
        raise BadRequestError("Category not found")
    return category


class PostService:
    """Business logic, visibility, ownership, and lifecycle management for posts."""

    @staticmethod
    def can_manage(post: Post, user) -> bool:
        return bool(user.is_superuser or post.author_id == user.id)

    @classmethod
    def _get_visible_post(cls, *, post_id: UUID, current_user) -> Post:
        post = (
            Post.objects.select_related("author", "category")
            .filter(id=post_id)
            .first()
        )
        if post is None:
            raise NotFoundError("Post not found")
        if post.status != PostStatus.PUBLISHED and not cls.can_manage(post, current_user):
            raise NotFoundError("Post not found")
        return post

    @classmethod
    def _get_manageable_post(cls, *, post_id: UUID, current_user) -> Post:
        post = cls._get_visible_post(post_id=post_id, current_user=current_user)
        if not cls.can_manage(post, current_user):
            raise ForbiddenError("Not enough permissions")
        return post

    @staticmethod
    def list_posts(
        *,
        current_user,
        category_id: Optional[UUID] = None,
        status: Optional[str] = None,
        author_id: Optional[int] = None,
        search: Optional[str] = None,
        skip: int = 0,
        limit: int = 100,
    ) -> Tuple[List[Post], int]:
        qs = Post.objects.select_related("author", "category").all()
        if not current_user.is_superuser:
            qs = qs.filter(Q(status=PostStatus.PUBLISHED) | Q(author_id=current_user.id))
        if category_id is not None:
            qs = qs.filter(category_id=category_id)
        if status:
            if status not in (PostStatus.DRAFT, PostStatus.PUBLISHED):
                raise BadRequestError("Invalid status filter")
            qs = qs.filter(status=status)
        if author_id is not None:
            qs = qs.filter(author_id=author_id)
        if search:
            term = search.strip()
            if term:
                qs = qs.filter(
                    Q(title__icontains=term) | Q(excerpt__icontains=term)
                )
        qs = qs.order_by("-created_at")
        count = qs.count()
        return list(qs[skip:skip + limit]), count

    @classmethod
    def get_post(cls, *, post_id: UUID, current_user) -> Post:
        return cls._get_visible_post(post_id=post_id, current_user=current_user)

    @staticmethod
    def create_post(
        *,
        title: str,
        content: str,
        current_user,
        status: str = PostStatus.DRAFT,
        category_id: Optional[Any] = None,
    ) -> Post:
        clean_title = _validate_title(title)
        clean_content = _validate_post_content(content)
        clean_status = _validate_status(status or PostStatus.DRAFT)
        category = _resolve_category(category_id)

        post = Post(
            title=clean_title,
            content=clean_content,
            status=clean_status,
            category=category,
            author=current_user,
        )
        post.save()
        return Post.objects.select_related("author", "category").get(id=post.id)

    @classmethod
    def update_post(
        cls,
        *,
        post_id: UUID,
        current_user,
        title: Any = _UNSET,
        content: Any = _UNSET,
        status: Any = _UNSET,
        category_id: Any = _UNSET,
    ) -> Post:
        post = cls._get_manageable_post(post_id=post_id, current_user=current_user)

        if title is not _UNSET and title is not None:
            post.title = _validate_title(title)
        if content is not _UNSET and content is not None:
            post.content = _validate_post_content(content)
        if category_id is not _UNSET:
            post.category = _resolve_category(category_id)
        if status is not _UNSET and status is not None:
            post.apply_status(_validate_status(status))

        post.save()
        return Post.objects.select_related("author", "category").get(id=post.id)

    @classmethod
    def delete_post(cls, *, post_id: UUID, current_user) -> None:
        post = cls._get_manageable_post(post_id=post_id, current_user=current_user)
        post.delete()
