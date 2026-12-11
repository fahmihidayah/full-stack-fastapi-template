import uuid
from typing import Any

from sqlmodel import Session, col, func, select

from app.user.model import User, UserCreate, UserUpdate


class UserRepository:
    """Data-access layer for User records."""

    def __init__(self, session: Session) -> None:
        self.session = session

    def get_by_id(self, user_id: uuid.UUID) -> User | None:
        """Fetch a user by ID."""
        return self.session.get(User, user_id)

    def get_by_email(self, email: str) -> User | None:
        """Fetch a user by email."""
        return self.session.exec(select(User).where(User.email == email)).first()

    def list_users(self, *, skip: int = 0, limit: int = 100) -> tuple[list[User], int]:
        """Return paginated users and total count."""
        count = self.session.exec(select(func.count()).select_from(User)).one()
        users = list(
            self.session.exec(
                select(User)
                .order_by(col(User.created_at).desc())
                .offset(skip)
                .limit(limit)
            ).all()
        )
        return users, count

    def create(self, *, user_create: UserCreate, hashed_password: str) -> User:
        """Create and persist a new user."""
        db_user = User.model_validate(
            user_create, update={"hashed_password": hashed_password}
        )
        self.session.add(db_user)
        self.session.commit()
        self.session.refresh(db_user)
        return db_user

    def create_from_model(self, *, db_user: User) -> User:
        """Persist a pre-constructed User model."""
        self.session.add(db_user)
        self.session.commit()
        self.session.refresh(db_user)
        return db_user

    def update(
        self,
        *,
        db_user: User,
        user_in: UserUpdate | dict[str, Any],
        extra_data: dict[str, Any] | None = None,
    ) -> User:
        """Update and persist an existing user."""
        update_data = (
            user_in
            if isinstance(user_in, dict)
            else user_in.model_dump(exclude_unset=True)
        )
        db_user.sqlmodel_update(update_data, update=extra_data)
        self.session.add(db_user)
        self.session.commit()
        self.session.refresh(db_user)
        return db_user

    def update_password(self, *, db_user: User, hashed_password: str) -> User:
        """Update only the user's hashed password."""
        db_user.hashed_password = hashed_password
        self.session.add(db_user)
        self.session.commit()
        self.session.refresh(db_user)
        return db_user

    def delete(self, *, db_user: User) -> None:
        """Delete a user (owned items and media rows cascade via DB foreign keys)."""
        self.session.delete(db_user)
        self.session.commit()

    def rollback(self) -> None:
        """Roll back the current session transaction."""
        self.session.rollback()
