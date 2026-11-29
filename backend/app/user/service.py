import uuid
from datetime import timedelta
from typing import Any

from fastapi import HTTPException

from app.core.config import settings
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

# Dummy Argon2 hash used to keep response timing uniform when a user is not found.
DUMMY_HASH = "$argon2id$v=19$m=65536,t=3,p=4$MjQyZWE1MzBjYjJlZTI0Yw$YTU4NGM5ZTZmYjE2NzZlZjY0ZWY3ZGRkY2U2OWFjNjk"


class UserService:
    """Business logic for user management and authentication."""

    def __init__(self, repo: UserRepository) -> None:
        self.repo = repo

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
            raise HTTPException(status_code=400, detail="Incorrect email or password")
        if not user.is_active:
            raise HTTPException(status_code=400, detail="Inactive user")
        expires = timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
        return Token(access_token=create_access_token(user.id, expires_delta=expires))

    def recover_password(self, *, email: str) -> None:
        """Send a password recovery email if the user exists."""
        user = self.repo.get_by_email(email)
        if not user:
            return
        token = create_password_reset_token(email=email)
        email_data = generate_reset_password_email(
            email_to=user.email, email=email, token=token
        )
        send_email(
            email_to=user.email,
            subject=email_data.subject,
            html_content=email_data.html_content,
        )

    def reset_password(self, *, token: str, new_password: str) -> None:
        """Reset password using a valid recovery token."""
        email = verify_password_reset_token(token=token)
        if not email:
            raise HTTPException(status_code=400, detail="Invalid token")
        user = self.repo.get_by_email(email)
        if not user:
            raise HTTPException(status_code=400, detail="Invalid token")
        if not user.is_active:
            raise HTTPException(status_code=400, detail="Inactive user")
        self.repo.update(
            db_user=user,
            user_in=UserUpdate(password=new_password),
            extra_data={"hashed_password": get_password_hash(new_password)},
        )

    def get_password_recovery_html(self, *, email: str) -> EmailData:
        """Generate HTML content for a password recovery email."""
        user = self.repo.get_by_email(email)
        if not user:
            raise HTTPException(
                status_code=404,
                detail="The user with this username does not exist in the system.",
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

    def create_user(self, *, user_in: UserCreate) -> User:
        """Create a new user (admin) and send welcome email if configured."""
        if self.repo.get_by_email(user_in.email):
            raise HTTPException(
                status_code=400,
                detail="The user with this email already exists in the system.",
            )
        user = self.repo.create(
            user_create=user_in,
            hashed_password=get_password_hash(user_in.password),
        )
        if settings.emails_enabled and user_in.email:
            email_data = generate_new_account_email(
                email_to=user_in.email,
                username=user_in.email,
                password=user_in.password,
            )
            send_email(
                email_to=user_in.email,
                subject=email_data.subject,
                html_content=email_data.html_content,
            )
        return user

    def create_private_user(self, *, user_in: PrivateUserCreate) -> User:
        """Create a user via the development-only private endpoint."""
        db_user = User(
            email=user_in.email,
            full_name=user_in.full_name,
            hashed_password=get_password_hash(user_in.password),
        )
        self.repo.session.add(db_user)
        self.repo.session.commit()
        return db_user

    def register_user(self, *, user_in: UserRegister) -> User:
        """Register a new user without authentication."""
        if self.repo.get_by_email(user_in.email):
            raise HTTPException(
                status_code=400,
                detail="The user with this email already exists in the system",
            )
        user_create = UserCreate.model_validate(user_in)
        return self.repo.create(
            user_create=user_create,
            hashed_password=get_password_hash(user_create.password),
        )

    def get_user_by_id(self, *, user_id: uuid.UUID, current_user: User) -> User:
        """Get a user by ID, enforcing permissions."""
        user = self.repo.get_by_id(user_id)
        if user == current_user:
            assert user is not None
            return user
        if not current_user.is_superuser:
            raise HTTPException(
                status_code=403,
                detail="The user doesn't have enough privileges",
            )
        if user is None:
            raise HTTPException(status_code=404, detail="User not found")
        return user

    def update_user_me(self, *, current_user: User, user_in: UserUpdateMe) -> User:
        """Update the authenticated user's own profile."""
        if user_in.email:
            existing = self.repo.get_by_email(user_in.email)
            if existing and existing.id != current_user.id:
                raise HTTPException(
                    status_code=409, detail="User with this email already exists"
                )
        return self.repo.update(
            db_user=current_user,
            user_in=user_in.model_dump(exclude_unset=True),
        )

    def update_password_me(self, *, current_user: User, body: UpdatePassword) -> None:
        """Update the authenticated user's own password."""
        verified, _ = verify_password(
            body.current_password, current_user.hashed_password
        )
        if not verified:
            raise HTTPException(status_code=400, detail="Incorrect password")
        if body.current_password == body.new_password:
            raise HTTPException(
                status_code=400,
                detail="New password cannot be the same as the current one",
            )
        self.repo.update_password(
            db_user=current_user,
            hashed_password=get_password_hash(body.new_password),
        )

    def delete_user_me(self, *, current_user: User) -> None:
        """Delete the authenticated user's own account."""
        if current_user.is_superuser:
            raise HTTPException(
                status_code=403,
                detail="Super users are not allowed to delete themselves",
            )
        self.repo.delete(db_user=current_user)

    def update_user(self, *, user_id: uuid.UUID, user_in: UserUpdate) -> User:
        """Update a user by ID (admin)."""
        db_user = self.repo.get_by_id(user_id)
        if not db_user:
            raise HTTPException(
                status_code=404,
                detail="The user with this id does not exist in the system",
            )
        if user_in.email:
            existing = self.repo.get_by_email(user_in.email)
            if existing and existing.id != user_id:
                raise HTTPException(
                    status_code=409, detail="User with this email already exists"
                )
        extra_data: dict[str, Any] = {}
        if user_in.password is not None:
            extra_data["hashed_password"] = get_password_hash(user_in.password)
        return self.repo.update(
            db_user=db_user, user_in=user_in, extra_data=extra_data or None
        )

    def delete_user(self, *, user_id: uuid.UUID, current_user: User) -> None:
        """Delete a user by ID (admin)."""
        user = self.repo.get_by_id(user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        if user == current_user:
            raise HTTPException(
                status_code=403,
                detail="Super users are not allowed to delete themselves",
            )
        self.repo.delete(db_user=user, delete_items=True)
