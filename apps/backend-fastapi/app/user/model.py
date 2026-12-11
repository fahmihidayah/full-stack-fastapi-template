import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from pydantic import BaseModel, EmailStr
from sqlmodel import Field, Relationship, SQLModel

from app.core.schemas import get_datetime_utc

if TYPE_CHECKING:
    from app.item.model import Item
    from app.media.model import Media
    from app.post.model import Post


class UserBase(SQLModel):
    """Shared user attributes."""

    email: EmailStr = Field(unique=True, index=True, max_length=255)
    is_active: bool = True
    is_superuser: bool = False
    full_name: str | None = Field(default=None, max_length=255)


class UserCreate(UserBase):
    """Schema for creating a user."""

    password: str = Field(min_length=8, max_length=128)


class UserRegister(SQLModel):
    """Schema for public self-registration."""

    email: EmailStr = Field(max_length=255)
    password: str = Field(min_length=8, max_length=128)
    full_name: str | None = Field(default=None, max_length=255)


class UserUpdate(SQLModel):
    """Schema for updating a user (admin)."""

    email: EmailStr | None = Field(default=None, max_length=255)
    is_active: bool | None = None
    is_superuser: bool | None = None
    full_name: str | None = Field(default=None, max_length=255)
    password: str | None = Field(default=None, min_length=8, max_length=128)


class UserUpdateMe(SQLModel):
    """Schema for updating own profile."""

    full_name: str | None = Field(default=None, max_length=255)
    email: EmailStr | None = Field(default=None, max_length=255)


class UpdatePassword(SQLModel):
    """Schema for updating own password."""

    current_password: str = Field(min_length=8, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class User(UserBase, table=True):
    """Database table model for users."""

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    hashed_password: str
    created_at: datetime | None = Field(default_factory=get_datetime_utc)
    items: list["Item"] = Relationship(back_populates="owner", cascade_delete=True)  # noqa: UP037
    media: list["Media"] = Relationship(back_populates="owner", cascade_delete=True)  # noqa: UP037
    posts: list["Post"] = Relationship(back_populates="author", cascade_delete=True)  # noqa: UP037


class UserPublic(UserBase):
    """Public user representation."""

    id: uuid.UUID
    created_at: datetime | None = None


class UsersPublic(SQLModel):
    """Paginated list of public users."""

    data: list[UserPublic]
    count: int


class Token(SQLModel):
    """JWT access token response."""

    access_token: str
    token_type: str = "bearer"


class TokenPayload(SQLModel):
    """Decoded JWT token payload."""

    sub: uuid.UUID


class NewPassword(SQLModel):
    """Password reset request payload."""

    token: str
    new_password: str = Field(min_length=8, max_length=128)


class PrivateUserCreate(BaseModel):
    """Schema for development-only private user creation."""

    email: str
    password: str
    full_name: str
    is_verified: bool = False
