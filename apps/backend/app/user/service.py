import logging
import uuid
from datetime import timedelta
from typing import Any

from fastapi import BackgroundTasks
from sqlalchemy.exc import IntegrityError

from app.core.config import settings
from app.core.exceptions import (
    BadRequestError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
)
from app.core.security import (
    create_access_token,
    create_password_reset_token,
    get_password_hash,
    verify_password,
    verify_password_reset_token,
)
from app.email.service import (
    EmailData,
    generate_new_account_email,
    generate_reset_password_email,
    send_email,
)
from app.media.repository import MediaRepository
from app.media.storage import StorageBackend
from app.user.model import (
    PrivateUserCreate,
    Token,
    UpdatePassword,
    User,
    UserCreate,
    UserPublic,
    UserRegister,
    UsersPublic,
    UserUpdate,
    UserUpdateMe,
)
from app.user.repository import UserRepository

logger = logging.getLogger(__name__)

# Dummy Argon2 hash used to keep response timing uniform when a user is not found.
DUMMY_HASH = "$argon2id$v=19$m=65536,t=3,p=4$MjQyZWE1MzBjYjJlZTI0Yw$YTU4NGM5ZTZmYjE2NzZlZjY0ZWY3ZGRkY2U2OWFjNjk"


class UserService:
    """Business logic for user management and authentication."""

    def __init__(
        self,
        repo: UserRepository,
        *,
        media_repo: MediaRepository | None = None,
        storage: StorageBackend | None = None,
    ) -> None:
        self.repo = repo
        self.media_repo = media_repo
        self.storage = storage

    def _dispatch_email(
        self,
        *,
        email_to: str,
        email_data: EmailData,
        background_tasks: BackgroundTasks | None = None,
    ) -> None:
        if background_tasks is not None:
            background_tasks.add_task(
                send_email,
                email_to=email_to,
                subject=email_data.subject,
                html_content=email_data.html_content,
            )
        else:
            send_email(
                email_to=email_to,
                subject=email_data.subject,
                html_content=email_data.html_content,
            )

    def _delete_user_and_media(self, *, db_user: User) -> None:
        storage_keys: list[str] = []
        if self.media_repo is not None and self.storage is not None:
            storage_keys = self.media_repo.list_storage_keys_by_owner(db_user.id)
        self.repo.delete(db_user=db_user)
        if self.storage is not None:
            for key in storage_keys:
                try:
                    self.storage.delete(key=key)
                except Exception:
                    logger.warning(
                        "Failed to delete orphaned media file %s for deleted user %s",
                        key,
                        db_user.id,
                        exc_info=True,
                    )

    # --- Auth ---

    def authenticate(self, *, email: str, password: str) -> User | None:
        """Verify credentials and upgrade legacy password hashes if needed."""
        db_user = self.repo.get_by_email(email)
        if not db_user:
            verify_password(password, DUMMY_HASH)
            return None
        verified, updated_hash = verify_password(password, db_user.hashed_password)
        if not verified:
            return None
        if updated_hash:
            self.repo.update_password(db_user=db_user, hashed_password=updated_hash)
        return db_user

    def login_access_token(self, *, email: str, password: str) -> Token:
        """Authenticate user and return a JWT access token."""
        user = self.authenticate(email=email, password=password)
        if not user:
            raise BadRequestError("Incorrect email or password")
        if not user.is_active:
            raise BadRequestError("Inactive user")
        expires = timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
        return Token(access_token=create_access_token(user.id, expires_delta=expires))

    def recover_password(
        self, *, email: str, background_tasks: BackgroundTasks | None = None
    ) -> None:
        """Send a password recovery email if the user exists."""
        user = self.repo.get_by_email(email)
        if not user:
            return
        token = create_password_reset_token(email=email)
        email_data = generate_reset_password_email(
            email_to=user.email, email=email, token=token
        )
        self._dispatch_email(
            email_to=user.email,
            email_data=email_data,
            background_tasks=background_tasks,
        )

    def reset_password(self, *, token: str, new_password: str) -> None:
        """Reset password using a valid recovery token."""
        email = verify_password_reset_token(token=token)
        if not email:
            raise BadRequestError("Invalid token")
        user = self.repo.get_by_email(email)
        if not user:
            raise BadRequestError("Invalid token")
        if not user.is_active:
            raise BadRequestError("Inactive user")
        self.repo.update_password(
            db_user=user,
            hashed_password=get_password_hash(new_password),
        )

    def get_password_recovery_html(self, *, email: str) -> EmailData:
        """Generate HTML content for a password recovery email."""
        user = self.repo.get_by_email(email)
        if not user:
            raise NotFoundError(
                "The user with this username does not exist in the system."
            )
        token = create_password_reset_token(email=email)
        return generate_reset_password_email(
            email_to=user.email, email=email, token=token
        )

    # --- Users ---

    def list_users(self, *, skip: int = 0, limit: int = 100) -> UsersPublic:
        """List users with pagination."""
        users, count = self.repo.list_users(skip=skip, limit=limit)
        return UsersPublic(
            data=[UserPublic.model_validate(u) for u in users],
            count=count,
        )

    def create_user(
        self,
        *,
        user_in: UserCreate,
        background_tasks: BackgroundTasks | None = None,
    ) -> User:
        """Create a new user (admin) and send welcome email if configured."""
        if self.repo.get_by_email(user_in.email):
            raise BadRequestError(
                "The user with this email already exists in the system."
            )
        try:
            user = self.repo.create(
                user_create=user_in,
                hashed_password=get_password_hash(user_in.password),
            )
        except IntegrityError:
            self.repo.rollback()
            raise BadRequestError(
                "The user with this email already exists in the system."
            )
        if settings.emails_enabled and user_in.email:
            email_data = generate_new_account_email(
                email_to=user_in.email,
                username=user_in.email,
                password=user_in.password,
            )
            self._dispatch_email(
                email_to=user_in.email,
                email_data=email_data,
                background_tasks=background_tasks,
            )
        return user

    def create_private_user(self, *, user_in: PrivateUserCreate) -> User:
        """Create a user via the development-only private endpoint."""
        db_user = User(
            email=user_in.email,
            full_name=user_in.full_name,
            hashed_password=get_password_hash(user_in.password),
        )
        try:
            return self.repo.create_from_model(db_user=db_user)
        except IntegrityError:
            self.repo.rollback()
            raise ConflictError("User with this email already exists")

    def register_user(self, *, user_in: UserRegister) -> User:
        """Register a new user without authentication."""
        if self.repo.get_by_email(user_in.email):
            raise BadRequestError(
                "The user with this email already exists in the system"
            )
        user_create = UserCreate.model_validate(user_in)
        try:
            return self.repo.create(
                user_create=user_create,
                hashed_password=get_password_hash(user_create.password),
            )
        except IntegrityError:
            self.repo.rollback()
            raise BadRequestError(
                "The user with this email already exists in the system"
            )

    def get_user_by_id(self, *, user_id: uuid.UUID, current_user: User) -> User:
        """Get a user by ID, enforcing permissions."""
        user = self.repo.get_by_id(user_id)
        if user == current_user:
            assert user is not None
            return user
        if not current_user.is_superuser:
            raise ForbiddenError("The user doesn't have enough privileges")
        if user is None:
            raise NotFoundError("User not found")
        return user

    def update_user_me(self, *, current_user: User, user_in: UserUpdateMe) -> User:
        """Update the authenticated user's own profile."""
        if user_in.email:
            existing = self.repo.get_by_email(user_in.email)
            if existing and existing.id != current_user.id:
                raise ConflictError("User with this email already exists")
        try:
            return self.repo.update(
                db_user=current_user,
                user_in=user_in.model_dump(exclude_unset=True),
            )
        except IntegrityError:
            self.repo.rollback()
            raise ConflictError("User with this email already exists")

    def update_password_me(self, *, current_user: User, body: UpdatePassword) -> None:
        """Update the authenticated user's own password."""
        verified, _ = verify_password(
            body.current_password, current_user.hashed_password
        )
        if not verified:
            raise BadRequestError("Incorrect password")
        if body.current_password == body.new_password:
            raise BadRequestError("New password cannot be the same as the current one")
        self.repo.update_password(
            db_user=current_user,
            hashed_password=get_password_hash(body.new_password),
        )

    def delete_user_me(self, *, current_user: User) -> None:
        """Delete the authenticated user's own account."""
        if current_user.is_superuser:
            raise ForbiddenError("Super users are not allowed to delete themselves")
        self._delete_user_and_media(db_user=current_user)

    def update_user(self, *, user_id: uuid.UUID, user_in: UserUpdate) -> User:
        """Update a user by ID (admin)."""
        db_user = self.repo.get_by_id(user_id)
        if not db_user:
            raise NotFoundError("The user with this id does not exist in the system")
        if user_in.email:
            existing = self.repo.get_by_email(user_in.email)
            if existing and existing.id != user_id:
                raise ConflictError("User with this email already exists")
        extra_data: dict[str, Any] = {}
        if user_in.password is not None:
            extra_data["hashed_password"] = get_password_hash(user_in.password)
        try:
            return self.repo.update(
                db_user=db_user, user_in=user_in, extra_data=extra_data or None
            )
        except IntegrityError:
            self.repo.rollback()
            raise ConflictError("User with this email already exists")

    def delete_user(self, *, user_id: uuid.UUID, current_user: User) -> None:
        """Delete a user by ID (admin)."""
        user = self.repo.get_by_id(user_id)
        if not user:
            raise NotFoundError("User not found")
        if user == current_user:
            raise ForbiddenError("Super users are not allowed to delete themselves")
        self._delete_user_and_media(db_user=user)
