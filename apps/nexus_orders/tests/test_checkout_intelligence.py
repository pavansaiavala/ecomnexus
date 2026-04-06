import json

import pytest
from django.core.cache import cache

from apps.nexus_core.models import TenantSettings
from apps.nexus_orders.services.checkout_intelligence import (
    CheckoutIntelligence,
    InvalidCheckoutToken,
)


@pytest.mark.django_db
class TestCheckoutIntelligence:
    def test_assess_returns_checkout_token_when_valid(self, public_tenant):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        result = CheckoutIntelligence.assess(
            tenant=tenant,
            customer=None,
            cart_items=[{"sku": "TEST001", "quantity": 1, "product_id": None}],
            pincode="400001",
            payment_method="COD",
            order_value_paise=50000,
        )
        assert result["allowed"] is True
        assert result["checkout_token"] is not None

    def test_assess_sets_cod_allowed_false_when_value_exceeds_limit(self, public_tenant):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        TenantSettings.set(tenant, 'cod_max_order_value_paise', 10000, 'INTEGER')
        result = CheckoutIntelligence.assess(
            tenant=tenant,
            customer=None,
            cart_items=[{"sku": "TEST001", "quantity": 1}],
            pincode="400001",
            payment_method="COD",
            order_value_paise=50000,
        )
        assert result["cod_allowed"] is False
        assert "ORDER_EXCEEDS_COD_LIMIT" in result["risk_flags"]

    def test_assess_sets_cod_allowed_false_for_blacklisted_pincode(self, public_tenant):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        TenantSettings.set(tenant, 'cod_blacklist_pincodes', json.dumps(["110001"]), 'JSON')
        result = CheckoutIntelligence.assess(
            tenant=tenant,
            customer=None,
            cart_items=[{"sku": "TEST001", "quantity": 1}],
            pincode="110001",
            payment_method="COD",
            order_value_paise=5000,
        )
        assert result["cod_allowed"] is False
        assert "PINCODE_COD_BLACKLISTED" in result["risk_flags"]

    def test_assess_sets_cod_allowed_false_for_customer_with_refusals(self, public_tenant, customer_factory):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        customer = customer_factory(tenant=tenant, cod_refused_count=3)
        result = CheckoutIntelligence.assess(
            tenant=tenant,
            customer=customer,
            cart_items=[{"sku": "TEST001", "quantity": 1}],
            pincode="400001",
            payment_method="COD",
            order_value_paise=5000,
        )
        assert result["cod_allowed"] is False
        assert "HIGH_COD_REFUSAL_HISTORY" in result["risk_flags"]

    def test_validate_and_consume_token_returns_data_for_valid_token(self, public_tenant):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        token = "test_token_123"
        token_data = {
            "tenant_id": str(tenant.id),
            "cart_hash": "abc123",
        }
        cache.set(f"checkout_token:{token}", token_data, timeout=60)

        result = CheckoutIntelligence.validate_and_consume_token(token, str(tenant.id))
        assert result["tenant_id"] == str(tenant.id)

    def test_validate_and_consume_token_deletes_token_after_use(self, public_tenant):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        token = "test_token_456"
        token_data = {"tenant_id": str(tenant.id), "cart_hash": "abc123"}
        cache.set(f"checkout_token:{token}", token_data, timeout=60)

        CheckoutIntelligence.validate_and_consume_token(token, str(tenant.id))

        # Token should be deleted
        assert cache.get(f"checkout_token:{token}") is None

    def test_validate_and_consume_token_raises_for_expired_token(self, public_tenant):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        with pytest.raises(InvalidCheckoutToken):
            CheckoutIntelligence.validate_and_consume_token("expired_token", str(tenant.id))

    def test_validate_and_consume_token_raises_for_tenant_mismatch(self, public_tenant):
        from apps.nexus_core.tests.factories import TenantFactory
        tenant = TenantFactory()
        tenant_b = TenantFactory()
        token = "test_token_789"
        token_data = {"tenant_id": str(tenant.id), "cart_hash": "abc123"}
        cache.set(f"checkout_token:{token}", token_data, timeout=60)

        with pytest.raises(InvalidCheckoutToken):
            CheckoutIntelligence.validate_and_consume_token(token, str(tenant_b.id))
