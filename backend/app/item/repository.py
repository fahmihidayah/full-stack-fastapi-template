import uuid

from sqlmodel import Session, col, func, select

from app.item.model import Item, ItemCreate, ItemUpdate


class ItemRepository:
    """Data-access layer for Item records."""

    def __init__(self, session: Session) -> None:
        self.session = session

    def get_by_id(self, item_id: uuid.UUID) -> Item | None:
        """Fetch an item by ID."""
        return self.session.get(Item, item_id)

    def list_items(
        self, *, owner_id: uuid.UUID | None = None, skip: int = 0, limit: int = 100
    ) -> tuple[list[Item], int]:
        """Return paginated items (optionally filtered by owner) and total count."""
        count_stmt = select(func.count()).select_from(Item)
        stmt = select(Item)

        if owner_id is not None:
            count_stmt = count_stmt.where(Item.owner_id == owner_id)
            stmt = stmt.where(Item.owner_id == owner_id)

        count = self.session.exec(count_stmt).one()
        items = list(
            self.session.exec(
                stmt.order_by(col(Item.created_at).desc()).offset(skip).limit(limit)
            ).all()
        )
        return items, count

    def create(self, *, item_in: ItemCreate, owner_id: uuid.UUID) -> Item:
        """Create and persist a new item."""
        db_item = Item.model_validate(item_in, update={"owner_id": owner_id})
        self.session.add(db_item)
        self.session.commit()
        self.session.refresh(db_item)
        return db_item

    def update(self, *, db_item: Item, item_in: ItemUpdate) -> Item:
        """Update and persist an existing item."""
        db_item.sqlmodel_update(item_in.model_dump(exclude_unset=True))
        self.session.add(db_item)
        self.session.commit()
        self.session.refresh(db_item)
        return db_item

    def delete(self, *, db_item: Item) -> None:
        """Delete an item."""
        self.session.delete(db_item)
        self.session.commit()
