import re
import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from pydantic import field_validator
from sqlalchemy import DateTime
from sqlmodel import Field, Relationship, SQLModel

from app.core.schemas import get_datetime_utc

if TYPE_CHECKING:
    from app.post.model import Post

_SLUG_RE = re.compile(r"[^a-z0-9]+")


def slugify(value: str) -> str:
    """Convert a string into a URL-safe lowercase slug."""
    return _SLUG_RE.sub("-", value.strip().lower()).strip("-")


class CategoryBase(SQLModel):
    """Shared category attributes."""

    name: str = Field(min_length=1, max_length=100)
    slug: str = Field(min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=255)


class CategoryCreate(SQLModel):
    """Schema for creating a category."""

    name: str = Field(min_length=1, max_length=100)
    slug: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=255)

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("must not be blank")
        return stripped

    @field_validator("slug")
    @classmethod
    def _normalize_slug(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = slugify(value)
        if not normalized:
            raise ValueError("must contain alphanumeric characters")
        return normalized


class CategoryUpdate(SQLModel):
    """Schema for updating a category."""

    name: str | None = Field(default=None, min_length=1, max_length=100)
    slug: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=255)

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        if not stripped:
            raise ValueError("must not be blank")
        return stripped

    @field_validator("slug")
    @classmethod
    def _normalize_slug(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = slugify(value)
        if not normalized:
            raise ValueError("must contain alphanumeric characters")
        return normalized


class Category(CategoryBase, table=True):
    """Database table model for post categories."""

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    name: str = Field(min_length=1, max_length=100, unique=True)
    slug: str = Field(min_length=1, max_length=100, unique=True, index=True)
    created_at: datetime | None = Field(
        default_factory=get_datetime_utc,
        sa_type=DateTime(timezone=True),
    )
    posts: list["Post"] = Relationship(back_populates="category")  # noqa: UP037


class CategoryPublic(CategoryBase):
    """Public category representation."""

    id: uuid.UUID
    created_at: datetime | None = None


class CategoriesPublic(SQLModel):
    """Paginated list of public categories."""

    data: list[CategoryPublic]
    count: int
