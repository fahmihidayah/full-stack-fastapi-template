import uuid
from datetime import datetime
from enum import StrEnum
from typing import TYPE_CHECKING, Optional

from pydantic import field_validator
from sqlalchemy import DateTime, String, Text
from sqlmodel import Field, Relationship, SQLModel

from app.core.schemas import get_datetime_utc
from app.post.content import MAX_CONTENT_LENGTH, validate_content

if TYPE_CHECKING:
    from app.category.model import Category
    from app.user.model import User


class PostStatus(StrEnum):
    """Publication status of a post."""

    DRAFT = "draft"
    PUBLISHED = "published"


def _strip_title(value: str) -> str:
    stripped = value.strip()
    if not stripped:
        raise ValueError("must not be blank")
    return stripped


class PostBase(SQLModel):
    """Shared post attributes."""

    title: str = Field(min_length=1, max_length=255)
    content: str = Field(min_length=1, max_length=MAX_CONTENT_LENGTH)
    status: PostStatus = Field(default=PostStatus.DRAFT)
    category_id: uuid.UUID | None = Field(default=None)


class PostCreate(PostBase):
    """Schema for creating a new post."""

    @field_validator("title")
    @classmethod
    def _validate_title(cls, value: str) -> str:
        return _strip_title(value)

    @field_validator("content")
    @classmethod
    def _validate_content(cls, value: str) -> str:
        return validate_content(value)


class PostUpdate(SQLModel):
    """Schema for updating an existing post."""

    title: str | None = Field(default=None, min_length=1, max_length=255)
    content: str | None = Field(default=None, min_length=1, max_length=MAX_CONTENT_LENGTH)
    status: PostStatus | None = Field(default=None)
    category_id: uuid.UUID | None = Field(default=None)

    @field_validator("title")
    @classmethod
    def _validate_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _strip_title(value)

    @field_validator("content")
    @classmethod
    def _validate_content(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return validate_content(value)


class Post(PostBase, table=True):
    """Database table model for rich-text posts."""

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    content: str = Field(sa_type=Text)
    excerpt: str | None = Field(default=None, max_length=300)
    reading_time: int = Field(default=1, ge=1)
    status: PostStatus = Field(
        default=PostStatus.DRAFT,
        sa_type=String(20),
    )
    category_id: uuid.UUID | None = Field(
        default=None,
        foreign_key="category.id",
        ondelete="RESTRICT",
        index=True,
    )
    author_id: uuid.UUID = Field(
        foreign_key="user.id",
        nullable=False,
        ondelete="CASCADE",
        index=True,
    )
    created_at: datetime | None = Field(
        default_factory=get_datetime_utc,
        sa_type=DateTime(timezone=True),
    )
    updated_at: datetime | None = Field(
        default_factory=get_datetime_utc,
        sa_type=DateTime(timezone=True),
    )
    published_at: datetime | None = Field(
        default=None,
        sa_type=DateTime(timezone=True),
    )
    author: Optional["User"] = Relationship(back_populates="posts")  # noqa: UP037, UP045
    category: Optional["Category"] = Relationship(back_populates="posts")  # noqa: UP037, UP045


class PostAuthor(SQLModel):
    """Compact author representation embedded in post responses."""

    id: uuid.UUID
    name: str


class PostCategory(SQLModel):
    """Compact category representation embedded in post responses."""

    id: uuid.UUID
    name: str
    slug: str


class PostSummary(SQLModel):
    """Feed-friendly post representation without full Lexical content."""

    id: uuid.UUID
    title: str
    excerpt: str | None = None
    reading_time: int
    status: PostStatus
    category_id: uuid.UUID | None = None
    author_id: uuid.UUID
    created_at: datetime | None = None
    updated_at: datetime | None = None
    published_at: datetime | None = None
    author: PostAuthor
    category: PostCategory | None = None


class PostPublic(PostSummary):
    """Full post representation including serialized Lexical content."""

    content: str


class PostsPublic(SQLModel):
    """Paginated list of post summaries."""

    data: list[PostSummary]
    count: int
