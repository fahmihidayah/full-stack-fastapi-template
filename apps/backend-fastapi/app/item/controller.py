import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends

from app.core.deps import CurrentUser, LimitParam, SessionDep, SkipParam
from app.core.schemas import Message
from app.item.model import ItemCreate, ItemPublic, ItemsPublic, ItemUpdate
from app.item.repository import ItemRepository
from app.item.service import ItemService

router = APIRouter(prefix="/items", tags=["items"])


def get_item_service(session: SessionDep) -> ItemService:
    """Build ItemService with its repository dependency."""
    return ItemService(repo=ItemRepository(session))


ItemServiceDep = Annotated[ItemService, Depends(get_item_service)]


@router.get("/")
def read_items(
    service: ItemServiceDep,
    current_user: CurrentUser,
    skip: SkipParam = 0,
    limit: LimitParam = 100,
) -> ItemsPublic:
    """Retrieve items."""
    return service.list_items(current_user=current_user, skip=skip, limit=limit)


@router.get("/{id}", response_model=ItemPublic)
def read_item(service: ItemServiceDep, current_user: CurrentUser, id: uuid.UUID) -> Any:
    """Get item by ID."""
    return service.get_item(item_id=id, current_user=current_user)


@router.post("/", response_model=ItemPublic)
def create_item(
    *, service: ItemServiceDep, current_user: CurrentUser, item_in: ItemCreate
) -> Any:
    """Create new item."""
    return service.create_item(item_in=item_in, current_user=current_user)


@router.put("/{id}", response_model=ItemPublic)
def update_item(
    *,
    service: ItemServiceDep,
    current_user: CurrentUser,
    id: uuid.UUID,
    item_in: ItemUpdate,
) -> Any:
    """Update an item."""
    return service.update_item(item_id=id, item_in=item_in, current_user=current_user)


@router.delete("/{id}")
def delete_item(
    service: ItemServiceDep, current_user: CurrentUser, id: uuid.UUID
) -> Message:
    """Delete an item."""
    service.delete_item(item_id=id, current_user=current_user)
    return Message(message="Item deleted successfully")
