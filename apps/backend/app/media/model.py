import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Optional

from sqlmodel import Field, Relationship, SQLModel

from app.core.schemas import get_datetime_utc

if TYPE_CHECKING:
    from app.user.model import User


class MediaBase(SQLModel):
    """Shared media attributes."""

    filename: str = Field(min_length=1, max_length=255)
    original_filename: str = Field(min_length=1, max_length=255)
    content_type: str = Field(min_length=1, max_length=255)
    size: int = Field(ge=0)
    storage_backend: str = Field(max_length=50)
    storage_key: str = Field(unique=True, index=True, max_length=512)
    width: int | None = Field(default=None, ge=1)
    height: int | None = Field(default=None, ge=1)
    alt_text: str | None = Field(default=None, max_length=255)


class MediaUpdate(SQLModel):
    """Schema for updating media metadata."""

    filename: str | None = Field(default=None, min_length=1, max_length=255)
    alt_text: str | None = Field(default=None, max_length=255)


class MediaConvertWebpRequest(SQLModel):
    """Options for converting an existing media image to WebP."""

    quality: int | None = Field(default=None, ge=1, le=100)
    lossless: bool = False


class Media(MediaBase, table=True):
    """Database table model for stored media files."""

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    created_at: datetime | None = Field(default_factory=get_datetime_utc)
    owner_id: uuid.UUID = Field(
        foreign_key="user.id", nullable=False, ondelete="CASCADE"
    )
    owner: Optional["User"] = Relationship(back_populates="media")  # noqa: UP037, UP045


class MediaPublic(MediaBase):
    """Public media representation."""

    id: uuid.UUID
    owner_id: uuid.UUID
    created_at: datetime | None = None
    url: str | None = None


class MediaListPublic(SQLModel):
    """Paginated list of public media records."""

    data: list[MediaPublic]
    count: int
