"""
Dukaan order ingest for Nexus Bridge.

Converts Dukaan webhook payloads to Nexus orders.
"""
import logging
from typing import Optional

from django.db import transaction
from django.utils import timezone

from apps.nexus_core.models import Tenant
from apps.nexus_orders.services.order_factory import OrderFactory
from apps.nexus_orders.models import (
    FulfilmentType,
    Order,
    OrderChannel,
    OrderStatus,
)

from ..models import DukaanOrderMapping, DukaanWebhookLog
from ..services.dukaan_client import normalize_dukaan_order

logger = logging.getLogger(__name__)


class DukaanIngest:
    """
    Ingest Dukaan orders into Nexus.

    Handles:
    - Order creation from webhooks
    - Order status updates
    - Idempotency via Dukaan order ID
    """

    @staticmethod
    def ingest_order(
        tenant: Tenant,
        dukaan_payload: dict,
        raw_body: Optional[bytes] = None,
        signature: Optional[str] = None,
    ) -> dict:
        """
        Ingest a new Dukaan order.

        Args:
            tenant: The tenant object
            dukaan_payload: The Dukaan order payload
            raw_body: Raw webhook body (for signature verification)
            signature: Webhook signature (for signature verification)

        Returns:
            Dict with {success: bool, order_id: str, error: str}
        """
        try:
            # Extract order data from webhook payload
            order_data = dukaan_payload.get('order', dukaan_payload)
            dukaan_order_id = order_data.get('order_id', '')

            if not dukaan_order_id:
                return {'success': False, 'error': 'Missing order_id in payload'}

            # Check for existing mapping (idempotency)
            existing = DukaanOrderMapping.objects.filter(
                tenant=tenant,
                dukaan_order_id=dukaan_order_id,
            ).first()

            if existing:
                return {
                    'success': True,
                    'order_id': str(existing.nexus_order.id),
                    'dukaan_order_id': dukaan_order_id,
                    'status': 'already_exists',
                }

            # Normalize Dukaan order to Nexus format
            normalized = normalize_dukaan_order(order_data, tenant)

            # Create order using OrderFactory
            with transaction.atomic():
                nexus_order = OrderFactory.create_from_payload(
                    tenant=tenant,
                    payload=normalized,
                    channel=OrderChannel.WEBSITE,
                    fulfilment_type=FulfilmentType.SELF_SHIP,
                    validate_token=False,
                )

                # Create mapping record
                DukaanOrderMapping.objects.create(
                    tenant=tenant,
                    dukaan_order_id=dukaan_order_id,
                    dukaan_order_number=order_data.get('order_number', ''),
                    nexus_order=nexus_order,
                    dukaan_status=order_data.get('status', ''),
                    last_synced_at=timezone.now(),
                )

                return {
                    'success': True,
                    'order_id': str(nexus_order.id),
                    'order_number': nexus_order.order_number,
                    'dukaan_order_id': dukaan_order_id,
                    'status': 'created',
                }

        except Exception as exc:
            logger.exception('Dukaan order ingest failed: %s', exc)
            return {'success': False, 'error': str(exc)}

    @staticmethod
    def ingest_order_update(
        tenant: Tenant,
        dukaan_payload: dict,
        raw_body: Optional[bytes] = None,
        signature: Optional[str] = None,
    ) -> dict:
        """
        Process an order update from Dukaan.

        Args:
            tenant: The tenant object
            dukaan_payload: The Dukaan order payload
            raw_body: Raw webhook body (for signature verification)
            signature: Webhook signature (for signature verification)

        Returns:
            Dict with {success: bool, order_id: str, error: str}
        """
        try:
            # Extract order data from webhook payload
            order_data = dukaan_payload.get('order', dukaan_payload)
            dukaan_order_id = order_data.get('order_id', '')

            if not dukaan_order_id:
                return {'success': False, 'error': 'Missing order_id in payload'}

            # Find existing mapping
            mapping = DukaanOrderMapping.objects.filter(
                tenant=tenant,
                dukaan_order_id=dukaan_order_id,
            ).select_related('nexus_order').first()

            if not mapping:
                # Order doesn't exist - create it instead
                return DukaanIngest.ingest_order(
                    tenant=tenant,
                    dukaan_payload=dukaan_payload,
                    raw_body=raw_body,
                    signature=signature,
                )

            nexus_order = mapping.nexus_order
            dukaan_status = order_data.get('status', '').lower()

            # Map Dukaan status to Nexus status
            status_map = {
                'pending': OrderStatus.CONFIRMED,
                'confirmed': OrderStatus.CONFIRMED,
                'processing': OrderStatus.PROCESSING,
                'packed': OrderStatus.PACKED,
                'shipped': OrderStatus.SHIPPED,
                'delivered': OrderStatus.DELIVERED,
                'cancelled': OrderStatus.CANCELLED,
                'canceled': OrderStatus.CANCELLED,
                'refunded': OrderStatus.CANCELLED,
                'returned': OrderStatus.RETURNED,
            }

            new_status = status_map.get(dukaan_status)

            if new_status and nexus_order.status != new_status:
                old_status = nexus_order.status
                nexus_order.status = new_status
                nexus_order.save(update_fields=['status', 'updated_at'])

                logger.info(
                    'Dukaan order %s status updated: %s -> %s',
                    dukaan_order_id, old_status, new_status
                )

            # Update mapping
            mapping.dukaan_status = order_data.get('status', '')
            mapping.last_synced_at = timezone.now()
            mapping.save()

            return {
                'success': True,
                'order_id': str(nexus_order.id),
                'order_number': nexus_order.order_number,
                'dukaan_order_id': dukaan_order_id,
                'status': 'updated',
            }

        except Exception as exc:
            logger.exception('Dukaan order update failed: %s', exc)
            return {'success': False, 'error': str(exc)}

    @staticmethod
    def verify_webhook_signature(
        raw_body: bytes,
        signature: str,
        secret: str,
    ) -> bool:
        """
        Verify Dukaan webhook signature.

        Args:
            raw_body: Raw request body
            signature: Signature from header
            secret: Webhook secret

        Returns:
            True if signature is valid
        """
        import hmac
        import hashlib

        if not secret or not signature:
            return False

        expected = hmac.new(
            secret.encode(),
            raw_body,
            hashlib.sha256,
        ).hexdigest()

        return hmac.compare_digest(signature, expected)
