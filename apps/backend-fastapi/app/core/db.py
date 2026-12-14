from collections.abc import Generator

from sqlmodel import Session, create_engine

from app.category.model import Category  # noqa: F401
from app.core.config import settings
from app.core.security import get_password_hash
from app.media.model import Media  # noqa: F401
from app.post.model import Post  # noqa: F401
from app.user.model import UserCreate
from app.user.repository import UserRepository

engine = create_engine(str(settings.DATABASE_URL), pool_pre_ping=True)


def get_db() -> Generator[Session]:
    """Yield a database session per request."""
    with Session(engine) as session:
        yield session


def init_db(session: Session) -> None:
    """Create the initial superuser if it does not exist."""
    repo = UserRepository(session)
    if repo.get_by_email(settings.FIRST_SUPERUSER):
        return
    user_in = UserCreate(
        email=settings.FIRST_SUPERUSER,
        password=settings.FIRST_SUPERUSER_PASSWORD,
        is_superuser=True,
    )
    repo.create(
        user_create=user_in,
        hashed_password=get_password_hash(user_in.password),
    )
