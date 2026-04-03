"""
Decorators for feature flag and plugin checks on views.
"""

from functools import wraps

from rest_framework.exceptions import PermissionDenied


def require_feature(flag_name: str):
    """
    View decorator that checks if a feature flag is enabled for the current tenant.

    Usage:
        @require_feature('new_dashboard')
        def my_view(request):
            ...

        class MyViewSet(viewsets.ModelViewSet):
            @require_feature('beta_reports')
            def list(self, request, *args, **kwargs):
                ...
    """
    def decorator(view_func):
        @wraps(view_func)
        def wrapper(request_or_self, *args, **kwargs):
            # Handle both function views and method views
            if hasattr(request_or_self, 'request'):
                # It's a ViewSet method — self is first arg
                request = request_or_self.request
            elif hasattr(request_or_self, 'nexus_tenant'):
                # It's a function view — request is first arg
                request = request_or_self
            else:
                # Fallback
                request = args[0] if args else request_or_self

            tenant = getattr(request, 'nexus_tenant', None)
            if not tenant:
                raise PermissionDenied("No tenant context.")

            from apps.nexus_core.models import FeatureFlag
            if not FeatureFlag.is_active(tenant, flag_name):
                raise PermissionDenied(
                    f"Feature '{flag_name}' is not enabled for your organisation."
                )

            return view_func(request_or_self, *args, **kwargs)
        return wrapper
    return decorator


def require_plugin(plugin_name: str):
    """
    View decorator that checks if a plugin is active for the current tenant.

    Usage:
        @require_plugin('WMS')
        def wms_dashboard(request):
            ...
    """
    def decorator(view_func):
        @wraps(view_func)
        def wrapper(request_or_self, *args, **kwargs):
            if hasattr(request_or_self, 'request'):
                request = request_or_self.request
            elif hasattr(request_or_self, 'nexus_tenant'):
                request = request_or_self
            else:
                request = args[0] if args else request_or_self

            tenant = getattr(request, 'nexus_tenant', None)
            if not tenant:
                raise PermissionDenied("No tenant context.")

            from apps.nexus_core.registry import PluginRegistry
            if not PluginRegistry.is_active(tenant, plugin_name):
                raise PermissionDenied(
                    f"Plugin '{plugin_name}' is not active for your organisation."
                )

            return view_func(request_or_self, *args, **kwargs)
        return wrapper
    return decorator
