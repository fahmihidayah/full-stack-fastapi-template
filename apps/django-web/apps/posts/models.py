import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.posts.content import build_excerpt, extract_text, reading_time_minutes


class PostStatus(models.TextChoices):
    """Publication status of a post."""

    DRAFT = "draft", "Draft"
    PUBLISHED = "published", "Published"


class Post(models.Model):
    """Database model for rich-text (Lexical JSON) posts."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=255)
    content = models.TextField()
    excerpt = models.CharField(max_length=300, blank=True, null=True)
    reading_time = models.PositiveIntegerField(default=1)
    status = models.CharField(
        max_length=20,
        choices=PostStatus.choices,
        default=PostStatus.DRAFT,
        db_index=True,
    )
    category = models.ForeignKey(
        "categories.Category",
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="posts",
    )
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="posts",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    published_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Post"
        verbose_name_plural = "Posts"

    def __str__(self) -> str:
        return self.title

    def apply_derived_fields(self) -> None:
        plain_text = extract_text(self.content)
        self.excerpt = build_excerpt(plain_text)
        self.reading_time = reading_time_minutes(plain_text)

    def apply_status(self, new_status: str) -> None:
        self.status = new_status
        if new_status == PostStatus.PUBLISHED:
            if self.published_at is None:
                self.published_at = timezone.now()
        else:
            self.published_at = None

    def save(self, *args, **kwargs):
        if self.title:
            self.title = self.title.strip()
        self.apply_derived_fields()
        self.apply_status(self.status)
        super().save(*args, **kwargs)
