import uuid
from typing import Any, cast

from sqlalchemy.orm import selectinload
from sqlmodel import Session, col, func, or_, select

from app.post.model import Post, PostStatus


class PostRepository:
    """Data-access layer for Post records."""

    def __init__(self, session: Session) -> None:
        self.session = session

    def get_by_id(self, post_id: uuid.UUID) -> Post | None:
        """Fetch a single post by ID with author and category eagerly loaded."""
        stmt = (
            select(Post)
            .options(
                selectinload(cast(Any, Post.author)),
                selectinload(cast(Any, Post.category)),
            )
            .where(Post.id == post_id)
        )
        return self.session.exec(stmt).first()

    def list_posts(
        self,
        *,
        visible_to: uuid.UUID | None = None,
        published_only: bool = False,
        category_id: uuid.UUID | None = None,
        status: PostStatus | None = None,
        author_id: uuid.UUID | None = None,
        search: str | None = None,
        skip: int = 0,
        limit: int = 100,
    ) -> tuple[list[Post], int]:
        """Return filtered, deterministically ordered posts and total count."""
        conditions: list[Any] = []
        if published_only:
            conditions.append(Post.status == PostStatus.PUBLISHED)
        elif visible_to is not None:
            conditions.append(
                or_(
                    Post.status == PostStatus.PUBLISHED,
                    Post.author_id == visible_to,
                )
            )
        if category_id is not None:
            conditions.append(Post.category_id == category_id)
        if status is not None:
            conditions.append(Post.status == status)
        if author_id is not None:
            conditions.append(Post.author_id == author_id)
        if search:
            conditions.append(col(Post.title).icontains(search, autoescape=True))

        count_stmt = select(func.count()).select_from(Post)
        stmt = select(Post).options(
            selectinload(cast(Any, Post.author)),
            selectinload(cast(Any, Post.category)),
        )
        for cond in conditions:
            count_stmt = count_stmt.where(cond)
            stmt = stmt.where(cond)

        count = self.session.exec(count_stmt).one()
        rows = list(
            self.session.exec(
                stmt.order_by(
                    func.coalesce(Post.published_at, Post.created_at).desc(),
                    col(Post.id),
                )
                .offset(skip)
                .limit(limit)
            ).all()
        )
        return rows, count

    def save(self, post: Post) -> Post:
        """Persist a new or updated post and return it with relations loaded."""
        self.session.add(post)
        self.session.commit()
        self.session.refresh(post)
        loaded = self.get_by_id(post.id)
        return loaded if loaded is not None else post

    def delete(self, post: Post) -> None:
        """Delete a post."""
        self.session.delete(post)
        self.session.commit()
