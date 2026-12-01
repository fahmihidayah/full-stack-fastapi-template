import uuid

from sqlmodel import Session, col, func, select

from app.media.model import Media, MediaUpdate


class MediaRepository:
    """Data-access layer for Media records."""

    def __init__(self, session: Session) -> None:
        self.session = session

    def get_by_id(self, media_id: uuid.UUID) -> Media | None:
        """Fetch a media record by ID."""
        return self.session.get(Media, media_id)

    def list_media(
        self,
        *,
        owner_id: uuid.UUID | None = None,
        content_type_prefix: str | None = None,
        skip: int = 0,
        limit: int = 100,
    ) -> tuple[list[Media], int]:
        """Return paginated media records and total count."""
        count_stmt = select(func.count()).select_from(Media)
        stmt = select(Media)

        if owner_id is not None:
            count_stmt = count_stmt.where(Media.owner_id == owner_id)
            stmt = stmt.where(Media.owner_id == owner_id)

        if content_type_prefix:
            pattern = f"{content_type_prefix}%"
            count_stmt = count_stmt.where(col(Media.content_type).like(pattern))
            stmt = stmt.where(col(Media.content_type).like(pattern))

        count = self.session.exec(count_stmt).one()
        items = list(
            self.session.exec(
                stmt.order_by(col(Media.created_at).desc()).offset(skip).limit(limit)
            ).all()
        )
        return items, count

    def create(self, *, media: Media) -> Media:
        """Persist a new media record."""
        self.session.add(media)
        self.session.commit()
        self.session.refresh(media)
        return media

    def update(self, *, db_media: Media, media_in: MediaUpdate) -> Media:
        """Update metadata on an existing media record."""
        db_media.sqlmodel_update(media_in.model_dump(exclude_unset=True))
        self.session.add(db_media)
        self.session.commit()
        self.session.refresh(db_media)
        return db_media

    def save(self, *, db_media: Media) -> Media:
        """Persist in-place changes to an existing media record."""
        self.session.add(db_media)
        self.session.commit()
        self.session.refresh(db_media)
        return db_media

    def delete(self, *, db_media: Media) -> None:
        """Delete a media record."""
        self.session.delete(db_media)
        self.session.commit()
