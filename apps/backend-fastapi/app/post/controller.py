import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.category.repository import CategoryRepository
from app.core.deps import (
    CurrentUser,
    LimitParam,
    OptionalCurrentUser,
    SessionDep,
    SkipParam,
)
from app.core.schemas import Message
from app.post.model import PostCreate, PostPublic, PostsPublic, PostStatus, PostUpdate
from app.post.repository import PostRepository
from app.post.service import PostService

router = APIRouter(prefix="/posts", tags=["posts"])


def get_post_service(session: SessionDep) -> PostService:
    """Build PostService with its repository dependencies."""
    return PostService(
        repo=PostRepository(session),
        category_repo=CategoryRepository(session),
    )


PostServiceDep = Annotated[PostService, Depends(get_post_service)]


@router.get("/")
def read_posts(
    service: PostServiceDep,
    current_user: OptionalCurrentUser,
    category_id: uuid.UUID | None = None,
    status: PostStatus | None = None,
    author_id: uuid.UUID | None = None,
    q: Annotated[str | None, Query(max_length=255)] = None,
    skip: SkipParam = 0,
    limit: LimitParam = 100,
) -> PostsPublic:
    """Retrieve posts visible to the current user (published only for anonymous callers)."""
    return service.list_posts(
        current_user=current_user,
        category_id=category_id,
        status=status,
        author_id=author_id,
        search=q,
        skip=skip,
        limit=limit,
    )


@router.get("/{id}")
def read_post(
    service: PostServiceDep,
    current_user: OptionalCurrentUser,
    id: uuid.UUID,
) -> PostPublic:
    """Get a post by ID."""
    return service.get_post(post_id=id, current_user=current_user)


@router.post("/")
def create_post(
    *,
    service: PostServiceDep,
    current_user: CurrentUser,
    post_in: PostCreate,
) -> PostPublic:
    """Create a new post."""
    return service.create_post(post_in=post_in, current_user=current_user)


@router.put("/{id}")
def update_post(
    *,
    service: PostServiceDep,
    current_user: CurrentUser,
    id: uuid.UUID,
    post_in: PostUpdate,
) -> PostPublic:
    """Update an existing post."""
    return service.update_post(post_id=id, post_in=post_in, current_user=current_user)


@router.delete("/{id}")
def delete_post(
    service: PostServiceDep,
    current_user: CurrentUser,
    id: uuid.UUID,
) -> Message:
    """Delete a post."""
    service.delete_post(post_id=id, current_user=current_user)
    return Message(message="Post deleted successfully")
