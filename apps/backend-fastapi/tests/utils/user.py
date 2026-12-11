from fastapi.testclient import TestClient
from sqlmodel import Session

from app.core.config import settings
from app.core.security import get_password_hash
from app.user.model import User, UserCreate, UserUpdate
from app.user.repository import UserRepository
from tests.utils.utils import random_email, random_lower_string


def user_authentication_headers(
    *, client: TestClient, email: str, password: str
) -> dict[str, str]:
    data = {"username": email, "password": password}

    r = client.post(f"{settings.API_V1_STR}/login/access-token", data=data)
    response = r.json()
    auth_token = response["access_token"]
    headers = {"Authorization": f"Bearer {auth_token}"}
    return headers


def create_random_user(db: Session) -> User:
    email = random_email()
    password = random_lower_string()
    user_in = UserCreate(email=email, password=password)
    return UserRepository(db).create(
        user_create=user_in, hashed_password=get_password_hash(password)
    )


def authentication_token_from_email(
    *, client: TestClient, email: str, db: Session
) -> dict[str, str]:
    """
    Return a valid token for the user with given email.

    If the user doesn't exist it is created first.
    """
    password = random_lower_string()
    user_repo = UserRepository(db)
    user = user_repo.get_by_email(email)
    if not user:
        user_in_create = UserCreate(email=email, password=password)
        user = user_repo.create(
            user_create=user_in_create, hashed_password=get_password_hash(password)
        )
    else:
        user_in_update = UserUpdate(password=password)
        if not user.id:
            raise Exception("User id not set")
        user = user_repo.update(
            db_user=user,
            user_in=user_in_update,
            extra_data={"hashed_password": get_password_hash(password)},
        )

    return user_authentication_headers(client=client, email=email, password=password)
