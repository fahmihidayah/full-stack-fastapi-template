from typing import Annotated

from fastapi import Depends, Query
from fastapi.security import OAuth2PasswordBearer
from jwt.exceptions import InvalidTokenError
from pydantic import ValidationError
from sqlmodel import Session

from app.core import security
from app.core.config import settings
from app.core.db import get_db
from app.core.exceptions import (
    BadRequestError,
    ForbiddenError,
    NotFoundError,
    UnauthorizedError,
)
from app.user.model import TokenPayload, User

reusable_oauth2 = OAuth2PasswordBearer(
    tokenUrl=f"{settings.API_V1_STR}/login/access-token"
)
reusable_oauth2_optional = OAuth2PasswordBearer(
    tokenUrl=f"{settings.API_V1_STR}/login/access-token",
    auto_error=False,
)

SessionDep = Annotated[Session, Depends(get_db)]
TokenDep = Annotated[str, Depends(reusable_oauth2)]
OptionalTokenDep = Annotated[str | None, Depends(reusable_oauth2_optional)]
SkipParam = Annotated[int, Query(ge=0)]
LimitParam = Annotated[int, Query(ge=1, le=100)]


def get_current_user(session: SessionDep, token: TokenDep) -> User:
    """Decode JWT token and return the authenticated active user."""
    try:
        payload = security.decode_access_token(token)
        token_data = TokenPayload(**payload)
    except InvalidTokenError, ValidationError:
        raise UnauthorizedError("Could not validate credentials")
    user = session.get(User, token_data.sub)
    if not user:
        raise NotFoundError("User not found")
    if not user.is_active:
        raise BadRequestError("Inactive user")
    return user


def get_optional_current_user(
    session: SessionDep, token: OptionalTokenDep
) -> User | None:
    """Return the authenticated active user when a Bearer token is present, or None."""
    if not token:
        return None
    return get_current_user(session=session, token=token)


CurrentUser = Annotated[User, Depends(get_current_user)]
OptionalCurrentUser = Annotated[User | None, Depends(get_optional_current_user)]


def get_current_active_superuser(current_user: CurrentUser) -> User:
    """Ensure the authenticated user is a superuser."""
    if not current_user.is_superuser:
        raise ForbiddenError("The user doesn't have enough privileges")
    return current_user
