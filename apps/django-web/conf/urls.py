from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from django.views.generic import TemplateView

urlpatterns = [
    path("", TemplateView.as_view(template_name="landing.html"), name="home"),
    path("", include("apps.users.urls.auth")),
    path("posts/", include("apps.posts.urls")),
    path("categories/", include("apps.categories.urls")),
    path("media-library/", include("apps.media.urls")),
    path("emails/", include("apps.emails.urls")),
    path("api/v1/categories/", include("apps.categories.api_urls")),
    path("api/v1/posts/", include("apps.posts.api_urls")),
    path("api/v1/media/", include("apps.media.api_urls")),
    path("api/v1/utils/", include("apps.emails.api_urls")),
    path("api-auth/", include("rest_framework.urls")),
    path("admin/", admin.site.urls),
]

if settings.DEBUG:
    urlpatterns += static(settings.STATIC_URL, document_root=settings.STATIC_ROOT)
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)

if settings.USE_DEBUG_TOOLBAR:
    import debug_toolbar

    urlpatterns += (path("__debug__/", include(debug_toolbar.urls)),)


if settings.ENV == "dev":
    urlpatterns += [
        path("error/403/", TemplateView.as_view(template_name="403.html")),
        path("error/404/", TemplateView.as_view(template_name="404.html")),
        path("error/500/", TemplateView.as_view(template_name="500.html")),
    ]
