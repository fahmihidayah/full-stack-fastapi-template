import uuid

from app.category.model import Category
from app.category.repository import CategoryRepository
from app.core.exceptions import BadRequestError, ForbiddenError, NotFoundError
from app.core.schemas import get_datetime_utc
from app.post.content import build_excerpt, extract_text, reading_time_minutes
from app.post.model import (
    Post,
    PostAuthor,
    PostCategory,
    PostCreate,
    PostPublic,
    PostsPublic,
    PostStatus,
    PostSummary,
    PostUpdate,
)
from app.post.repository import PostRepository
from app.user.model import User


class PostService:
    """Business logic, visibility, ownership, and lifecycle management for posts."""

    def __init__(
        self,
        *,
        repo: PostRepository,
        category_repo: CategoryRepository,
    ) -> None:
        self.repo = repo
        self.category_repo = category_repo

    @staticmethod
    def _can_manage(post: Post, user: User | None) -> bool:
        return bool(user and (user.is_superuser or post.author_id == user.id))

    def _get_visible_post(
        self, *, post_id: uuid.UUID, current_user: User | None
    ) -> Post:
        post = self.repo.get_by_id(post_id)
        if not post:
            raise NotFoundError("Post not found")
        if post.status != PostStatus.PUBLISHED and not self._can_manage(
            post, current_user
        ):
            raise NotFoundError("Post not found")
        return post

    def _get_manageable_post(self, *, post_id: uuid.UUID, current_user: User) -> Post:
        post = self._get_visible_post(post_id=post_id, current_user=current_user)
        if not self._can_manage(post, current_user):
            raise ForbiddenError("Not enough permissions")
        return post

    def _ensure_category_exists(self, category_id: uuid.UUID | None) -> None:
        if category_id is None:
            return
        if self.category_repo.get_by_id(category_id) is None:
            raise BadRequestError("Category not found")

    @staticmethod
    def _apply_status(post: Post, new_status: PostStatus) -> None:
        post.status = new_status
        if new_status == PostStatus.PUBLISHED:
            if post.published_at is None:
                post.published_at = get_datetime_utc()
        else:
            post.published_at = None

    @staticmethod
    def _apply_derived_fields(post: Post) -> None:
        plain_text = extract_text(post.content)
        post.excerpt = build_excerpt(plain_text)
        post.reading_time = reading_time_minutes(plain_text)

    @staticmethod
    def _to_author(user: User) -> PostAuthor:
        name = user.full_name or user.email.split("@", 1)[0]
        return PostAuthor(id=user.id, name=name)

    @staticmethod
    def _to_category(category: Category | None) -> PostCategory | None:
        if category is None:
            return None
        return PostCategory(id=category.id, name=category.name, slug=category.slug)

    def _to_summary(self, post: Post) -> PostSummary:
        assert post.author is not None
        return PostSummary(
            id=post.id,
            title=post.title,
            excerpt=post.excerpt,
            reading_time=post.reading_time,
            status=post.status,
            category_id=post.category_id,
            author_id=post.author_id,
            created_at=post.created_at,
            updated_at=post.updated_at,
            published_at=post.published_at,
            author=self._to_author(post.author),
            category=self._to_category(post.category),
        )

    def _to_public(self, post: Post) -> PostPublic:
        assert post.author is not None
        return PostPublic(
            id=post.id,
            title=post.title,
            content=post.content,
            excerpt=post.excerpt,
            reading_time=post.reading_time,
            status=post.status,
            category_id=post.category_id,
            author_id=post.author_id,
            created_at=post.created_at,
            updated_at=post.updated_at,
            published_at=post.published_at,
            author=self._to_author(post.author),
            category=self._to_category(post.category),
        )

    def list_posts(
        self,
        *,
        current_user: User | None,
        category_id: uuid.UUID | None = None,
        status: PostStatus | None = None,
        author_id: uuid.UUID | None = None,
        search: str | None = None,
        skip: int = 0,
        limit: int = 100,
    ) -> PostsPublic:
        """List posts visible to the current user (published only if anonymous)."""
        published_only = current_user is None
        visible_to = (
            None
            if current_user is None or current_user.is_superuser
            else current_user.id
        )
        posts, count = self.repo.list_posts(
            visible_to=visible_to,
            published_only=published_only,
            category_id=category_id,
            status=status,
            author_id=author_id,
            search=search,
            skip=skip,
            limit=limit,
        )
        return PostsPublic(
            data=[self._to_summary(post) for post in posts],
            count=count,
        )

    def get_post(
        self, *, post_id: uuid.UUID, current_user: User | None
    ) -> PostPublic:
        """Get a single post by ID if visible to the current user."""
        post = self._get_visible_post(post_id=post_id, current_user=current_user)
        return self._to_public(post)

    def create_post(self, *, post_in: PostCreate, current_user: User) -> PostPublic:
        """Create a new post authored by the current user."""
        self._ensure_category_exists(post_in.category_id)
        now = get_datetime_utc()
        post = Post(
            title=post_in.title,
            content=post_in.content,
            status=post_in.status,
            category_id=post_in.category_id,
            author_id=current_user.id,
            created_at=now,
            updated_at=now,
        )
        self._apply_derived_fields(post)
        self._apply_status(post, post_in.status)
        saved = self.repo.save(post)
        return self._to_public(saved)

    def update_post(
        self,
        *,
        post_id: uuid.UUID,
        post_in: PostUpdate,
        current_user: User,
    ) -> PostPublic:
        """Update an existing post."""
        post = self._get_manageable_post(post_id=post_id, current_user=current_user)
        update_data = {
            k: v
            for k, v in post_in.model_dump(exclude_unset=True).items()
            if v is not None
        }
        if "category_id" in update_data:
            self._ensure_category_exists(update_data["category_id"])

        new_status = update_data.pop("status", None)
        post.sqlmodel_update(update_data)

        if "content" in update_data:
            self._apply_derived_fields(post)
        if new_status is not None:
            self._apply_status(post, new_status)

        post.updated_at = get_datetime_utc()
        saved = self.repo.save(post)
        return self._to_public(saved)

    def delete_post(self, *, post_id: uuid.UUID, current_user: User) -> None:
        """Delete an existing post."""
        post = self._get_manageable_post(post_id=post_id, current_user=current_user)
        self.repo.delete(post)
