from rest_framework import serializers

from apps.nexus_core.utils.sanitizer import sanitize_plain

from apps.nexus_orders.models import (
    BulkOperation,
    Order,
    OrderChannel,
    OrderLineItem,
    OrderNote,
    OrderStatus,
    OrderStatusHistory,
    CancellationPolicy,
)
from apps.nexus_orders.services.order_factory import OrderFactory


class OrderLineItemSerializer(serializers.ModelSerializer):
    unit_price_rupees = serializers.SerializerMethodField()
    line_total_rupees = serializers.SerializerMethodField()
    effective_quantity = serializers.IntegerField(read_only=True)
    margin_rupees = serializers.SerializerMethodField()

    class Meta:
        model = OrderLineItem
        fields = [
            'id', 'sku', 'product_name', 'variant_name', 'hsn_code',
            'product_image_url', 'quantity', 'cancelled_quantity',
            'unit_price_paise', 'unit_price_rupees',
            'compare_price_paise', 'line_discount_paise',
            'line_total_paise', 'line_total_rupees',
            'tax_paise', 'cgst_paise', 'sgst_paise', 'igst_paise',
            'cost_price_paise', 'effective_quantity', 'margin_rupees',
            'production_job_id', 'custom_spec',
            'fulfilled_quantity', 'returned_quantity',
            'created_at', 'updated_at',
        ]

    def get_unit_price_rupees(self, obj):
        return obj.unit_price_paise / 100

    def get_line_total_rupees(self, obj):
        return obj.line_total_paise / 100

    def get_margin_rupees(self, obj):
        return obj.margin_paise / 100


class OrderStatusHistorySerializer(serializers.ModelSerializer):
    changed_by = serializers.SerializerMethodField()

    class Meta:
        model = OrderStatusHistory
        fields = [
            'id', 'from_status', 'to_status', 'changed_by',
            'reason', 'automation_trigger', 'notes', 'metadata',
            'created_at',
        ]

    def get_changed_by(self, obj):
        if obj.changed_by:
            return {
                'id': str(obj.changed_by.id),
                'email': obj.changed_by.email,
                'full_name': obj.changed_by.full_name,
            }
        return None


class OrderNoteSerializer(serializers.ModelSerializer):
    added_by = serializers.SerializerMethodField()

    class Meta:
        model = OrderNote
        fields = ['id', 'note', 'is_pinned', 'added_by', 'created_at', 'updated_at']

    def validate_note(self, value):
        return sanitize_plain(value)

    def get_added_by(self, obj):
        if obj.added_by:
            return {
                'id': str(obj.added_by.id),
                'email': obj.added_by.email,
                'full_name': obj.added_by.full_name,
            }
        return None


class OrderListSerializer(serializers.ModelSerializer):
    customer_name = serializers.CharField(source='customer.name', read_only=True)
    customer_phone = serializers.CharField(source='customer.phone', read_only=True)
    grand_total_rupees = serializers.FloatField(read_only=True)
    item_count = serializers.IntegerField(read_only=True)
    # Nested customer object for frontend compatibility
    customer = serializers.SerializerMethodField()
    # grand_total alias in rupees for frontend compatibility
    grand_total = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            'id', 'order_number', 'channel', 'status',
            'customer', 'customer_name', 'customer_phone',
            'payment_method', 'payment_status',
            'grand_total_paise', 'grand_total_rupees', 'grand_total',
            'item_count', 'created_at', 'dispatched_at',
            'ai_risk_score', 'is_cod',
        ]

    def get_customer(self, obj):
        if not obj.customer_id:
            return None
        c = obj.customer
        return {
            'id': str(c.id),
            'name': c.name,
            'first_name': c.name,
            'last_name': '',
            'phone': c.phone,
        }

    def get_grand_total(self, obj):
        return obj.grand_total_paise


class OrderDetailSerializer(serializers.ModelSerializer):
    line_items = OrderLineItemSerializer(many=True, read_only=True)
    status_history = OrderStatusHistorySerializer(many=True, read_only=True)
    notes = OrderNoteSerializer(many=True, read_only=True)
    available_transitions = serializers.SerializerMethodField()
    customer_name = serializers.CharField(source='customer.name', read_only=True)
    customer_phone = serializers.CharField(source='customer.phone', read_only=True)
    customer_email = serializers.CharField(source='customer.email', read_only=True)

    # Convert paise to rupees for display
    subtotal_rupees = serializers.SerializerMethodField()
    discount_rupees = serializers.SerializerMethodField()
    coupon_discount_rupees = serializers.SerializerMethodField()
    shipping_rupees = serializers.SerializerMethodField()
    tax_rupees = serializers.SerializerMethodField()
    grand_total_rupees = serializers.SerializerMethodField()
    cod_charge_rupees = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            'id', 'order_number', 'channel', 'fulfilment_type',
            'external_order_id', 'status', 'prev_status',
            'customer', 'customer_name', 'customer_phone', 'customer_email',
            'shipping_address', 'billing_address',
            'payment_method', 'payment_status', 'comm_channel',
            'subtotal_paise', 'subtotal_rupees',
            'discount_paise', 'discount_rupees',
            'coupon_discount_paise', 'coupon_discount_rupees',
            'shipping_paise', 'shipping_rupees',
            'tax_paise', 'tax_rupees',
            'cgst_paise', 'sgst_paise', 'igst_paise', 'cess_paise',
            'grand_total_paise', 'grand_total_rupees',
            'cod_charge_paise', 'cod_charge_rupees',
            'gift_wrap_paise', 'currency',
            'selected_carrier_code', 'carrier_recommendation',
            'ai_risk_score', 'ai_risk_flags',
            'is_cod', 'cod_verified',
            'seller_state_code', 'buyer_state_code', 'is_interstate',
            'warehouse_id', 'operator_notes', 'cancellation_reason',
            'confirmed_at', 'packed_at', 'dispatched_at', 'delivered_at',
            'cancelled_at', 'tags', 'custom_fields', 'source_metadata',
            'line_items', 'status_history', 'notes',
            'available_transitions',
            'version',
            'created_at', 'updated_at',
        ]

    def get_available_transitions(self, obj):
        from apps.nexus_orders.services.status_engine import StatusEngine
        return [s.value for s in StatusEngine.available_transitions(obj)]

    def get_subtotal_rupees(self, obj):
        return obj.subtotal_paise / 100

    def get_discount_rupees(self, obj):
        return obj.discount_paise / 100

    def get_coupon_discount_rupees(self, obj):
        return obj.coupon_discount_paise / 100

    def get_shipping_rupees(self, obj):
        return obj.shipping_paise / 100

    def get_tax_rupees(self, obj):
        return obj.tax_paise / 100

    def get_grand_total_rupees(self, obj):
        return obj.grand_total_paise / 100

    def get_cod_charge_rupees(self, obj):
        return obj.cod_charge_paise / 100


class OrderLineItemInputSerializer(serializers.Serializer):
    """
    Input serializer for a single order line.

    Price integrity (ORDER-SEC-006)
    --------------------------------
    The client MAY send unit_price_paise.  We always look up the canonical price
    from the catalog (variant.price or product.selling_price_paise / price) and
    validate the client value is within ±1 paise.

    Exception: if override_reason is provided AND the request user has role
    OPS_MANAGER, SUPER_ADMIN, or OWNER, the override is accepted and an
    AuditLog(action='PRICE_OVERRIDE') entry is written.  CSR / lower roles are
    rejected with 403.
    """
    product_id = serializers.UUIDField()
    variant_id = serializers.UUIDField(required=False, allow_null=True)
    quantity = serializers.IntegerField(min_value=1)
    unit_price_paise = serializers.IntegerField(required=False, min_value=0)
    line_discount_paise = serializers.IntegerField(required=False, default=0)
    custom_spec = serializers.DictField(required=False, default=dict)
    override_reason = serializers.CharField(
        required=False,
        allow_blank=True,
        allow_null=True,
        default='',
        help_text='OPS_MANAGER+ may override catalog price by providing a reason.',
    )

    # Roles that are allowed to override catalog price
    PRICE_OVERRIDE_ROLES = {'OWNER', 'SUPER_ADMIN', 'OPS_MANAGER'}

    def _get_catalog_price(self, product, variant) -> int:
        """Return the authoritative catalog price in paise."""
        if variant is not None:
            # ProductVariant stores price in paise as `price`
            return int(variant.price)
        # Product may have selling_price_paise or price_paise; fall back gracefully
        for attr in ('selling_price_paise', 'price_paise', 'price'):
            val = getattr(product, attr, None)
            if val is not None:
                return int(val)
        raise serializers.ValidationError(
            {'unit_price_paise': 'Cannot determine catalog price for this product.'}
        )

    def validate(self, data):
        request = self.context.get('request')

        # Look up product/variant to get catalog price
        from apps.nexus_products.models import Product, ProductVariant
        tenant = request.tenant if request else None

        try:
            product_qs = Product.objects.filter(id=data['product_id'])
            if tenant:
                product_qs = product_qs.filter(tenant=tenant)
            product = product_qs.get()
        except Product.DoesNotExist:
            raise serializers.ValidationError(
                {'product_id': 'Product not found.'}
            )

        variant = None
        variant_id = data.get('variant_id')
        if variant_id:
            try:
                variant = ProductVariant.objects.get(id=variant_id, product=product)
            except ProductVariant.DoesNotExist:
                raise serializers.ValidationError(
                    {'variant_id': 'Variant not found for this product.'}
                )

        catalog_price = self._get_catalog_price(product, variant)

        client_price = data.get('unit_price_paise')

        if client_price is None:
            # Client didn't send price — use catalog price
            data['unit_price_paise'] = catalog_price
        elif abs(client_price - catalog_price) <= 1:
            # Within tolerance — use catalog price as canonical value
            data['unit_price_paise'] = catalog_price
        else:
            # Price mismatch — check for valid override
            override_reason = (data.get('override_reason') or '').strip()
            user = request.user if request else None
            user_role = getattr(user, 'role', '') if user else ''

            if override_reason and user_role in self.PRICE_OVERRIDE_ROLES:
                # Authorised override — keep client price, schedule audit log
                # (written in OrderCreateSerializer.create after order exists)
                data['_price_override'] = {
                    'catalog_price': catalog_price,
                    'override_price': client_price,
                    'override_reason': override_reason,
                    'user': user,
                }
            elif override_reason and user_role not in self.PRICE_OVERRIDE_ROLES:
                from rest_framework.exceptions import PermissionDenied
                raise PermissionDenied(
                    'You do not have permission to override the catalog price. '
                    'OPS_MANAGER role or above is required.'
                )
            else:
                raise serializers.ValidationError(
                    {'unit_price_paise': 'Price mismatch with catalog.'}
                )

        # Store product/variant on data for use by OrderCreateSerializer
        data['_product'] = product
        data['_variant'] = variant
        return data


class OrderCreateSerializer(serializers.Serializer):
    customer = serializers.DictField()
    shipping_address = serializers.DictField()
    billing_address = serializers.DictField(required=False)
    items = OrderLineItemInputSerializer(many=True)
    payment_method = serializers.ChoiceField(choices=[
        ('COD', 'Cash on Delivery'),
        ('UPI', 'UPI'),
        ('CARD', 'Card'),
        ('NET_BANKING', 'Net Banking'),
        ('WALLET', 'Wallet'),
        ('PREPAID', 'Prepaid'),
    ])
    comm_channel = serializers.ChoiceField(choices=[
        ('EMAIL_SMS', 'Email + SMS'),
        ('WHATSAPP', 'WhatsApp'),
        ('EMAIL_ONLY', 'Email Only'),
        ('NONE', 'No Notifications'),
    ], default='EMAIL_SMS')
    checkout_token = serializers.CharField(required=True)
    operator_notes = serializers.CharField(required=False, allow_blank=True)
    tags = serializers.ListField(child=serializers.CharField(), required=False, default=list)

    # ── Coupon/promotion fields (ORDER-009) ──────────────────────────────
    coupon_code = serializers.CharField(
        required=False,
        allow_blank=True,
        allow_null=True,
        max_length=50,
        help_text='Single coupon code to apply at checkout.',
    )
    applied_coupons = serializers.ListField(
        child=serializers.CharField(max_length=50),
        required=False,
        default=list,
        help_text='Multiple stackable coupon codes (applied in priority order).',
    )

    # ── Loyalty redemption (ENG-025) ─────────────────────────────────────
    redeem_points = serializers.IntegerField(
        required=False,
        default=0,
        min_value=0,
        help_text=(
            'Loyalty points to redeem at checkout. '
            'Must be >= program.min_redemption and <= customer balance. '
            'Discount = redeem_points * program.redemption_rate_paise_per_point.'
        ),
    )

    def validate_operator_notes(self, value):
        return sanitize_plain(value)

    def validate_checkout_token(self, value):
        if not value or len(value) < 10:
            raise serializers.ValidationError("Invalid checkout token format.")
        return value

    def validate(self, data):
        import logging
        logger = logging.getLogger(__name__)

        if not data.get('items'):
            raise serializers.ValidationError({"items": "At least one item is required."})

        # ── Server-side grand_total computation (ORDER-SEC-006) ──────────────
        # Never trust a client-sent grand_total_paise.
        items = data.get('items', [])
        shipping_paise = data.get('shipping_paise', 0) or 0
        tax_paise = data.get('tax_paise', 0) or 0
        discount_paise = data.get('discount_paise', 0) or 0
        coupon_discount_paise = data.get('coupon_discount_paise', 0) or 0
        cod_charge_paise = data.get('cod_charge_paise', 0) or 0
        gift_wrap_paise = data.get('gift_wrap_paise', 0) or 0

        server_subtotal = sum(
            item['unit_price_paise'] * item['quantity'] - item.get('line_discount_paise', 0)
            for item in items
        )
        server_grand_total = (
            server_subtotal
            + shipping_paise
            + tax_paise
            - discount_paise
            - coupon_discount_paise
            + cod_charge_paise
            + gift_wrap_paise
        )

        client_grand_total = data.get('grand_total_paise')
        if client_grand_total is not None and client_grand_total != server_grand_total:
            logger.warning(
                'Client sent grand_total_paise=%s but server computed %s — '
                'using server value.',
                client_grand_total,
                server_grand_total,
            )

        # Always store server-computed totals
        data['_server_subtotal_paise'] = server_subtotal
        data['grand_total_paise'] = server_grand_total
        return data

    def _apply_coupons(self, tenant, order, customer, validated_data):
        """
        Validate coupons against the placed order and record redemptions.
        Updates order.coupon_discount_paise and order.shipping_paise atomically.
        """
        import logging
        from apps.nexus_promotions.services.promotion_engine import Cart, CartItem, PromotionEngine

        logger = logging.getLogger(__name__)

        coupon_code = validated_data.get('coupon_code', '').strip()
        applied_coupons = [c.strip() for c in validated_data.get('applied_coupons', []) if c.strip()]

        # Merge single code + list, deduplicate preserving order
        codes = []
        if coupon_code:
            codes.append(coupon_code)
        for c in applied_coupons:
            if c not in codes:
                codes.append(c)

        if not codes:
            return

        # Build cart representation from the saved order
        items = [
            CartItem(
                product_id=str(li.product_id),
                variant_id=str(li.variant_id) if li.variant_id else None,
                quantity=li.quantity,
                unit_price_paise=li.unit_price_paise,
                category_ids=[],
            )
            for li in order.line_items.filter(is_deleted=False)
        ]
        cart = Cart(
            items=items,
            subtotal_paise=order.subtotal_paise,
            shipping_paise=order.shipping_paise,
            channel=order.channel,
        )

        engine = PromotionEngine(tenant)
        total_discount = 0
        total_shipping_discount = 0

        if len(codes) == 1:
            result = engine.validate_and_apply(codes[0], cart, customer)
            if result.valid:
                total_discount += result.discount_paise
                total_shipping_discount += result.shipping_discount_paise
                engine.record_redemption(
                    coupon_code=result.coupon_code,
                    customer=customer,
                    order=order,
                    discount_paise=result.discount_paise + result.shipping_discount_paise,
                )
            else:
                logger.warning(
                    'Coupon %s rejected at order creation: %s', codes[0], result.reason
                )
        else:
            results = engine.apply_stackable(codes, cart, customer)
            for result in results:
                if result.valid:
                    total_discount += result.discount_paise
                    total_shipping_discount += result.shipping_discount_paise
                    engine.record_redemption(
                        coupon_code=result.coupon_code,
                        customer=customer,
                        order=order,
                        discount_paise=result.discount_paise + result.shipping_discount_paise,
                    )
                else:
                    logger.warning(
                        'Stackable coupon %s rejected: %s', result.coupon_code, result.reason
                    )

        # Apply accumulated discounts to order
        if total_discount > 0 or total_shipping_discount > 0:
            order.coupon_discount_paise = total_discount
            order.shipping_paise = max(0, order.shipping_paise - total_shipping_discount)
            order.grand_total_paise = (
                order.subtotal_paise
                - order.discount_paise
                - order.coupon_discount_paise
                + order.shipping_paise
                + order.tax_paise
                + order.cod_charge_paise
                + order.gift_wrap_paise
            )
            order.save(update_fields=[
                'coupon_discount_paise', 'shipping_paise',
                'grand_total_paise', 'updated_at',
            ])

    def create(self, validated_data):
        request = self.context['request']
        tenant = request.tenant
        user = request.user

        # Extract coupon data before passing to OrderFactory
        coupon_code = validated_data.pop('coupon_code', None)
        applied_coupons = validated_data.pop('applied_coupons', [])
        # ENG-025: extract loyalty redemption
        redeem_points = validated_data.pop('redeem_points', 0) or 0

        # Extract price-override metadata (per item) before passing to factory
        price_overrides = []
        for item in validated_data.get('items', []):
            override = item.pop('_price_override', None)
            item.pop('_product', None)
            item.pop('_variant', None)
            item.pop('override_reason', None)
            if override:
                price_overrides.append(override)

        # Strip server-computed helpers
        validated_data.pop('_server_subtotal_paise', None)

        order = OrderFactory.create_from_payload(
            tenant=tenant,
            payload=validated_data,
            channel=OrderChannel.MANUAL,
            validate_token=True,
            created_by=user,
        )

        # Write AuditLog entries for every price override that was allowed
        if price_overrides:
            from apps.nexus_core.models import AuditLog
            for ov in price_overrides:
                AuditLog.objects.create(
                    tenant=tenant,
                    user=ov['user'],
                    action='PRICE_OVERRIDE',
                    model_name='OrderLineItem',
                    object_id=str(order.id),
                    log_type='financial',
                    resource_type='Order',
                    resource_label=order.order_number,
                    after_json={
                        'catalog_price_paise': ov['catalog_price'],
                        'override_price_paise': ov['override_price'],
                        'override_reason': ov['override_reason'],
                    },
                    actor_name=getattr(ov['user'], 'full_name', '') or '',
                    actor_role=getattr(ov['user'], 'role', ''),
                )

        # Apply coupon/promotion discounts after order is created
        if coupon_code or applied_coupons:
            try:
                customer = order.customer
                self._apply_coupons(
                    tenant=tenant,
                    order=order,
                    customer=customer,
                    validated_data={
                        'coupon_code': coupon_code or '',
                        'applied_coupons': applied_coupons,
                    },
                )
            except Exception:
                import logging
                logging.getLogger(__name__).exception(
                    'Coupon application failed for order %s — order still created.',
                    order.order_number,
                )

        # Wire stock reservation — best-effort, never blocks order creation
        if order.warehouse_id:
            try:
                from apps.nexus_inventory.services.stock_service import (
                    InsufficientStockError,
                    StockService,
                )
                import logging as _log
                for item in order.line_items.select_related('product', 'variant').filter(is_deleted=False):
                    StockService.reserve_for_order(
                        tenant=tenant,
                        product=item.product,
                        variant=item.variant,
                        warehouse_id=str(order.warehouse_id),
                        qty=item.quantity,
                        order_id=str(order.id),
                    )
            except InsufficientStockError:
                _log.getLogger(__name__).warning(
                    'Stock reservation failed for order %s — insufficient stock.',
                    order.order_number,
                )
            except Exception:
                _log.getLogger(__name__).exception(
                    'Stock reservation failed for order %s.',
                    order.order_number,
                )

        # ENG-025: apply loyalty points redemption
        if redeem_points and redeem_points > 0:
            try:
                from apps.nexus_engagement.services.loyalty_service import LoyaltyService
                customer = order.customer
                discount_paise = LoyaltyService.redeem_points(
                    tenant=tenant,
                    customer=customer,
                    points_to_redeem=redeem_points,
                    order=order,
                )
                if discount_paise > 0:
                    order.discount_paise = (order.discount_paise or 0) + discount_paise
                    order.grand_total_paise = max(
                        0,
                        order.grand_total_paise - discount_paise,
                    )
                    order.save(update_fields=['discount_paise', 'grand_total_paise', 'updated_at'])
            except ValueError as exc:
                import logging
                logging.getLogger(__name__).warning(
                    'Loyalty redemption failed for order %s: %s — order still created.',
                    order.order_number, exc,
                )
            except Exception:
                import logging
                logging.getLogger(__name__).exception(
                    'Loyalty redemption unexpected error for order %s — order still created.',
                    order.order_number,
                )

        return order


class OrderUpdateSerializer(serializers.ModelSerializer):
    """
    Serializer for partial updates to an Order.

    Optimistic locking:  the client must send `expected_version` matching the
    current `order.version` field. If another request has already incremented
    it, return 409 so the client can re-fetch and retry.

    Closes: CHAOS-042
    """

    expected_version = serializers.IntegerField(
        write_only=True,
        help_text='Must match the current order.version value.',
    )

    class Meta:
        model = Order
        fields = [
            'expected_version',
            'operator_notes',
            'tags',
            'custom_fields',
            'priority',
            'warehouse_id',
            'comm_channel',
        ]

    def validate(self, data):
        expected = data.pop('expected_version')
        instance = self.instance
        if instance is not None and instance.version != expected:
            from rest_framework.exceptions import ValidationError as DRFValidationError
            raise DRFValidationError(
                {
                    'error': {
                        'code': 'VERSION_CONFLICT',
                        'message': (
                            f'Order was modified by another request. '
                            f'Expected version {expected}, current version is {instance.version}. '
                            f'Re-fetch the order and retry.'
                        ),
                        'current_version': instance.version,
                        'expected_version': expected,
                    }
                }
            )
        return data

    def update(self, instance, validated_data):
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        return instance


class CheckoutAssessSerializer(serializers.Serializer):
    customer_phone = serializers.CharField(required=False, allow_blank=True)
    cart_items = serializers.ListField(child=serializers.DictField())
    pincode = serializers.CharField()
    payment_method = serializers.CharField()
    order_value_paise = serializers.IntegerField()


class TransitionOrderSerializer(serializers.Serializer):
    new_status = serializers.ChoiceField(choices=[(s.value, s.label) for s in OrderStatus])
    reason = serializers.CharField(required=False, allow_blank=True)

    def validate_new_status(self, value):
        return value


class BulkOperationSerializer(serializers.ModelSerializer):
    class Meta:
        model = BulkOperation
        fields = [
            'id', 'operation_type', 'order_ids', 'order_numbers',
            'total_count', 'success_count', 'failed_count',
            'status', 'result_json', 'initiated_by', 'created_at', 'completed_at',
        ]
        read_only_fields = [
            'total_count', 'success_count', 'failed_count',
            'status', 'result_json', 'initiated_by', 'completed_at',
        ]


class DashboardStatsSerializer(serializers.Serializer):
    today_order_count = serializers.IntegerField()
    today_revenue_rupees = serializers.FloatField()
    ongoing_order_count = serializers.IntegerField()
    pending_dispatch_count = serializers.IntegerField()
    in_transit_count = serializers.IntegerField()
    high_risk_count = serializers.IntegerField()
    cod_pending_count = serializers.IntegerField()


# ── Phase 5: SLA, Cancellation, Priority Serializers ───────────────────


class SLAAlertSerializer(serializers.Serializer):
    """Serializer for SLA alert notifications."""
    order_id = serializers.UUIDField()
    order_number = serializers.CharField()
    status = serializers.CharField()
    sla_ship_deadline = serializers.DateTimeField(read_only=True)
    sla_deliver_deadline = serializers.DateTimeField(read_only=True)
    time_remaining_minutes = serializers.IntegerField(read_only=True)
    breach_severity = serializers.CharField()  # LOW, MEDIUM, HIGH, CRITICAL


class OrderPrioritySerializer(serializers.Serializer):
    """Serializer for updating order priority."""
    order_id = serializers.UUIDField(required=True)
    priority = serializers.ChoiceField(
        choices=['LOW', 'NORMAL', 'HIGH', 'URGENT'],
        required=True
    )
    reason = serializers.CharField(required=False, allow_blank=True)


class CancellationPolicySerializer(serializers.ModelSerializer):
    """Serializer for CancellationPolicy model."""
    class Meta:
        model = CancellationPolicy
        fields = [
            'id', 'tenant', 'approval_required_above_paise',
            'blocked_after_status', 'allow_customer_self_cancel',
            'auto_refund_on_cancel', 'cancellation_window_hours',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']
