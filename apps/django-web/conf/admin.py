from unfold.sites import UnfoldAdminSite


class CustomAdminSite(UnfoldAdminSite):
    # Text to put at the end of each page's <title>.
    site_title = "Django Admin"

    # Text to put in each page's <h1>.
    site_header = "Django Starter"

    # Text to put at the top of the admin index page.
    index_title = "Dashboard"
