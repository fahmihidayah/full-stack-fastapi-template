from typing import Any, Dict, List, Optional, Tuple
from uuid import UUID

from django.db.models import Count

from apps.categories.models import Category, slugify_category
from apps.misc.exceptions import BadRequestError, ConflictError, NotFoundError

_UNSET = object()


def serialize_category(category: Category) -> Dict[str, Any]:
    """Serialize a Category instance to a public dict matching backend."""
    return {
        "id": str(category.id),
        "name": category.name,
        "slug": category.slug,
        "description": category.description,
        "created_at": category.created_at.isoformat() if category.created_at else None,
    }


def _validate_name(value: Any) -> str:
    if not isinstance(value, str) or not value.strip():
        raise BadRequestError("Category name must not be blank")
    stripped = value.strip()
    if len(stripped) > 100:
        raise BadRequestError("Category name must be at most 100 characters")
    return stripped


def _validate_slug(value: Any) -> str:
    if not isinstance(value, str):
        raise BadRequestError("Category slug must be a string")
    normalized = slugify_category(value)
    if not normalized:
        raise BadRequestError("Category slug must contain alphanumeric characters")
    if len(normalized) > 100:
        raise BadRequestError("Category slug must be at most 100 characters")
    return normalized


def _validate_description(value: Any) -> Optional[str]:
    if value is None:
        return None
    if not isinstance(value, str):
        raise BadRequestError("Category description must be a string")
    if len(value) > 255:
        raise BadRequestError("Category description must be at most 255 characters")
    return value


class CategoryService:
    """Business logic for category management."""

    @staticmethod
    def list_categories(
        *, skip: int = 0, limit: int = 100
    ) -> Tuple[List[Category], int]:
        qs = Category.objects.all().order_by("name")
        count = qs.count()
        return list(qs[skip:skip + limit]), count

    @staticmethod
    def list_categories_with_counts() -> List[Category]:
        return list(
            Category.objects.annotate(post_count=Count("posts")).order_by("name")
        )

    @staticmethod
    def get_category(*, category_id: UUID) -> Category:
        category = Category.objects.filter(id=category_id).first()
        if category is None:
            raise NotFoundError("Category not found")
        return category

    @staticmethod
    def create_category(
        *,
        name: str,
        slug: Optional[str] = None,
        description: Optional[str] = None,
    ) -> Category:
        clean_name = _validate_name(name)
        resolved_slug = (
            _validate_slug(slug) if slug is not None and slug != "" else slugify_category(clean_name)
        )
        if not resolved_slug:
            raise BadRequestError("Category slug could not be generated from name")
        clean_description = _validate_description(description)

        if Category.objects.filter(name=clean_name).exists():
            raise ConflictError("Category with this name already exists")
        if Category.objects.filter(slug=resolved_slug).exists():
            raise ConflictError("Category with this slug already exists")

        return Category.objects.create(
            name=clean_name,
            slug=resolved_slug,
            description=clean_description,
        )

    @classmethod
    def update_category(
        cls,
        *,
        category_id: UUID,
        name: Any = _UNSET,
        slug: Any = _UNSET,
        description: Any = _UNSET,
    ) -> Category:
        category = cls.get_category(category_id=category_id)
        if name is not _UNSET and name is not None:
            clean_name = _validate_name(name)
            if (
                Category.objects.filter(name=clean_name)
                .exclude(id=category.id)
                .exists()
            ):
                raise ConflictError("Category with this name already exists")
            category.name = clean_name

        if slug is not _UNSET and slug is not None:
            clean_slug = _validate_slug(slug)
            if (
                Category.objects.filter(slug=clean_slug)
                .exclude(id=category.id)
                .exists()
            ):
                raise ConflictError("Category with this slug already exists")
            category.slug = clean_slug

        if description is not _UNSET:
            category.description = _validate_description(description)

        category.save()
        return category

    @classmethod
    def delete_category(cls, *, category_id: UUID) -> None:
        category = cls.get_category(category_id=category_id)
        if category.posts.exists():
            raise ConflictError("Cannot delete category with existing posts")
        category.delete()
