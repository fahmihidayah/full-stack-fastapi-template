import uuid

from app.category.model import (
    CategoriesPublic,
    Category,
    CategoryCreate,
    CategoryPublic,
    CategoryUpdate,
    slugify,
)
from app.category.repository import CategoryRepository
from app.core.exceptions import BadRequestError, ConflictError, NotFoundError


class CategoryService:
    """Business logic for category management."""

    def __init__(self, repo: CategoryRepository) -> None:
        self.repo = repo

    def list_categories(self, *, skip: int = 0, limit: int = 100) -> CategoriesPublic:
        """List categories."""
        categories, count = self.repo.list_categories(skip=skip, limit=limit)
        return CategoriesPublic(
            data=[CategoryPublic.model_validate(c) for c in categories],
            count=count,
        )

    def get_category(self, *, category_id: uuid.UUID) -> Category:
        """Get a single category by ID."""
        category = self.repo.get_by_id(category_id)
        if not category:
            raise NotFoundError("Category not found")
        return category

    def create_category(self, *, category_in: CategoryCreate) -> Category:
        """Create a new category."""
        resolved_slug = category_in.slug or slugify(category_in.name)
        if not resolved_slug:
            raise BadRequestError("Category slug could not be generated from name")
        if self.repo.get_by_name(category_in.name):
            raise ConflictError("Category with this name already exists")
        if self.repo.get_by_slug(resolved_slug):
            raise ConflictError("Category with this slug already exists")
        category = Category(
            name=category_in.name,
            slug=resolved_slug,
            description=category_in.description,
        )
        return self.repo.save(category)

    def update_category(
        self, *, category_id: uuid.UUID, category_in: CategoryUpdate
    ) -> Category:
        """Update an existing category."""
        category = self.get_category(category_id=category_id)
        update_data = {
            k: v
            for k, v in category_in.model_dump(exclude_unset=True).items()
            if v is not None
        }
        if "name" in update_data:
            existing = self.repo.get_by_name(update_data["name"])
            if existing and existing.id != category.id:
                raise ConflictError("Category with this name already exists")
        if "slug" in update_data:
            existing = self.repo.get_by_slug(update_data["slug"])
            if existing and existing.id != category.id:
                raise ConflictError("Category with this slug already exists")
        category.sqlmodel_update(update_data)
        return self.repo.save(category)

    def delete_category(self, *, category_id: uuid.UUID) -> None:
        """Delete a category if it has no associated posts."""
        category = self.get_category(category_id=category_id)
        if self.repo.count_posts(category.id) > 0:
            raise ConflictError(
                "Cannot delete category with existing posts"
            )
        self.repo.delete(category)
