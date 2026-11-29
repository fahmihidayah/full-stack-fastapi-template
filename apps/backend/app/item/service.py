import uuid

from fastapi import HTTPException

from app.item.model import Item, ItemCreate, ItemPublic, ItemsPublic, ItemUpdate
from app.item.repository import ItemRepository
from app.user.model import User


class ItemService:
    """Business logic for item management."""

    def __init__(self, repo: ItemRepository) -> None:
        self.repo = repo

    def _get_authorized_item(self, *, item_id: uuid.UUID, current_user: User) -> Item:
        """Fetch item and verify existence and ownership."""
        item = self.repo.get_by_id(item_id)
        if not item:
            raise HTTPException(status_code=404, detail="Item not found")
        if not current_user.is_superuser and item.owner_id != current_user.id:
            raise HTTPException(status_code=403, detail="Not enough permissions")
        return item

    def list_items(
        self, *, current_user: User, skip: int = 0, limit: int = 100
    ) -> ItemsPublic:
        """List items visible to the current user."""
        owner_id = None if current_user.is_superuser else current_user.id
        items, count = self.repo.list_items(owner_id=owner_id, skip=skip, limit=limit)
        return ItemsPublic(
            data=[ItemPublic.model_validate(item) for item in items],
            count=count,
        )

    def get_item(self, *, item_id: uuid.UUID, current_user: User) -> Item:
        """Get a single item by ID."""
        return self._get_authorized_item(item_id=item_id, current_user=current_user)

    def create_item(self, *, item_in: ItemCreate, current_user: User) -> Item:
        """Create a new item for the current user."""
        return self.repo.create(item_in=item_in, owner_id=current_user.id)

    def update_item(
        self, *, item_id: uuid.UUID, item_in: ItemUpdate, current_user: User
    ) -> Item:
        """Update an existing item."""
        item = self._get_authorized_item(item_id=item_id, current_user=current_user)
        return self.repo.update(db_item=item, item_in=item_in)

    def delete_item(self, *, item_id: uuid.UUID, current_user: User) -> None:
        """Delete an existing item."""
        item = self._get_authorized_item(item_id=item_id, current_user=current_user)
        self.repo.delete(db_item=item)
