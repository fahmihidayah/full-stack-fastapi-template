import uuid
from typing import Annotated, Any

from fastapi import APIRouter, BackgroundTasks, Depends
from fastapi.responses import HTMLResponse
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import EmailStr

from app.core.deps import (
    CurrentUser,
    LimitParam,
    SessionDep,
    SkipParam,
    get_current_active_superuser,
)
from app.core.schemas import Message
from app.media.repository import MediaRepository
from app.media.storage import StorageBackend, get_storage_backend
from app.user.model import (
    NewPassword,
    PrivateUserCreate,
    Token,
    UpdatePassword,
    UserCreate,
    UserPublic,
    UserRegister,
    UsersPublic,
    UserUpdate,
    UserUpdateMe,
)
from app.user.repository import UserRepository
from app.user.service import UserService

users_router = APIRouter(prefix="/users", tags=["users"])
auth_router = APIRouter(tags=["login"])
private_router = APIRouter(prefix="/private", tags=["private"])


def get_user_service(
    session: SessionDep,
    storage: Annotated[StorageBackend, Depends(get_storage_backend)],
) -> UserService:
    """Build UserService with its repository and media cleanup dependencies."""
    return UserService(
        repo=UserRepository(session),
        media_repo=MediaRepository(session),
        storage=storage,
    )


UserServiceDep = Annotated[UserService, Depends(get_user_service)]


# --- Auth Endpoints ---


@auth_router.post("/login/access-token")
def login_access_token(
    service: UserServiceDep,
    form_data: Annotated[OAuth2PasswordRequestForm, Depends()],
) -> Token:
    """OAuth2 compatible token login, get an access token for future requests."""
    return service.login_access_token(
        email=form_data.username, password=form_data.password
    )


@auth_router.post("/login/test-token", response_model=UserPublic)
def test_token(current_user: CurrentUser) -> Any:
    """Test access token."""
    return current_user


@auth_router.post("/password-recovery/{email}")
def recover_password(
    email: EmailStr,
    service: UserServiceDep,
    background_tasks: BackgroundTasks,
) -> Message:
    """Password Recovery."""
    service.recover_password(email=email, background_tasks=background_tasks)
    return Message(
        message="If that email is registered, we sent a password recovery link"
    )


@auth_router.post("/reset-password/")
def reset_password(service: UserServiceDep, body: NewPassword) -> Message:
    """Reset password."""
    service.reset_password(token=body.token, new_password=body.new_password)
    return Message(message="Password updated successfully")


@auth_router.post(
    "/password-recovery-html-content/{email}",
    dependencies=[Depends(get_current_active_superuser)],
    response_class=HTMLResponse,
)
def recover_password_html_content(
    email: EmailStr, service: UserServiceDep
) -> HTMLResponse:
    """HTML Content for Password Recovery."""
    email_data = service.get_password_recovery_html(email=email)
    return HTMLResponse(
        content=email_data.html_content, headers={"subject": email_data.subject}
    )


# --- User Endpoints ---


@users_router.get(
    "/",
    dependencies=[Depends(get_current_active_superuser)],
)
def read_users(
    service: UserServiceDep,
    skip: SkipParam = 0,
    limit: LimitParam = 100,
) -> UsersPublic:
    """Retrieve users."""
    return service.list_users(skip=skip, limit=limit)


@users_router.post(
    "/",
    dependencies=[Depends(get_current_active_superuser)],
    response_model=UserPublic,
)
def create_user(
    *,
    service: UserServiceDep,
    user_in: UserCreate,
    background_tasks: BackgroundTasks,
) -> Any:
    """Create new user."""
    return service.create_user(user_in=user_in, background_tasks=background_tasks)


@users_router.patch("/me", response_model=UserPublic)
def update_user_me(
    *, service: UserServiceDep, user_in: UserUpdateMe, current_user: CurrentUser
) -> Any:
    """Update own user."""
    return service.update_user_me(current_user=current_user, user_in=user_in)


@users_router.patch("/me/password")
def update_password_me(
    *, service: UserServiceDep, body: UpdatePassword, current_user: CurrentUser
) -> Message:
    """Update own password."""
    service.update_password_me(current_user=current_user, body=body)
    return Message(message="Password updated successfully")


@users_router.get("/me", response_model=UserPublic)
def read_user_me(current_user: CurrentUser) -> Any:
    """Get current user."""
    return current_user


@users_router.delete("/me")
def delete_user_me(service: UserServiceDep, current_user: CurrentUser) -> Message:
    """Delete own user."""
    service.delete_user_me(current_user=current_user)
    return Message(message="User deleted successfully")


@users_router.post("/signup", response_model=UserPublic)
def register_user(service: UserServiceDep, user_in: UserRegister) -> Any:
    """Create new user without the need to be logged in."""
    return service.register_user(user_in=user_in)


@users_router.get("/{user_id}", response_model=UserPublic)
def read_user_by_id(
    user_id: uuid.UUID, service: UserServiceDep, current_user: CurrentUser
) -> Any:
    """Get a specific user by id."""
    return service.get_user_by_id(user_id=user_id, current_user=current_user)


@users_router.patch(
    "/{user_id}",
    dependencies=[Depends(get_current_active_superuser)],
    response_model=UserPublic,
)
def update_user(
    *, service: UserServiceDep, user_id: uuid.UUID, user_in: UserUpdate
) -> Any:
    """Update a user."""
    return service.update_user(user_id=user_id, user_in=user_in)


@users_router.delete("/{user_id}", dependencies=[Depends(get_current_active_superuser)])
def delete_user(
    service: UserServiceDep, current_user: CurrentUser, user_id: uuid.UUID
) -> Message:
    """Delete a user."""
    service.delete_user(user_id=user_id, current_user=current_user)
    return Message(message="User deleted successfully")


# --- Private Dev Endpoint ---


@private_router.post("/users/", response_model=UserPublic)
def create_private_user(user_in: PrivateUserCreate, service: UserServiceDep) -> Any:
    """Create a new user (development only)."""
    return service.create_private_user(user_in=user_in)
