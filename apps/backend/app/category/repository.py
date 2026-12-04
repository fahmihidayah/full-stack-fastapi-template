import uuid

from sqlmodel import Session, col, func, select

from app.category.model import Category
from app.post.model import Post


class CategoryRepository:
    """Data-access layer for Category records."""

    def __init__(self, session: Session) -> None:
        self.session = session

    def get_by_id(self, category_id: uuid.UUID) -> Category | None:
        """Fetch a category by ID."""
        return self.session.get(Category, category_id)

    def get_by_name(self, name: str) -> Category | None:
        """Fetch a category by name."""
        return self.session.exec(select(Category).where(Category.name == name)).first()

    def get_by_slug(self, slug: str) -> Category | None:
        """Fetch a category by slug."""
        return self.session.exec(select(Category).where(Category.slug == slug)).first()

    def list_categories(
        self, *, skip: int = 0, limit: int = 100
    ) -> tuple[list[Category], int]:
        """Return paginated categories ordered by name and total count."""
        count = self.session.exec(select(func.count()).select_from(Category)).one()
        rows = list(
            self.session.exec(
                select(Category).order_by(col(Category.name)).offset(skip).limit(limit)
            ).all()
        )
        return rows, count

    def count_posts(self, category_id: uuid.UUID) -> int:
        """Count posts referencing the given category."""
        return self.session.exec(
            select(func.count())
            .select_from(Post)
            .where(Post.category_id == category_id)
        ).one()

    def save(self, category: Category) -> Category:
        """Persist a new or updated category."""
        self.session.add(category)
        self.session.commit()
        self.session.refresh(category)
        return category

    def delete(self, category: Category) -> None:
        """Delete a category."""
        self.session.delete(category)
        self.session.commit()
