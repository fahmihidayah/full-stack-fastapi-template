from django.contrib import admin
from django.db.models import Count
from unfold.admin import ModelAdmin

from apps.categories.models import Category


@admin.register(Category)
class CategoryAdmin(ModelAdmin):
    list_display = ("name", "slug", "post_count", "created_at")
    list_display_links = ("name", "slug")
    search_fields = ("name", "slug", "description")
    prepopulated_fields = {"slug": ("name",)}
    readonly_fields = ("id", "created_at")

    def get_queryset(self, request):
        return super().get_queryset(request).annotate(_post_count=Count("posts"))

    def post_count(self, obj):
        return getattr(obj, "_post_count", obj.posts.count())

    post_count.short_description = "Posts"
    post_count.admin_order_field = "_post_count"
