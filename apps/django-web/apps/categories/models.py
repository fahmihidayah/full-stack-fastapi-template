import re
import uuid

from django.db import models

_SLUG_RE = re.compile(r"[^a-z0-9]+")


def slugify_category(value: str) -> str:
    """Convert a string into a URL-safe lowercase slug."""
    return _SLUG_RE.sub("-", value.strip().lower()).strip("-")


class Category(models.Model):
    """Database model for post categories."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=100, unique=True)
    slug = models.SlugField(max_length=100, unique=True, db_index=True)
    description = models.CharField(max_length=255, blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]
        verbose_name = "Category"
        verbose_name_plural = "Categories"

    def __str__(self) -> str:
        return self.name

    def save(self, *args, **kwargs):
        if self.name:
            self.name = self.name.strip()
        if not self.slug and self.name:
            self.slug = slugify_category(self.name)
        elif self.slug:
            self.slug = slugify_category(self.slug)
        super().save(*args, **kwargs)
