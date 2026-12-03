from django.contrib.admin.apps import AdminConfig


class JasberAdminConfig(AdminConfig):
    default_site = "apps.core.admin_site.JasberAdminSite"
