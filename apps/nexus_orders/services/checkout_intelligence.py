import hashlib
import json
import secrets

from django.utils import timezone


class InvalidCheckoutToken(Exception):
    pass


class CheckoutIntelligence:

    @classmethod
    def assess(cls, tenant, customer, cart_items, pincode, payment_method, order_value_paise) -> dict:
        """
        Returns a structured assessment response.
        Generates a single-use checkout_token stored in Redis.
        """
        from django.core.cache import cache
        from apps.nexus_core.models import TenantSettings

        result = {
            "allowed": True,
            "checkout_token": None,
            "risk_score": 0,
            "risk_flags": [],
            "cod_allowed": True,
            "cod_limit_paise": 0,
            "allowed_payment_methods": [],
            "pincode_serviceable": True,
            "estimated_delivery_days": None,
            "inventory_available": True,
            "inventory_issues": [],
            "messages": [],
        }

        # 1. Pincode serviceability check
        unserviceable_pincodes = TenantSettings.get(
            tenant, 'unserviceable_pincodes', []
        )
        serviceable_states = TenantSettings.get(
            tenant, 'serviceable_states', []
        )

        if pincode in unserviceable_pincodes:
            result["allowed"] = False
            result["pincode_serviceable"] = False
            result["messages"].append("This pincode is not serviceable.")

        # 2. Inventory check for all cart items
        from apps.nexus_inventory.models import StockBucket
        for item in cart_items:
            sku = item.get('sku')
            qty = item.get('quantity', 0)
            product_id = item.get('product_id')
            variant_id = item.get('variant_id')

            available_qty = 0
            if product_id:
                available = StockBucket.objects.filter(
                    tenant=tenant,
                    product_id=product_id,
                    variant_id=variant_id,
                    bucket_type='AVAILABLE',
                ).first()
                if available:
                    available_qty = available.quantity

            if available_qty < qty:
                result["inventory_available"] = False
                result["inventory_issues"].append({
                    "sku": sku,
                    "requested": qty,
                    "available": available_qty,
                })

        if result["inventory_issues"]:
            result["allowed"] = False
            result["messages"].append("Some items are out of stock.")

        # 3. COD assessment
        cod_limit = int(TenantSettings.get(
            tenant, 'cod_max_order_value_paise', 50000 * 100
        ))
        cod_blacklist = TenantSettings.get(
            tenant, 'cod_blacklist_pincodes', []
        )

        result["cod_limit_paise"] = cod_limit

        if order_value_paise > cod_limit:
            result["cod_allowed"] = False
            result["risk_flags"].append("ORDER_EXCEEDS_COD_LIMIT")

        if pincode in cod_blacklist:
            result["cod_allowed"] = False
            result["risk_flags"].append("PINCODE_COD_BLACKLISTED")

        # Customer COD history check
        if customer:
            refusals = customer.cod_refused_count or 0
            rtos = customer.cod_rto_count or 0
            if refusals >= 3 or rtos >= 2:
                result["cod_allowed"] = False
                result["risk_flags"].append("HIGH_COD_REFUSAL_HISTORY")

        # 4. Build allowed payment methods
        result["allowed_payment_methods"] = ["UPI", "CARD", "NET_BANKING", "WALLET"]
        if result["cod_allowed"]:
            result["allowed_payment_methods"].append("COD")

        # 5. Compute risk score (0-100)
        risk_score = 0

        # COD refusals in last 90 days: +15 per refusal (max +45)
        if customer and customer.cod_refused_count:
            risk_score += min(customer.cod_refused_count * 15, 45)

        # RTO history: +10 per RTO (max +30)
        if customer and customer.cod_rto_count:
            risk_score += min(customer.cod_rto_count * 10, 30)

        # Order value > COD limit: +25
        if order_value_paise > cod_limit:
            risk_score += 25

        # Pincode in blacklist: +40
        if pincode in cod_blacklist:
            risk_score += 40

        # No previous successful deliveries: +10
        if customer and not customer.last_order_at:
            risk_score += 10

        result["risk_score"] = min(risk_score, 100)

        # 6. Generate checkout token and store in Redis
        if result["allowed"]:
            token = secrets.token_urlsafe(64)
            token_data = {
                "tenant_id": str(tenant.id),
                "customer_id": str(customer.id) if customer else None,
                "cart_hash": cls._hash_cart(cart_items),
                "pincode": pincode,
                "payment_methods": result["allowed_payment_methods"],
                "risk_score": result["risk_score"],
                "risk_flags": result["risk_flags"],
                "cod_allowed": result["cod_allowed"],
                "assessed_at": timezone.now().isoformat(),
            }
            cache.set(
                f"checkout_token:{token}",
                token_data,
                timeout=30 * 60  # 30 minutes
            )
            result["checkout_token"] = token

        return result

    @classmethod
    def validate_and_consume_token(cls, token: str, tenant_id: str) -> dict:
        """
        Called during order creation.
        Validates token exists and belongs to tenant.
        Deletes token after validation (single-use).
        Returns token_data or raises InvalidCheckoutToken.
        """
        from django.core.cache import cache
        key = f"checkout_token:{token}"
        data = cache.get(key)
        if not data:
            raise InvalidCheckoutToken("Token expired or invalid.")
        if data["tenant_id"] != tenant_id:
            raise InvalidCheckoutToken("Token tenant mismatch.")
        cache.delete(key)  # Single use — consume immediately
        return data

    @classmethod
    def _hash_cart(cls, cart_items) -> str:
        payload = json.dumps(
            [{"sku": i.get("sku", ""), "qty": i.get("quantity", 0)}
             for i in cart_items],
            sort_keys=True
        )
        return hashlib.sha256(payload.encode()).hexdigest()
