from django.contrib import admin
from django.contrib.auth import models as base_models
from django.contrib.auth.admin import UserAdmin as CoreUserAdmin
from unfold.admin import ModelAdmin
from unfold.forms import AdminPasswordChangeForm, UserChangeForm, UserCreationForm

from . import models


@admin.register(models.User)
class UserAdmin(CoreUserAdmin, ModelAdmin):
    form = UserChangeForm
    add_form = UserCreationForm
    change_password_form = AdminPasswordChangeForm
    ordering = ["id"]
    list_display = (
        "id",
        "email",
        "is_active",
        "is_superuser",
        "last_login",
        "date_joined",
    )
    list_display_links = ("id", "email")
    list_filter = ("is_active", "is_staff", "is_superuser", "last_login", "date_joined")
    search_fields = ("email",)

    fieldsets = (
        (None, {"fields": ("email", "password")}),
        ("Permissions", {"fields": ("is_active", "is_staff", "is_superuser")}),
        ("Important dates", {"fields": ("last_login", "date_joined")}),
    )

    add_fieldsets = (
        (
            "Authentication",
            {
                "fields": ("email", "password1", "password2"),
            },
        ),
    )


admin.site.unregister(base_models.Group)


@admin.register(models.Group)
class GroupAdmin(ModelAdmin):
    list_display = ("id", "name")
    list_display_links = ("id", "name")
    search_fields = ("name",)
