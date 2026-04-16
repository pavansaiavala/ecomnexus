import logging

from celery import shared_task
from django.utils import timezone

from apps.nexus_logistics.models import Carrier, Shipment, ShipmentEvent

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3)
def sync_shipment_tracking(self, shipment_id: str, tenant_id: str):
    """
    Sync tracking updates for a shipment from carrier API.
    Called periodically or on webhook.
    """
    try:
        shipment = Shipment.objects.get(id=shipment_id, tenant_id=tenant_id)
        carrier = shipment.carrier

        # Get appropriate adapter
        from apps.nexus_logistics.services.label_service import LabelService
        adapter_class = LabelService.get_adapter(carrier.code)

        if not adapter_class:
            logger.warning(f"No adapter for carrier {carrier.code}")
            return

        adapter = adapter_class(carrier)
        events = adapter.track_shipment(shipment.awb)

        # Process events
        for event_data in events:
            # Check if event already exists (idempotency)
            event_ts = event_data.get('event_timestamp')
            existing = ShipmentEvent.objects.filter(
                tenant_id=tenant_id,
                shipment=shipment,
                event_timestamp=event_ts,
                event_type=event_data['event_type']
            ).exists()

            if not existing:
                ShipmentEvent.objects.create(
                    tenant_id=tenant_id,
                    shipment=shipment,
                    event_type=event_data['event_type'],
                    event_code=event_data.get('event_code', ''),
                    event_description=event_data['event_description'],
                    location=event_data.get('location', ''),
                    city=event_data.get('city', ''),
                    state=event_data.get('state', ''),
                    pincode=event_data.get('pincode', ''),
                    event_timestamp=event_ts,
                    raw_payload=event_data.get('raw_payload', {}),
                )

                # Update shipment status based on event
                _update_shipment_status(shipment, event_data['event_type'])

        shipment.tracking_synced_at = timezone.now()
        shipment.save(update_fields=['tracking_synced_at'])

        logger.info(f"Synced {len(events)} tracking events for {shipment.awb}")

    except Shipment.DoesNotExist:
        logger.error(f"Shipment {shipment_id} not found")
    except Exception as exc:
        logger.exception(f"Error syncing tracking for {shipment_id}: {exc}")
        raise self.retry(exc=exc, countdown=300)


def _update_shipment_status(shipment: Shipment, event_type: str):
    """Update shipment status and propagate to linked Order."""
    from apps.nexus_orders.models import Order, OrderStatus

    STATUS_MAP = {
        'PICKUP':             'PICKED_UP',
        'IN_TRANSIT':         'IN_TRANSIT',
        'OUT_FOR_DELIVERY':   'OUT_FOR_DELIVERY',
        'DELIVERED':          'DELIVERED',
        'NDR':                'NDR',
        'RTO':                'RTO_INITIATED',
        'EXCEPTION':          'NDR',
        'MANIFESTED':         'PICKED_UP',
    }
    new_shipment_status = STATUS_MAP.get(event_type)
    if not new_shipment_status or new_shipment_status == shipment.status:
        return

    shipment.previous_status = shipment.status
    shipment.status = new_shipment_status
    if event_type == 'DELIVERED':
        from django.utils import timezone
        shipment.delivered_at = timezone.now()
    shipment.save(update_fields=['status', 'previous_status', 'delivered_at', 'updated_at'])

    # Propagate to Order
    ORDER_TRANSITION_MAP = {
        'PICKED_UP':          OrderStatus.SHIPPED,
        'IN_TRANSIT':         OrderStatus.IN_LOGISTICS,
        'OUT_FOR_DELIVERY':   OrderStatus.OUT_FOR_DELIVERY,
        'DELIVERED':          OrderStatus.DELIVERED,
        'RTO_INITIATED':      OrderStatus.RTO_INITIATED,
    }
    new_order_status = ORDER_TRANSITION_MAP.get(new_shipment_status)
    if new_order_status:
        try:
            order = Order.objects.get(id=shipment.order_id, tenant=shipment.tenant)
            if order.status != new_order_status:
                order.transition_to(
                    new_order_status,
                    automation_trigger=f'carrier_tracking_{event_type.lower()}',
                )
        except (Order.DoesNotExist, Exception) as e:
            logger.exception('Failed to transition order %s on tracking event: %s', shipment.order_id, e)


@shared_task(bind=True, max_retries=3)
def process_carrier_webhook(self, carrier_code: str, tenant_id: str, payload: dict):
    """
    Process webhook from carrier.
    """
    try:
        carrier = Carrier.objects.get(code=carrier_code, tenant_id=tenant_id)

        # Extract AWB and event from payload (carrier-specific)
        awb = _extract_awb_from_webhook(carrier_code, payload)
        if not awb:
            logger.warning(f"No AWB found in webhook payload for {carrier_code}")
            return

        try:
            shipment = Shipment.objects.get(awb=awb, tenant_id=tenant_id)
        except Shipment.DoesNotExist:
            logger.warning(f"Shipment with AWB {awb} not found")
            return

        # Create shipment event
        event_data = _normalize_webhook_payload(carrier_code, payload)
        if event_data:
            ShipmentEvent.objects.create(
                tenant_id=tenant_id,
                shipment=shipment,
                event_type=event_data['event_type'],
                event_code=event_data.get('event_code', ''),
                event_description=event_data['event_description'],
                location=event_data.get('location', ''),
                event_timestamp=event_data.get('event_timestamp', timezone.now()),
                raw_payload=payload,
            )

            # Update shipment status
            _update_shipment_status(shipment, event_data['event_type'])

        logger.info(f"Processed webhook for {awb}")

    except Carrier.DoesNotExist:
        logger.error(f"Carrier {carrier_code} not found for tenant {tenant_id}")
    except Exception as exc:
        logger.exception(f"Error processing webhook: {exc}")
        raise self.retry(exc=exc, countdown=60)


def _extract_awb_from_webhook(carrier_code: str, payload: dict) -> str:
    """Extract AWB from carrier webhook payload."""
    extractors = {
        'SHIPROCKET': lambda p: p.get('awb') or p.get('awb_code'),
        'DELHIVERY': lambda p: p.get('waybill') or p.get('Waybill'),
        'EKART': lambda p: p.get('tracking_id') or p.get('shipment_id'),
    }
    extractor = extractors.get(carrier_code, lambda p: p.get('awb'))
    return extractor(payload)


def _normalize_webhook_payload(carrier_code: str, payload: dict) -> dict:
    """Normalize carrier webhook to standard format."""
    normalizers = {
        'SHIPROCKET': _normalize_shiprocket_webhook,
        'DELHIVERY': _normalize_delhivery_webhook,
        'EKART': _normalize_ekart_webhook,
    }
    normalizer = normalizers.get(carrier_code)
    return normalizer(payload) if normalizer else None


def _normalize_shiprocket_webhook(payload: dict) -> dict:
    """Normalize Shiprocket webhook."""
    scan = payload.get('scan', {})
    return {
        'event_type': _map_shiprocket_status(scan.get('status')),
        'event_code': scan.get('status_code', ''),
        'event_description': scan.get('status', ''),
        'location': scan.get('location', ''),
        'event_timestamp': scan.get('date'),
    }


def _normalize_delhivery_webhook(payload: dict) -> dict:
    """Normalize Delhivery webhook."""
    scan = payload.get('Scan', {})
    return {
        'event_type': _map_delhivery_status(scan.get('Scan')),
        'event_code': scan.get('ScanCode', ''),
        'event_description': scan.get('Scan', ''),
        'location': scan.get('ScanLocation', ''),
        'event_timestamp': scan.get('ScanDateTime'),
    }


def _normalize_ekart_webhook(payload: dict) -> dict:
    """Normalize Ekart webhook."""
    return {
        'event_type': _map_ekart_status(payload.get('status')),
        'event_code': payload.get('status_code', ''),
        'event_description': payload.get('status', ''),
        'location': payload.get('location', ''),
        'event_timestamp': payload.get('timestamp'),
    }


def _map_shiprocket_status(status: str) -> str:
    mapping = {
        'PICKED UP': 'PICKUP',
        'IN TRANSIT': 'IN_TRANSIT',
        'OUT FOR DELIVERY': 'OUT_FOR_DELIVERY',
        'DELIVERED': 'DELIVERED',
        'UNDELIVERED': 'NDR',
        'RTO': 'RTO',
    }
    return mapping.get(status, 'IN_TRANSIT')


def _map_delhivery_status(status: str) -> str:
    mapping = {
        'PICKED UP': 'PICKUP',
        'IN TRANSIT': 'IN_TRANSIT',
        'OUT FOR DELIVERY': 'OUT_FOR_DELIVERY',
        'DELIVERED': 'DELIVERED',
        'UNDELIVERED': 'NDR',
        'RETURN TO ORIGIN': 'RTO',
    }
    return mapping.get(status, 'IN_TRANSIT')


def _map_ekart_status(status: str) -> str:
    mapping = {
        'PICKED_UP': 'PICKUP',
        'IN_TRANSIT': 'IN_TRANSIT',
        'OUT_FOR_DELIVERY': 'OUT_FOR_DELIVERY',
        'DELIVERED': 'DELIVERED',
        'UNDELIVERED': 'NDR',
        'RTO_INITIATED': 'RTO',
    }
    return mapping.get(status, 'IN_TRANSIT')


@shared_task
def batch_sync_tracking():
    """
    Periodic task to sync tracking for all active shipments.
    Runs every 30 minutes via Celery Beat.
    """
    cutoff = timezone.now() - timezone.timedelta(minutes=30)

    # Get shipments that need tracking sync
    shipments = Shipment.objects.filter(
        status__in=['PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'NDR'],
    ).exclude(
        tracking_synced_at__gt=cutoff
    )[:100]  # Limit batch size

    for shipment in shipments:
        sync_shipment_tracking.delay(str(shipment.id), str(shipment.tenant_id))

    logger.info(f"Queued {shipments.count()} shipments for tracking sync")
    return shipments.count()


@shared_task(bind=True, max_retries=2)
def generate_label_task(self, shipment_id: str, tenant_id: str):
    """
    Async task to generate shipping label.
    """
    try:
        from apps.nexus_logistics.services.label_service import LabelService

        shipment = Shipment.objects.get(id=shipment_id, tenant_id=tenant_id)
        result = LabelService.generate_label(shipment)

        logger.info(f"Generated label for shipment {shipment_id}: {result['awb']}")
        return result

    except Shipment.DoesNotExist:
        logger.error(f"Shipment {shipment_id} not found")
    except Exception as exc:
        logger.exception(f"Error generating label: {exc}")
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=2)
def auto_assign_carrier(self, order_id: str, tenant_id: str):
    """
    Auto-assign carrier to order based on routing rules.
    Called when order is confirmed.
    """
    try:
        from apps.nexus_logistics.models import Shipment
        from apps.nexus_logistics.services.carrier_router import CarrierRouter
        from apps.nexus_logistics.services.label_service import LabelService
        from apps.nexus_orders.models import Order

        order = Order.objects.get(id=order_id, tenant_id=tenant_id)

        # Skip if already has shipment
        if order.shipments.exists():
            return

        # Build order data for routing
        order_data = {
            'payment_method': 'COD' if order.is_cod else 'PREPAID',
            'weight_g': sum(
                (li.product.weight or 0) * 1000 * li.quantity
                for li in order.line_items.filter(is_deleted=False)
            ),
            'pincode': order.shipping_address.get('pincode', ''),
            'declared_value_paise': order.grand_total_paise,
            'is_b2b': False,  # Could be determined from order type
        }

        # Select carrier
        carrier = CarrierRouter.select_carrier(order.tenant, order_data)
        if not carrier:
            logger.error(f"No carrier found for order {order_id}")
            return

        # Create shipment
        shipment = Shipment.objects.create(
            tenant=order.tenant,
            order=order,
            carrier=carrier,
            weight_declared_g=order_data['weight_g'],
            dimensions_cm={'l': 10, 'w': 10, 'h': 5},  # Default, should be calculated
            item_count=order.line_items.filter(is_deleted=False).count(),
            item_skus_json=[
                li.sku for li in order.line_items.filter(is_deleted=False)
            ],
        )

        # Generate label
        LabelService.generate_label(shipment)

        # Update order
        order.selected_carrier_code = carrier.code
        order.save(update_fields=['selected_carrier_code'])

        logger.info(f"Auto-assigned carrier {carrier.code} to order {order.order_number}")

    except Order.DoesNotExist:
        logger.error(f"Order {order_id} not found")
    except Exception as exc:
        logger.exception(f"Error auto-assigning carrier: {exc}")
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=3)
def analyze_ndr(self, ndr_id: str):
    """
    Analyze NDR using AI/rule-based scoring.
    """
    try:
        from apps.nexus_logistics.services.ndr_engine import NDREngine
        NDREngine.analyze_ndr(ndr_id)
    except Exception as exc:
        logger.exception(f"Error analyzing NDR: {exc}")
        raise self.retry(exc=exc, countdown=60)


@shared_task
def poll_carrier_tracking():
    """
    Celery Beat — every 4 hours.
    Polls carrier tracking API for shipments that don't support webhooks.
    Processes in batches of 100, sorted by oldest sync_at first.
    """
    from apps.nexus_core.models import Tenant
    from apps.nexus_core.managers import set_current_tenant
    from django.utils import timezone
    from datetime import timedelta

    cutoff = timezone.now() - timedelta(hours=4)
    ACTIVE_STATUSES = ['CREATED', 'LABEL_GENERATED', 'PICKUP_SCHEDULED', 'PICKED_UP',
                       'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'NDR']
    for tenant in Tenant.objects.filter(is_active=True):
        set_current_tenant(tenant)
        stale_shipments = Shipment.objects.filter(
            tenant=tenant,
            status__in=ACTIVE_STATUSES,
        ).filter(
            tracking_synced_at__lt=cutoff,
        ).order_by('tracking_synced_at')[:100]
        for shipment in stale_shipments:
            sync_shipment_tracking.delay(str(shipment.id), str(tenant.id))
    logger.info('poll_carrier_tracking: queued tracking sync jobs')


@shared_task(bind=True, max_retries=2)
def analyse_ndr_zeron(self, ndr_id: str):
    """AI analysis of NDR via Zeron. Sets ai_verdict, ai_recommended_action."""
    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_logistics.models import NDR
        from apps.nexus_zeron.services.router import run_inference

        ndr = NDR.objects.all_tenants().get(id=ndr_id)
        set_current_tenant(ndr.tenant)

        context = {
            'awb': ndr.shipment.awb,
            'carrier': ndr.shipment.carrier.code,
            'ndr_reason': ndr.reason,
            'attempt_number': ndr.attempt_number,
            'customer_response': ndr.customer_response,
            'order_value_paise': str(ndr.shipment.order.grand_total_paise),
            'is_cod': str(ndr.shipment.order.is_cod),
            'city': ndr.shipment.order.shipping_address.get('city', ''),
        }
        result = run_inference(
            task_type='ndr_analysis',
            system_prompt=(
                'Analyse this non-delivery report. Based on the reason and customer response, '
                'recommend the best action. Respond with JSON: '
                '{"verdict": "REATTEMPT|RTO|CALL_CUSTOMER|INVESTIGATE", '
                '"confidence": 0-100, "reasoning": "...", '
                '"recommended_action": "...", "flags": []}'
            ),
            user_input=str(context),
        )
        if result.success and isinstance(result.output, dict):
            ndr.ai_verdict             = result.output.get('verdict', '')
            ndr.ai_confidence          = result.output.get('confidence', 0)
            ndr.ai_reasoning           = result.output.get('reasoning', '')
            ndr.ai_recommended_action  = result.output.get('recommended_action', '')
            ndr.ai_flags_json          = result.output.get('flags', [])
            ndr.save(update_fields=['ai_verdict','ai_confidence','ai_reasoning',
                                    'ai_recommended_action','ai_flags_json','updated_at'])
        logger.info('NDR %s analysed: verdict=%s', ndr_id, ndr.ai_verdict)
    except Exception as exc:
        logger.exception('analyse_ndr_zeron failed for %s', ndr_id)
        raise self.retry(exc=exc, countdown=60)
