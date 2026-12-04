import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends

from app.category.model import (
    CategoriesPublic,
    CategoryCreate,
    CategoryPublic,
    CategoryUpdate,
)
from app.category.repository import CategoryRepository
from app.category.service import CategoryService
from app.core.deps import (
    CurrentUser,
    LimitParam,
    SessionDep,
    SkipParam,
    get_current_active_superuser,
)
from app.core.schemas import Message

router = APIRouter(prefix="/categories", tags=["categories"])


def get_category_service(session: SessionDep) -> CategoryService:
    """Build CategoryService with its repository dependency."""
    return CategoryService(repo=CategoryRepository(session))


CategoryServiceDep = Annotated[CategoryService, Depends(get_category_service)]


@router.get("/")
def read_categories(
    service: CategoryServiceDep,
    _current_user: CurrentUser,
    skip: SkipParam = 0,
    limit: LimitParam = 100,
) -> CategoriesPublic:
    """Retrieve categories."""
    return service.list_categories(skip=skip, limit=limit)


@router.get("/{id}", response_model=CategoryPublic)
def read_category(
    service: CategoryServiceDep,
    _current_user: CurrentUser,
    id: uuid.UUID,
) -> Any:
    """Get category by ID."""
    return service.get_category(category_id=id)


@router.post(
    "/",
    dependencies=[Depends(get_current_active_superuser)],
    response_model=CategoryPublic,
)
def create_category(
    *, service: CategoryServiceDep, category_in: CategoryCreate
) -> Any:
    """Create new category."""
    return service.create_category(category_in=category_in)


@router.put(
    "/{id}",
    dependencies=[Depends(get_current_active_superuser)],
    response_model=CategoryPublic,
)
def update_category(
    *, service: CategoryServiceDep, id: uuid.UUID, category_in: CategoryUpdate
) -> Any:
    """Update a category."""
    return service.update_category(category_id=id, category_in=category_in)


@router.delete(
    "/{id}",
    dependencies=[Depends(get_current_active_superuser)],
)
def delete_category(service: CategoryServiceDep, id: uuid.UUID) -> Message:
    """Delete a category."""
    service.delete_category(category_id=id)
    return Message(message="Category deleted successfully")
