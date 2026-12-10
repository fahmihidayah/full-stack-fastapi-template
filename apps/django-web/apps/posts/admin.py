from django.contrib import admin
from django.utils import timezone
from unfold.admin import ModelAdmin

from apps.posts.models import Post, PostStatus


@admin.register(Post)
class PostAdmin(ModelAdmin):
    list_display = (
        "title",
        "category",
        "author",
        "status",
        "reading_time",
        "published_at",
        "updated_at",
    )
    list_display_links = ("title",)
    list_filter = ("status", "category", "created_at", "published_at")
    search_fields = ("title", "excerpt", "content", "author__email")
    readonly_fields = ("id", "excerpt", "reading_time", "published_at", "created_at", "updated_at")
    actions = ["publish_selected", "mark_as_draft"]

    fieldsets = (
        (None, {"fields": ("title", "category", "author", "status")}),
        ("Content", {"fields": ("content", "excerpt", "reading_time")}),
        ("Timestamps", {"fields": ("published_at", "created_at", "updated_at")}),
    )

    def publish_selected(self, request, queryset):
        now = timezone.now()
        updated = 0
        for post in queryset:
            if post.status != PostStatus.PUBLISHED:
                post.status = PostStatus.PUBLISHED
                if post.published_at is None:
                    post.published_at = now
                post.save()
                updated += 1
        self.message_user(request, f"Published {updated} post(s).")

    publish_selected.short_description = "Publish selected posts"

    def mark_as_draft(self, request, queryset):
        updated = queryset.update(status=PostStatus.DRAFT, published_at=None)
        self.message_user(request, f"Marked {updated} post(s) as draft.")

    mark_as_draft.short_description = "Mark selected posts as draft"
