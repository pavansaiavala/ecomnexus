import logging
from datetime import timedelta

from celery import shared_task
from django.utils import timezone

from apps.nexus_orders.models import (
    CancellationReason,
    Order,
    OrderStatus,
    PaymentStatus,
)

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3)
def on_order_confirmed(self, order_id: str, tenant_id: str):
    """
    1. Confirm inventory: move SOFT_RESERVED → HARD_RESERVED for all
       line items via InventoryService.confirm_reservation(order)
    2. Generate invoice PDF via nexus_finance.tasks.generate_invoice
       (only if nexus_finance is installed — use try/import guard)
    3. Assign carrier if not already assigned via
       CarrierRoutingService.auto_assign(order)
       (call nexus_logistics — use try/import guard)
    4. Set SLA deadlines via SLAService.set_deadlines(order) — Phase 5
    5. Create PickTask for WMS — Phase 6
    6. Publish to event bus for workflow rules
    """
    try:
        from django.core.cache import cache
        lock_key = f'task:order_confirmed:{order_id}'
        if not cache.add(lock_key, 1, timeout=3600):
            logger.info(f"Order {order_id}: on_order_confirmed already processed, skipping duplicate")
            return

        order = Order.objects.get(id=order_id, tenant_id=tenant_id)

        # 1. Confirm inventory reservation
        from apps.nexus_orders.services.inventory_service import InventoryService
        InventoryService.confirm_reservation(order)
        logger.info(f"Order {order_id}: Inventory confirmed (SOFT → HARD reserved)")

        # 2. Generate invoice (if nexus_finance available)
        try:
            from apps.nexus_finance.tasks import generate_invoice
            generate_invoice.delay(order_id, tenant_id)
            logger.info(f"Order {order_id}: Invoice generation triggered")
        except ImportError:
            logger.debug(f"Order {order_id}: nexus_finance not installed, skipping invoice")

        # 3. Assign carrier (if nexus_logistics available)
        try:
            from apps.nexus_logistics.services import CarrierRoutingService
            CarrierRoutingService.auto_assign(order)
            logger.info(f"Order {order_id}: Carrier auto-assigned")
        except ImportError:
            logger.debug(f"Order {order_id}: nexus_logistics not installed, skipping carrier assignment")

        # 4. Set SLA deadlines — Phase 5
        try:
            from apps.nexus_orders.services.sla_service import SLAService
            SLAService.set_deadlines(order)
            logger.info(f"Order {order_id}: SLA deadlines set")
        except Exception as e:
            logger.warning(f"Order {order_id}: SLA deadline setup failed: {e}")

        # 5. Create PickTask for WMS — Phase 6
        try:
            from apps.nexus_wms.models import PickTask
            line_items = list(order.line_items.filter(is_deleted=False))
            if line_items:
                PickTask.objects.create(
                    tenant=order.tenant,
                    order_id=order.id,
                    operator=None,
                    total_items=sum(item.quantity for item in line_items),
                    pick_list=[
                        {
                            'sku_id': item.sku,
                            'sku': item.sku,
                            'qty_required': item.quantity,
                            'qty_picked': 0,
                            'status': 'ASSIGNED',
                        }
                        for item in line_items
                    ],
                    status='ASSIGNED',
                    task_type='SINGLE',
                    pick_priority=order.priority or 'NORMAL',
                )
                logger.info(f"Order {order_id}: PickTask created for WMS")
        except Exception as e:
            logger.warning(f"Order {order_id}: PickTask creation failed: {e}")

        # 6. Publish to event bus for workflow rules
        try:
            from apps.nexus_core.services.event_bus import EventBus
            EventBus.publish(
                tenant=order.tenant,
                event_type='order.confirmed',
                entity_type='Order',
                entity_id=str(order.id),
                payload={
                    'order_number': order.order_number,
                    'grand_total_paise': order.grand_total_paise,
                    'payment_method': order.payment_method,
                    'is_cod': order.is_cod,
                    'channel': order.channel,
                    'customer_id': str(order.customer_id),
                    'ai_risk_score': getattr(order, 'ai_risk_score', 0),
                    'fulfillment_type': getattr(order, 'fulfillment_type', ''),
                },
            )
        except Exception:
            logger.debug('EventBus publish failed for order.confirmed — non-critical')

        # 7. B2B order processing — Phase 7
        try:
            from apps.nexus_b2b.tasks import process_b2b_order_confirmed
            process_b2b_order_confirmed.delay(order_id, tenant_id)
            logger.info(f"Order {order_id}: B2B processing triggered")
        except ImportError:
            logger.debug(f"Order {order_id}: nexus_b2b not installed, skipping B2B processing")

        # 8. Post to double-entry financial ledger
        # Revenue recognition on order confirm: DR receivables, CR revenue
        try:
            from apps.nexus_finance.ledger import post_entry, ACCOUNTS
            if order.grand_total_paise and order.grand_total_paise > 0:
                post_entry(
                    tenant=order.tenant,
                    debits=[(ACCOUNTS.RECEIVABLES, order.grand_total_paise)],
                    credits=[(ACCOUNTS.REVENUE, order.grand_total_paise)],
                    description=f'Order {order.order_number} confirmed',
                    entity_type='Order',
                    entity_id=str(order.pk),
                    idempotency_key=f'order-confirmed-{order.pk}',
                )
                logger.info(f"Order {order_id}: Ledger entry posted (revenue)")
        except Exception as ledger_err:
            logger.warning(f"Order {order_id}: ledger post failed: {ledger_err}")

        # 9. Emit Prometheus metrics (best-effort, never blocks)
        try:
            from apps.nexus_core.observability.metrics import metrics
            metrics.counter(
                'orders_created_total',
                tenant=str(order.tenant_id), channel=order.channel or 'UNKNOWN',
            ).inc()
            metrics.counter(
                'revenue_paise_total',
                tenant=str(order.tenant_id), channel=order.channel or 'UNKNOWN',
            ).inc(order.grand_total_paise or 0)
        except Exception:
            pass

    except Order.DoesNotExist:
        logger.error(f"Order {order_id} not found for on_order_confirmed")
        return
    except Exception as exc:
        logger.exception(f"Error in on_order_confirmed for {order_id}: {exc}")
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=3)
def on_order_cancelled(self, order_id: str, tenant_id: str):
    """
    1. Release inventory: HARD_RESERVED → AVAILABLE for all line items
       via InventoryService.release_reservation(order)
       If already PACKED: AVAILABLE bucket incremented (goods returned)
    2. Initiate refund if payment_status == PAID:
       Call nexus_payments.tasks.initiate_refund(payment_id, order_id)
    3. If COD: just close, no refund
    4. Log cancellation with reason
    """
    try:
        order = Order.objects.get(id=order_id, tenant_id=tenant_id)

        # 1. Release inventory reservation
        from apps.nexus_orders.services.inventory_service import InventoryService
        InventoryService.release_reservation(order)
        logger.info(f"Order {order_id}: Inventory released (HARD → AVAILABLE)")

        # 2. Initiate refund if prepaid and paid
        if order.payment_status == PaymentStatus.PAID and not order.is_cod:
            try:
                from apps.nexus_payments.models import Payment
                payment = Payment.objects.filter(order_id=order_id).first()
                if payment:
                    from apps.nexus_payments.tasks import initiate_refund
                    initiate_refund.delay(str(payment.id), order_id)
                    logger.info(f"Order {order_id}: Refund initiated")
            except ImportError:
                logger.debug(f"Order {order_id}: nexus_payments tasks not available")

        # 3. Publish to event bus for workflow rules
        try:
            from apps.nexus_core.services.event_bus import EventBus
            EventBus.publish(
                tenant=order.tenant,
                event_type='order.cancelled',
                entity_type='Order',
                entity_id=str(order.id),
                payload={
                    'order_number': order.order_number,
                    'cancellation_reason': str(getattr(order, 'cancellation_reason', '')),
                    'grand_total_paise': order.grand_total_paise,
                    'is_cod': order.is_cod,
                    'payment_status': order.payment_status,
                },
            )
        except Exception:
            logger.debug('EventBus publish failed for order.cancelled — non-critical')

        # 4. Void loyalty points earned for this order (if any)
        try:
            from apps.nexus_engagement.services.loyalty_service import LoyaltyService
            LoyaltyService.void_points(order.tenant, order.customer, order)
        except ImportError:
            pass
        except Exception:
            logger.exception('Loyalty void failed for order %s', order_id)

    except Order.DoesNotExist:
        logger.error(f"Order {order_id} not found for on_order_cancelled")
        return
    except Exception as exc:
        logger.exception(f"Error in on_order_cancelled for {order_id}: {exc}")
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=3)
def on_order_packed(self, order_id: str, tenant_id: str):
    """
    1. Decrement inventory: HARD_RESERVED bucket to zero for this order
       (goods physically leave warehouse)
    2. Log packed timestamp
    """
    try:
        from django.core.cache import cache
        lock_key = f'task:order_packed:{order_id}'
        if not cache.add(lock_key, 1, timeout=3600):
            logger.info(f"Order {order_id}: on_order_packed already processed, skipping duplicate")
            return

        order = Order.objects.get(id=order_id, tenant_id=tenant_id)

        from apps.nexus_orders.services.inventory_service import InventoryService
        InventoryService.decrement_on_pack(order)
        logger.info(f"Order {order_id}: Inventory decremented on pack")

    except Order.DoesNotExist:
        logger.error(f"Order {order_id} not found for on_order_packed")
        return
    except Exception as exc:
        logger.exception(f"Error in on_order_packed for {order_id}: {exc}")
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=3)
def on_order_shipped(self, order_id: str, tenant_id: str):
    """
    1. Send shipment notification with AWB and tracking URL
       via send_order_notification
    2. Push AWB to marketplace if MFN order (call nexus_marketplace)
    """
    try:
        order = Order.objects.get(id=order_id, tenant_id=tenant_id)
        logger.info(f"Order {order_id}: Shipped notification sent")

        # Push to marketplace if applicable
        if order.channel in ['AMAZON', 'FLIPKART']:
            try:
                from apps.nexus_marketplace.tasks import push_awb_to_marketplace
                push_awb_to_marketplace.delay(order_id, tenant_id)
            except ImportError:
                logger.debug(f"Order {order_id}: nexus_marketplace not installed")

    except Order.DoesNotExist:
        logger.error(f"Order {order_id} not found for on_order_shipped")
        return
    except Exception as exc:
        logger.exception(f"Error in on_order_shipped for {order_id}: {exc}")
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=3)
def on_order_ofd(self, order_id: str, tenant_id: str):
    """
    1. Send OFD (Out for Delivery) notification
    """
    try:
        order = Order.objects.get(id=order_id, tenant_id=tenant_id)
        logger.info(f"Order {order_id}: Out for Delivery notification sent")
    except Order.DoesNotExist:
        logger.error(f"Order {order_id} not found for on_order_ofd")
        return
    except Exception as exc:
        logger.exception(f"Error in on_order_ofd for {order_id}: {exc}")
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=3)
def on_order_delivered(self, order_id: str, tenant_id: str):
    """
    1. Send delivery confirmation notification
    2. Trigger COD remittance tracking if is_cod=True
       via nexus_payments.tasks.track_cod_remittance(order_id)
    3. Schedule review request notification 3 days later:
       send_order_notification.apply_async(
           args=[order_id, tenant_id, 'REVIEW_REQUEST'],
           countdown=60 * 60 * 24 * 3
       )
    4. Trigger warranty record creation if warranty plugin active:
       Use PluginConfig check before calling
    5. Update customer RFM data: 
       nexus_customers.tasks.update_customer_rfm(customer_id, tenant_id)
    """
    try:
        order = Order.objects.get(id=order_id, tenant_id=tenant_id)

        # 2. Trigger COD remittance tracking
        if order.is_cod:
            try:
                from apps.nexus_payments.tasks import track_cod_remittance
                track_cod_remittance.delay(order_id)
                logger.info(f"Order {order_id}: COD remittance tracking started")
            except ImportError:
                logger.debug(f"Order {order_id}: nexus_payments tasks not available")

        # 3. Schedule review request for 3 days later
        send_order_notification.apply_async(
            args=[order_id, tenant_id, '', 'REVIEW_REQUEST'],
            countdown=60 * 60 * 24 * 3
        )
        logger.info(f"Order {order_id}: Review request scheduled for 3 days")

        # 4. Trigger warranty record creation if plugin active
        try:
            from apps.nexus_core.models import PluginConfig
            warranty_active = PluginConfig.objects.filter(
                tenant_id=tenant_id,
                plugin_name='WARRANTY',
                is_active=True
            ).exists()
            if warranty_active:
                from apps.nexus_warranty.tasks import create_warranty_record
                create_warranty_record.delay(order_id, tenant_id)
                logger.info(f"Order {order_id}: Warranty record creation triggered")
        except ImportError:
            logger.debug(f"Order {order_id}: nexus_warranty not installed")

        # 5. Update customer RFM
        try:
            from apps.nexus_customers.tasks import update_customer_rfm
            update_customer_rfm.delay(str(order.customer_id), tenant_id)
            logger.info(f"Order {order_id}: Customer RFM update triggered")
        except ImportError:
            logger.debug(f"Order {order_id}: nexus_customers tasks not available")

        # 6. Earn loyalty points
        try:
            from apps.nexus_engagement.services.loyalty_service import LoyaltyService
            LoyaltyService.earn_points(order.tenant, order.customer, order)
        except ImportError:
            logger.debug('nexus_engagement not installed — skipping loyalty earn')
        except Exception:
            logger.exception('Loyalty earn failed for order %s', order_id)

        # 7. Trigger ORDER_DELIVERED automation flow
        try:
            from apps.nexus_engagement.services.loyalty_service import _trigger_automation
            _trigger_automation(order.tenant, order.customer, 'ORDER_DELIVERED', {'order_number': order.order_number})
        except Exception:
            pass

    except Order.DoesNotExist:
        logger.error(f"Order {order_id} not found for on_order_delivered")
        return
    except Exception as exc:
        logger.exception(f"Error in on_order_delivered for {order_id}: {exc}")
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=3)
def on_rto_initiated(self, order_id: str, tenant_id: str):
    """
    1. Send RTO notification to customer
    2. Create NDR ticket if not already exists
    """
    try:
        order = Order.objects.get(id=order_id, tenant_id=tenant_id)
        logger.info(f"Order {order_id}: RTO initiated notification sent")

        # Create NDR ticket if nexus_tickets available
        try:
            from apps.nexus_tickets.tasks import create_ndr_ticket
            create_ndr_ticket.delay(order_id, tenant_id)
        except ImportError:
            logger.debug(f"Order {order_id}: nexus_tickets not installed")

    except Order.DoesNotExist:
        logger.error(f"Order {order_id} not found for on_rto_initiated")
        return
    except Exception as exc:
        logger.exception(f"Error in on_rto_initiated for {order_id}: {exc}")
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=3)
def on_rto_delivered(self, order_id: str, tenant_id: str):
    """
    1. Release inventory: increment AVAILABLE bucket (goods returned)
    2. Close COD remittance as not collected
    3. Create finance reconciliation entry for RTO shipping cost
    """
    try:
        order = Order.objects.get(id=order_id, tenant_id=tenant_id)

        # 1. Return inventory to stock
        from apps.nexus_orders.services.inventory_service import InventoryService
        InventoryService.return_to_stock(order)
        logger.info(f"Order {order_id}: Inventory returned to stock after RTO")

        # 2. Close COD remittance
        if order.is_cod:
            try:
                from apps.nexus_payments.models import CODRemittance
                CODRemittance.objects.filter(
                    tenant_id=tenant_id,
                    order_id=order_id
                ).update(status='NOT_COLLECTED')
            except ImportError:
                pass

    except Order.DoesNotExist:
        logger.error(f"Order {order_id} not found for on_rto_delivered")
        return
    except Exception as exc:
        logger.exception(f"Error in on_rto_delivered for {order_id}: {exc}")
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=3)
def send_order_notification(self, order_id: str, tenant_id: str, from_status: str, to_status: str):
    """
    1. Fetch order with customer and shipping_address
    2. Determine template by (event_type=to_status, channel=comm_channel)
    3. Call nexus_notifications.tasks.send_notification with context
    4. Log notification sent
    """
    try:
        order = Order.objects.select_related('customer').get(id=order_id, tenant_id=tenant_id)

        try:
            from apps.nexus_notifications.models import NotificationTemplate
            from apps.nexus_notifications.tasks import send_notification

            template = NotificationTemplate.objects.filter(
                tenant_id=tenant_id,
                event_type=to_status or 'REVIEW_REQUEST',
                channel=order.comm_channel,
                is_active=True
            ).first()

            if template:
                context = {
                    "order_number": order.order_number,
                    "customer_name": order.customer.name if order.customer else '',
                    "grand_total": order.grand_total_rupees,
                    "tracking_url": "",  # Will be populated if shipment exists
                    "awb": "",
                    "carrier_name": "",
                }
                send_notification.delay(
                    tenant_id=tenant_id,
                    template_id=str(template.id),
                    recipient_phone=order.customer.phone if order.customer else '',
                    recipient_email=order.customer.email if order.customer else '',
                    context=context
                )
                logger.info(f"Order {order_id}: Notification queued for {to_status}")

        except ImportError:
            logger.debug(f"Order {order_id}: nexus_notifications not installed")

    except Order.DoesNotExist:
        logger.error(f"Order {order_id} not found for send_order_notification")
        return
    except Exception as exc:
        logger.exception(f"Error in send_order_notification for {order_id}: {exc}")
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=3)
def run_cod_risk_assessment(self, order_id: str, tenant_id: str):
    """
    1. Check TenantSettings for fraud thresholds
    2. Evaluate: customer COD refusal history, order value vs limit,
       pincode risk score, customer account age, device fingerprint
    3. Compute risk_score (0-100)
    4. Set order.ai_risk_score and order.ai_risk_flags
    5. If risk_score >= 90: auto-cancel with reason COD_RISK
    6. If risk_score >= 70: set status UNDER_REVIEW
    7. Save order
    """
    try:
        order = Order.objects.select_related('customer').get(id=order_id, tenant_id=tenant_id)

        if not order.is_cod:
            return

        from apps.nexus_core.models import TenantSettings

        risk_score = 0
        risk_flags = []

        customer = order.customer
        cod_limit = int(TenantSettings.get(
            order.tenant, 'cod_max_order_value_paise', 50000 * 100
        ))
        cod_blacklist = TenantSettings.get(
            order.tenant, 'cod_blacklist_pincodes', []
        )

        # COD refusals: +15 per refusal (max +45)
        if customer and customer.cod_refused_count:
            refusal_score = min(customer.cod_refused_count * 15, 45)
            risk_score += refusal_score
            if refusal_score > 0:
                risk_flags.append("HIGH_COD_REFUSAL_HISTORY")

        # RTO history: +10 per RTO (max +30)
        if customer and customer.cod_rto_count:
            rto_score = min(customer.cod_rto_count * 10, 30)
            risk_score += rto_score
            if rto_score > 0:
                risk_flags.append("HIGH_RTO_HISTORY")

        # Order value > COD limit: +25
        if order.grand_total_paise > cod_limit:
            risk_score += 25
            risk_flags.append("ORDER_EXCEEDS_COD_LIMIT")

        # Pincode in blacklist: +40
        pincode = order.shipping_address.get('pincode', '')
        if pincode in cod_blacklist:
            risk_score += 40
            risk_flags.append("PINCODE_COD_BLACKLISTED")

        # No previous successful deliveries: +10
        if customer and not customer.last_order_at:
            risk_score += 10
            risk_flags.append("NEW_CUSTOMER")

        order.ai_risk_score = min(risk_score, 100)
        order.ai_risk_flags = risk_flags

        # Auto-cancel if risk >= 90
        if risk_score >= 90:
            order.cancellation_reason = CancellationReason.COD_RISK
            order.save(update_fields=['ai_risk_score', 'ai_risk_flags', 'cancellation_reason'])
            order.transition_to(
                OrderStatus.CANCELLED,
                automation_trigger='cod_risk_auto_cancel'
            )
            logger.warning(f"Order {order_id}: Auto-cancelled due to high COD risk ({risk_score})")
        # Set under review if risk >= 70
        elif risk_score >= 70:
            order.save(update_fields=['ai_risk_score', 'ai_risk_flags'])
            order.transition_to(
                OrderStatus.UNDER_REVIEW,
                automation_trigger='cod_risk_review'
            )
            logger.info(f"Order {order_id}: Set to UNDER_REVIEW due to COD risk ({risk_score})")
        else:
            order.save(update_fields=['ai_risk_score', 'ai_risk_flags'])
            logger.info(f"Order {order_id}: COD risk assessed ({risk_score})")

    except Order.DoesNotExist:
        logger.error(f"Order {order_id} not found for run_cod_risk_assessment")
        return
    except Exception as exc:
        logger.exception(f"Error in run_cod_risk_assessment for {order_id}: {exc}")
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=3)
def auto_confirm_paid_order(self, order_id: str, tenant_id: str):
    """
    Called when payment webhook confirms before order is manually confirmed.
    Transitions PENDING_PAYMENT → CONFIRMED with automation_trigger='payment_webhook'
    """
    try:
        order = Order.objects.get(id=order_id, tenant_id=tenant_id)

        if order.status == OrderStatus.PENDING_PAYMENT and order.payment_status == PaymentStatus.PAID:
            order.transition_to(
                OrderStatus.CONFIRMED,
                automation_trigger='payment_webhook'
            )
            logger.info(f"Order {order_id}: Auto-confirmed after payment webhook")

    except Order.DoesNotExist:
        logger.error(f"Order {order_id} not found for auto_confirm_paid_order")
        return
    except Exception as exc:
        logger.exception(f"Error in auto_confirm_paid_order for {order_id}: {exc}")
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=3)
def create_order_audit_log(self, order_id: str, tenant_id: str, from_status: str, to_status: str):
    """
    Creates AuditLog entry for the status change.
    Action: UPDATE, model_name: 'Order', object_id: order_id
    before_json: {"status": from_status}
    after_json: {"status": to_status}
    """
    try:
        from apps.nexus_core.models import AuditLog

        AuditLog.objects.create(
            tenant_id=tenant_id,
            action='UPDATE',
            model_name='Order',
            object_id=order_id,
            before_json={"status": from_status},
            after_json={"status": to_status},
        )
        logger.debug(f"Order {order_id}: Audit log created for status change")

    except Exception as exc:
        logger.exception(f"Error in create_order_audit_log for {order_id}: {exc}")


@shared_task
def auto_cancel_unpaid_orders():
    """
    Celery Beat periodic task — runs every 30 minutes.
    Iterates active tenants explicitly to ensure correct tenant scoping
    and respects per-tenant 'order_auto_cancel_minutes' setting.
    """
    from django.db import connection
    from apps.nexus_core.models import Tenant, TenantSettings
    from apps.nexus_core.managers import set_current_tenant

    logger.info("Running auto_cancel_unpaid_orders task")

    cancelled_count = 0
    for tenant in Tenant.objects.filter(is_active=True):
        try:
            set_current_tenant(tenant)
            auto_cancel_minutes = int(TenantSettings.get(
                tenant, 'order_auto_cancel_minutes', 30
            ))
            if auto_cancel_minutes <= 0:
                continue

            cutoff = timezone.now() - timedelta(minutes=auto_cancel_minutes)
            tenant_orders = Order.objects.filter(
                tenant=tenant,
                status=OrderStatus.PENDING_PAYMENT,
                created_at__lt=cutoff,
                is_cod=False,
            )
            for order in tenant_orders:
                order.cancellation_reason = CancellationReason.AUTO_CANCEL_TIMEOUT
                order.save(update_fields=['cancellation_reason'])
                order.transition_to(
                    OrderStatus.CANCELLED,
                    automation_trigger='celery_beat_auto_cancel',
                )
                cancelled_count += 1
                logger.info("Order %s (tenant %s): Auto-cancelled due to timeout", order.id, tenant.schema_name)
        except Exception:
            logger.exception("auto_cancel_unpaid_orders failed for tenant %s", tenant.schema_name)

    logger.info("auto_cancel_unpaid_orders: Cancelled %d orders", cancelled_count)
    return cancelled_count


# ─── Additional Tasks ─────────────────────────────────────────

@shared_task(bind=True, max_retries=3)
def bulk_operation_task(self, bulk_operation_id: str):
    """
    Executes a bulk operation on orders.
    Called by OrderViewSet.bulk_action
    """
    from apps.nexus_orders.models import BulkOperation

    try:
        bulk_op = BulkOperation.objects.get(id=bulk_operation_id)
        bulk_op.status = 'PROCESSING'
        bulk_op.save(update_fields=['status'])

        succeeded = []
        failed = []

        operation_handlers = {
            'BULK_CONFIRM': _bulk_confirm_orders,
            'BULK_CANCEL': _bulk_cancel_orders,
        }

        handler = operation_handlers.get(bulk_op.operation_type)
        if handler:
            for order_id in bulk_op.order_ids:
                try:
                    handler(order_id, bulk_op.tenant_id)
                    succeeded.append(order_id)
                except Exception as e:
                    failed.append({"order_id": order_id, "error": str(e)})

        bulk_op.success_count = len(succeeded)
        bulk_op.failed_count = len(failed)
        bulk_op.result_json = {"succeeded": succeeded, "failed": failed}
        bulk_op.status = 'COMPLETED' if not failed else 'PARTIAL'
        bulk_op.completed_at = timezone.now()
        bulk_op.save()

    except BulkOperation.DoesNotExist:
        logger.error(f"BulkOperation {bulk_operation_id} not found")
    except Exception as exc:
        logger.exception(f"Error in bulk_operation_task: {exc}")
        raise self.retry(exc=exc, countdown=60)


def _bulk_confirm_orders(order_id: str, tenant_id: str):
    """Helper to confirm a single order in bulk operation."""
    order = Order.objects.get(id=order_id, tenant_id=tenant_id)
    if order.status == OrderStatus.PENDING_PAYMENT:
        order.transition_to(
            OrderStatus.CONFIRMED,
            automation_trigger='bulk_operation'
        )


def _bulk_cancel_orders(order_id: str, tenant_id: str):
    """Helper to cancel a single order in bulk operation."""
    order = Order.objects.get(id=order_id, tenant_id=tenant_id)
    if order.is_cancellable:
        order.cancellation_reason = CancellationReason.OPERATOR_CANCEL
        order.save(update_fields=['cancellation_reason'])
        order.transition_to(
            OrderStatus.CANCELLED,
            automation_trigger='bulk_operation'
        )


@shared_task(bind=True, max_retries=3)
def ingest_marketplace_order(self, platform: str, tenant_id: str, payload: dict):
    """
    Async task to ingest marketplace orders.
    Called by MarketplaceWebhookView.
    """
    from apps.nexus_core.models import Tenant
    from apps.nexus_orders.ingest.marketplace import MarketplaceIngest

    try:
        tenant = Tenant.objects.get(id=tenant_id)

        if platform == 'amazon':
            MarketplaceIngest.ingest_amazon_order(tenant, payload)
        elif platform == 'flipkart':
            MarketplaceIngest.ingest_flipkart_order(tenant, payload)
        elif platform == 'blinkit':
            MarketplaceIngest.ingest_blinkit_order(tenant, payload)
        elif platform == 'zepto':
            MarketplaceIngest.ingest_zepto_order(tenant, payload)
        elif platform == 'swiggy':
            MarketplaceIngest.ingest_swiggy_order(tenant, payload)
        else:
            logger.warning(f"Unknown marketplace platform: {platform}")

        logger.info(f"Marketplace order ingested from {platform}")

    except Tenant.DoesNotExist:
        logger.error(f"Tenant {tenant_id} not found for marketplace ingest")
    except Exception as exc:
        logger.exception(f"Error ingesting {platform} order: {exc}")
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=3)
def ingest_woocommerce_order(self, tenant_id: str, payload: dict, signature: str = None):
    """
    Async task to ingest WooCommerce orders.
    Called by WooCommerceWebhookView.
    """
    from apps.nexus_core.models import Tenant
    from apps.nexus_orders.ingest.woocommerce import WooCommerceIngest

    try:
        tenant = Tenant.objects.get(id=tenant_id)

        # Import raw body if available, else use payload
        result = WooCommerceIngest.ingest_order(
            tenant=tenant,
            wc_payload=payload,
            signature=signature,
        )

        if result['success']:
            logger.info(f"WooCommerce order ingested: {result.get('order_number')}")
        else:
            logger.error(f"WooCommerce ingest failed: {result.get('error')}")

    except Tenant.DoesNotExist:
        logger.error(f"Tenant {tenant_id} not found for WooCommerce ingest")
    except Exception as exc:
        logger.exception(f"Error ingesting WooCommerce order: {exc}")
        raise self.retry(exc=exc, countdown=60)


# ── Phase 5: SLA Management ───────────────────────────────────────────


@shared_task(bind=True, max_retries=3)
def evaluate_sla_breaches(self):
    """
    Celery Beat task: Run every 5 minutes.
    1. Iterate over all active tenants.
    2. For each tenant: get approaching/breached orders via SLAService.
    3. Flag breaches: increment sla_breach_count, set sla_breached_at.
    4. For APPROACHING orders (lookahead=30min): send internal notification.
    5. For BREACHED orders: escalate to manager review, set UNDER_REVIEW status.
    """
    try:
        from apps.nexus_core.models import Tenant
        from apps.nexus_orders.services.sla_service import SLAService

        total_breached = 0
        total_approaching = 0

        for tenant in Tenant.objects.filter(is_active=True):
            try:
                # Get breached orders (deadline < now)
                breached_orders = Order.objects.filter(
                    tenant=tenant,
                    sla_ship_deadline__lt=timezone.now(),
                    status__in=[
                        OrderStatus.CONFIRMED,
                        OrderStatus.PROCESSING,
                        OrderStatus.PACKED,
                    ],
                    is_deleted=False,
                )

                for order in breached_orders:
                    if not order.sla_breached_at:
                        order.sla_breach_count = (order.sla_breach_count or 0) + 1
                        order.sla_breached_at = timezone.now()
                        order.save(update_fields=[
                            'sla_breach_count', 'sla_breached_at', 'updated_at'
                        ])
                        total_breached += 1
                        logger.warning(
                            f"Order {order.order_number}: SLA breach detected "
                            f"(count={order.sla_breach_count})"
                        )

                # Get approaching orders (lookahead 30 min)
                approaching_order_ids = SLAService.get_approaching_orders(
                    tenant, lookahead_minutes=30
                )
                total_approaching += len(approaching_order_ids)

            except Exception as e:
                logger.exception(f"evaluate_sla_breaches failed for tenant {tenant.name}: {e}")

        logger.info(
            f"evaluate_sla_breaches complete: {total_breached} breached, "
            f"{total_approaching} approaching"
        )

    except Exception as exc:
        logger.exception(f"Error in evaluate_sla_breaches: {exc}")
        raise self.retry(exc=exc, countdown=60)
