from django.urls import reverse
from unfold.sites import UnfoldAdminSite


class CustomAdminSite(UnfoldAdminSite):
    # Text to put at the end of each page's <title>.
    site_title = "Django Admin"

    # Text to put in each page's <h1>.
    site_header = "Django Starter"

    # Text to put at the top of the admin index page.
    index_title = "Dashboard"

    CONTENT_APP_LABELS = ("posts", "categories", "media")

    def get_app_list(self, request):
        app_list = super().get_app_list(request)

        content_apps_by_label = {}
        grouped_app_list = []

        for app in app_list:
            if app["app_label"] in self.CONTENT_APP_LABELS:
                content_apps_by_label[app["app_label"]] = app
            else:
                grouped_app_list.append(app)

        content_models = []
        for label in self.CONTENT_APP_LABELS:
            app = content_apps_by_label.get(label)
            if app:
                content_models.extend(app["models"])

        if content_models:
            grouped_app_list.insert(
                0,
                {
                    "name": "Content",
                    "app_label": "content",
                    "app_url": reverse(f"{self.name}:index"),
                    "has_module_perms": any(
                        app.get("has_module_perms", False)
                        for app in content_apps_by_label.values()
                    ),
                    "models": content_models,
                },
            )

        return grouped_app_list
