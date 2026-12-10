from types import SimpleNamespace

from django.contrib import admin
from django.test import RequestFactory

from conf.admin import CustomAdminSite


def _make_admin_request(path="/admin/"):
    request = RequestFactory().get(path)
    request.user = SimpleNamespace(
        is_active=True,
        is_staff=True,
        is_superuser=True,
        has_module_perms=lambda app_label: True,
        has_perm=lambda perm, obj=None: True,
    )
    return request


def test_admin_site_uses_custom_admin_site():
    assert isinstance(admin.site, CustomAdminSite)


def test_admin_app_list_groups_content_models():
    request = _make_admin_request()
    app_list = admin.site.get_app_list(request)

    app_labels = [app["app_label"] for app in app_list]
    assert "content" in app_labels
    assert "posts" not in app_labels
    assert "categories" not in app_labels
    assert "media" not in app_labels

    content_app = next(app for app in app_list if app["app_label"] == "content")
    assert content_app["name"] == "Content"
    assert [model["object_name"] for model in content_app["models"]] == [
        "Post",
        "Category",
        "Media",
    ]


def test_unfold_sidebar_groups_content_items():
    request = _make_admin_request("/admin/posts/post/")
    sidebar = admin.site.get_sidebar_list(request)

    content_group = next(group for group in sidebar if str(group["title"]) == "Content")
    items = [
        (str(item["title"]), str(item["link"]), item["has_permission"])
        for item in content_group["items"]
    ]
    assert items == [
        ("Posts", "/admin/posts/post/", True),
        ("Categories", "/admin/categories/category/", True),
        ("Media", "/admin/media/media/", True),
    ]
    assert content_group["items"][0]["active"] is True
