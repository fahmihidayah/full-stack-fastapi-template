from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from jwt.exceptions import InvalidTokenError
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher
from pwdlib.hashers.bcrypt import BcryptHasher

from app.core.config import settings

password_hash = PasswordHash(
    (
        Argon2Hasher(),
        BcryptHasher(),
    )
)

ALGORITHM = "HS256"
TOKEN_TYPE_ACCESS = "access"
TOKEN_TYPE_PASSWORD_RESET = "password_reset"


def create_access_token(subject: str | Any, expires_delta: timedelta) -> str:
    """Create a signed JWT access token."""
    expire = datetime.now(UTC) + expires_delta
    to_encode = {"exp": expire, "sub": str(subject), "type": TOKEN_TYPE_ACCESS}
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=ALGORITHM)


def decode_access_token(token: str) -> dict[str, Any]:
    """Decode and validate a signed JWT access token."""
    payload: dict[str, Any] = jwt.decode(
        token, settings.SECRET_KEY, algorithms=[ALGORITHM]
    )
    if payload.get("type") != TOKEN_TYPE_ACCESS:
        raise InvalidTokenError("Invalid token type")
    return payload


def create_password_reset_token(email: str) -> str:
    """Create a signed JWT token for password recovery."""
    delta = timedelta(hours=settings.EMAIL_RESET_TOKEN_EXPIRE_HOURS)
    now = datetime.now(UTC)
    expires = now + delta
    return jwt.encode(
        {
            "exp": expires.timestamp(),
            "nbf": now,
            "sub": email,
            "type": TOKEN_TYPE_PASSWORD_RESET,
        },
        settings.SECRET_KEY,
        algorithm=ALGORITHM,
    )


def verify_password_reset_token(token: str) -> str | None:
    """Verify a password recovery token and return the subject email, or None."""
    try:
        decoded_token = jwt.decode(token, settings.SECRET_KEY, algorithms=[ALGORITHM])
        if decoded_token.get("type") != TOKEN_TYPE_PASSWORD_RESET:
            return None
        sub = decoded_token.get("sub")
        return str(sub) if sub else None
    except InvalidTokenError:
        return None


def verify_password(
    plain_password: str, hashed_password: str
) -> tuple[bool, str | None]:
    """Verify a plain password against a hash, returning (verified, updated_hash)."""
    return password_hash.verify_and_update(plain_password, hashed_password)


def get_password_hash(password: str) -> str:
    """Hash a plain password using the configured password hasher."""
    return password_hash.hash(password)
