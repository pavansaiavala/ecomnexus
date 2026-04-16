from django.core.cache import cache


class SecurityService:
    """
    Platform security utilities:
    - Feature flag evaluation with Redis cache
    - Plan quota enforcement
    - Rate limit middleware helpers
    """

    FEATURE_CACHE_TTL = 300    # 5 minutes
    QUOTA_WINDOW = 'month'     # billing window

    # Default feature flags per plan
    PLAN_FEATURES = {
        'STARTER': {
            'multi_warehouse': False,
            'b2b_orders': False,
            'custom_workflows': False,
            'vendor_portal': False,
            'api_access': False,
            'custom_reports': False,
            'white_label_branding': False,
            'custom_domain': False,
            'sso_integration': False,
            'ai_sales_intelligence': False,
            'advanced_fraud_detection': False,
            'compliance_reports': False,
            'dedicated_support': False,
            'audit_log_export': False,
            'store_fulfillment': False,
            'custom_roles': False,
            'ip_allowlist': False,
        },
        'GROWTH': {
            'multi_warehouse': True,
            'b2b_orders': True,
            'custom_workflows': True,
            'vendor_portal': True,
            'api_access': True,
            'custom_reports': True,
            'white_label_branding': False,
            'custom_domain': False,
            'sso_integration': False,
            'ai_sales_intelligence': True,
            'advanced_fraud_detection': True,
            'compliance_reports': False,
            'dedicated_support': False,
            'audit_log_export': True,
            'store_fulfillment': True,
            'custom_roles': True,
            'ip_allowlist': False,
        },
        'BUSINESS': {
            'multi_warehouse': True,
            'b2b_orders': True,
            'custom_workflows': True,
            'vendor_portal': True,
            'api_access': True,
            'custom_reports': True,
            'white_label_branding': True,
            'custom_domain': True,
            'sso_integration': False,
            'ai_sales_intelligence': True,
            'advanced_fraud_detection': True,
            'compliance_reports': True,
            'dedicated_support': False,
            'audit_log_export': True,
            'store_fulfillment': True,
            'custom_roles': True,
            'ip_allowlist': False,
        },
        'ENTERPRISE': {
            'multi_warehouse': True,
            'b2b_orders': True,
            'custom_workflows': True,
            'vendor_portal': True,
            'api_access': True,
            'custom_reports': True,
            'white_label_branding': True,
            'custom_domain': True,
            'sso_integration': True,
            'ai_sales_intelligence': True,
            'advanced_fraud_detection': True,
            'compliance_reports': True,
            'dedicated_support': True,
            'audit_log_export': True,
            'store_fulfillment': True,
            'custom_roles': True,
            'ip_allowlist': True,
        },
    }

    @classmethod
    def is_feature_enabled(cls, tenant, feature_flag: str) -> bool:
        """
        Evaluate feature flag for tenant. Order:
        1. Check Redis cache (features:{tenant_id} hash)
        2. If cache miss: compute from plan defaults + tenant.plan_overrides
        3. Cache result for FEATURE_CACHE_TTL seconds
        Returns bool.
        """
        cache_key = f'features:{tenant.id}'
        features = cache.get(cache_key)

        if features is None:
            features = cls._compute_features(tenant)
            cache.set(cache_key, features, timeout=cls.FEATURE_CACHE_TTL)

        return features.get(feature_flag, False)

    @classmethod
    def _compute_features(cls, tenant) -> dict:
        """Merge plan defaults with tenant-level overrides."""
        plan = getattr(tenant, 'plan', 'STARTER')
        base = dict(cls.PLAN_FEATURES.get(plan, cls.PLAN_FEATURES['STARTER']))
        overrides = getattr(tenant, 'plan_overrides', {}) or {}
        base.update(overrides)
        return base

    @classmethod
    def invalidate_feature_cache(cls, tenant_id):
        cache.delete(f'features:{tenant_id}')

    @classmethod
    def check_quota(cls, tenant, quota_type: str) -> tuple:
        """
        Check if tenant is within quota for quota_type.
        quota_type: 'users' | 'skus' | 'orders_this_month'
        Returns (within_quota: bool, current_count: int, limit: int).
        """
        from django.utils import timezone

        if quota_type == 'users':
            from apps.nexus_core.models import User
            from apps.nexus_core.managers import set_current_tenant
            set_current_tenant(tenant)
            current = User.objects.filter(tenant=tenant, is_active=True).count()
            limit = getattr(tenant, 'max_users', 5)
            return current < limit, current, limit

        elif quota_type == 'skus':
            try:
                from apps.nexus_products.models import Product
                from apps.nexus_core.managers import set_current_tenant
                set_current_tenant(tenant)
                current = Product.objects.filter(
                    tenant=tenant, status='ACTIVE',
                ).count()
            except Exception:
                current = 0
            limit = getattr(tenant, 'max_skus', 500)
            return current < limit, current, limit

        elif quota_type == 'orders_this_month':
            now = timezone.now()
            counter_key = f'quota:orders:{tenant.id}:{now.year}:{now.month}'
            current = cache.get(counter_key, 0)
            limit = getattr(tenant, 'max_orders_per_month', 1000)
            return current < limit, current, limit

        return True, 0, 0

    @classmethod
    def increment_order_quota(cls, tenant):
        """Call on every new order creation to track monthly quota."""
        from django.utils import timezone
        now = timezone.now()
        counter_key = f'quota:orders:{tenant.id}:{now.year}:{now.month}'
        # Set with TTL to end of next month
        import calendar
        _, days_in_month = calendar.monthrange(now.year, now.month)
        ttl = (days_in_month - now.day + 1) * 86400 + 86400
        current = cache.get(counter_key, 0)
        cache.set(counter_key, current + 1, timeout=ttl)
