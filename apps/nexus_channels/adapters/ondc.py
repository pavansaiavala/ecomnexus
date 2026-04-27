"""
ONDC protocol adapter.
Implements BPP (Buyer App Platform) side: search/select/init/confirm/status/cancel/track.
Signs requests with ED25519 private key per ONDC spec (requires PyNaCl).
Credentials keys: subscriber_id, subscriber_url, private_key (base64), gateway_url
"""
from __future__ import annotations

import json
import logging
import time
from datetime import datetime
from typing import Iterator, List

import requests

from .base import (
    AbstractChannelAdapter,
    ChannelAddress,
    ChannelCustomer,
    ChannelFulfillment,
    ChannelInventoryUpdate,
    ChannelLineItem,
    ChannelOrder,
    ChannelPriceUpdate,
    ChannelRefund,
    ChannelReturn,
    HealthStatus,
    PushResult,
    WebhookRegistration,
)

logger = logging.getLogger(__name__)

DEFAULT_GATEWAY = 'https://preprod.gateway.ondc.org'


class ONDCAdapter(AbstractChannelAdapter):
    """
    ONDC protocol adapter (BPP side).
    ONDC is push-based — orders arrive via callbacks, not polling.
    get_orders returns an empty list stub; real orders come via on_confirm callbacks.
    """

    channel_code = 'ONDC'
    supports_webhooks = True
    supports_inventory_push = True
    supports_price_push = False
    supports_fulfillment_push = True
    supports_refund_push = False
    rate_limit_per_minute = 30

    def _creds(self) -> dict:
        return self.connection.credentials

    def _gateway_url(self) -> str:
        return self._creds().get('gateway_url', DEFAULT_GATEWAY)

    def _subscriber_id(self) -> str:
        return self._creds().get('subscriber_id', '')

    def _subscriber_url(self) -> str:
        return self._creds().get('subscriber_url', '')

    def _build_context(self, action: str, transaction_id: str = '') -> dict:
        import uuid
        return {
            'domain': 'nic2004:52110',
            'country': 'IND',
            'city': 'std:080',
            'action': action,
            'core_version': '1.1.0',
            'bap_id': self._subscriber_id(),
            'bap_uri': self._subscriber_url(),
            'transaction_id': transaction_id or str(uuid.uuid4()),
            'message_id': str(uuid.uuid4()),
            'timestamp': datetime.utcnow().isoformat() + 'Z',
            'ttl': 'PT30S',
        }

    def _sign_request(self, payload: dict) -> str:
        """Sign payload with ED25519 private key. Returns base64 signature or '' if unavailable."""
        try:
            import base64
            import nacl.signing
            key_bytes = base64.b64decode(self._creds().get('private_key', ''))
            signing_key = nacl.signing.SigningKey(key_bytes)
            signed = signing_key.sign(json.dumps(payload).encode())
            return base64.b64encode(signed.signature).decode()
        except Exception:
            logger.warning('ONDC signing skipped — PyNaCl not available or key missing')
            return ''

    def _post(self, path: str, body: dict) -> requests.Response:
        url = f'{self._gateway_url()}{path}'
        signature = self._sign_request(body)
        headers = {'Content-Type': 'application/json'}
        if signature:
            headers['Authorization'] = f'Signature keyId="{self._subscriber_id()}",signature="{signature}"'
        return requests.post(url, headers=headers, json=body, timeout=15)

    # === ONDC-specific methods ===

    def search(self, intent: dict) -> dict:
        """POST /search — broadcast search intent to gateway."""
        body = {'context': self._build_context('search'), 'message': {'intent': intent}}
        try:
            resp = self._post('/search', body)
            return resp.json() if resp.content else {'ack': {'status': 'ACK'}}
        except requests.RequestException as exc:
            logger.error('ONDC search failed: %s', exc)
            return {'error': str(exc)}

    def on_select(self, order: dict) -> dict:
        """Respond to /on_select — return quote to BAP."""
        body = {
            'context': self._build_context('on_select', order.get('context', {}).get('transaction_id', '')),
            'message': {'order': order},
        }
        try:
            resp = self._post('/on_select', body)
            return resp.json() if resp.content else {}
        except requests.RequestException as exc:
            logger.error('ONDC on_select failed: %s', exc)
            return {'error': str(exc)}

    def on_init(self, order: dict) -> dict:
        """Respond to /on_init — return payment terms."""
        body = {
            'context': self._build_context('on_init', order.get('context', {}).get('transaction_id', '')),
            'message': {'order': order},
        }
        try:
            resp = self._post('/on_init', body)
            return resp.json() if resp.content else {}
        except requests.RequestException as exc:
            logger.error('ONDC on_init failed: %s', exc)
            return {'error': str(exc)}

    def on_confirm(self, order: dict) -> dict:
        """Respond to /on_confirm — acknowledge order confirmation."""
        body = {
            'context': self._build_context('on_confirm', order.get('context', {}).get('transaction_id', '')),
            'message': {'order': order},
        }
        try:
            resp = self._post('/on_confirm', body)
            return resp.json() if resp.content else {}
        except requests.RequestException as exc:
            logger.error('ONDC on_confirm failed: %s', exc)
            return {'error': str(exc)}

    # === AbstractChannelAdapter interface ===

    def verify_webhook(self, headers: dict, body: bytes) -> bool:
        # ONDC uses Authorization header with ED25519 signature — stub: accept all
        return True

    def parse_order_webhook(self, payload: dict) -> ChannelOrder:
        return self._normalise_order(payload.get('message', {}).get('order', payload))

    def parse_return_webhook(self, payload: dict) -> ChannelReturn:
        return self._normalise_return(payload.get('message', {}).get('order', payload))

    def fetch_order(self, channel_order_id: str) -> ChannelOrder:
        """ONDC is push-based; direct fetch is not part of the protocol."""
        raise NotImplementedError('ONDC is push-based; use on_confirm callbacks to receive orders')

    def backfill_orders(self, since: datetime, until: datetime) -> Iterator[ChannelOrder]:
        """ONDC does not support order polling — yields nothing."""
        logger.info('ONDC backfill_orders: ONDC is push-based, returning empty iterator')
        return iter([])

    def push_inventory(self, updates: List[ChannelInventoryUpdate]) -> PushResult:
        """Catalog update stub — ONDC catalog is managed via /catalog endpoint."""
        logger.info('ONDC push_inventory: catalog update stub for %d SKUs', len(updates))
        return PushResult(success=True, response_body={'stub': True, 'count': len(updates)})

    def push_fulfillment(self, fulfillment: ChannelFulfillment) -> PushResult:
        """POST /on_status to the BAP callback URL with tracking details."""
        bap_callback = self._creds().get('bap_callback_url', self._subscriber_url())
        body = {
            'context': self._build_context('on_status'),
            'message': {
                'order': {
                    'id': fulfillment.channel_order_id,
                    'fulfillment': {
                        'tracking': True,
                        'state': {'descriptor': {'code': 'Order-Picked-Up'}},
                        'provider_location': {},
                    },
                    'tracking': {
                        'id': fulfillment.awb,
                        'url': fulfillment.tracking_url,
                        'status': 'active',
                    },
                }
            },
        }
        try:
            resp = requests.post(
                f'{bap_callback}/on_status',
                headers={'Content-Type': 'application/json'},
                json=body,
                timeout=15,
            )
            return PushResult(
                success=resp.ok,
                response_status=resp.status_code,
                response_body=resp.json() if resp.content else {},
            )
        except requests.RequestException as exc:
            logger.error('ONDC push_fulfillment failed: %s', exc)
            return PushResult(success=False, error=str(exc))

    def push_refund(self, refund: ChannelRefund) -> PushResult:
        logger.warning('ONDC does not support direct refund push')
        return PushResult(success=False, error='not_supported')

    def push_price(self, updates: List[ChannelPriceUpdate]) -> PushResult:
        logger.warning('ONDC price push not supported; update catalog instead')
        return PushResult(success=False, error='not_supported')

    def cancel_order(self, channel_order_id: str, reason: str) -> PushResult:
        """POST /on_cancel to BAP callback URL."""
        bap_callback = self._creds().get('bap_callback_url', self._subscriber_url())
        body = {
            'context': self._build_context('on_cancel'),
            'message': {
                'order': {
                    'id': channel_order_id,
                    'cancellation': {'reason': {'id': '002', 'descriptor': {'name': reason}}},
                }
            },
        }
        try:
            resp = requests.post(
                f'{bap_callback}/on_cancel',
                headers={'Content-Type': 'application/json'},
                json=body,
                timeout=15,
            )
            return PushResult(
                success=resp.ok,
                response_status=resp.status_code,
                response_body=resp.json() if resp.content else {},
            )
        except requests.RequestException as exc:
            logger.error('ONDC cancel_order failed: %s', exc)
            return PushResult(success=False, error=str(exc))

    def health_check(self) -> HealthStatus:
        start = time.monotonic()
        try:
            resp = requests.get(f'{self._gateway_url()}/health', timeout=10)
            latency = int((time.monotonic() - start) * 1000)
            return HealthStatus(healthy=resp.ok, latency_ms=latency, checked_at=datetime.utcnow())
        except requests.RequestException as exc:
            return HealthStatus(healthy=False, error=str(exc), checked_at=datetime.utcnow())

    def register_webhooks(self, callback_url: str) -> List[WebhookRegistration]:
        # ONDC webhooks are registered via network registry subscription — not a simple API call
        return [
            WebhookRegistration(event_type='on_confirm', url=callback_url),
            WebhookRegistration(event_type='on_cancel', url=callback_url),
            WebhookRegistration(event_type='on_return', url=callback_url),
        ]

    # === Normalisation helpers ===

    def _normalise_order(self, raw: dict) -> ChannelOrder:
        fulfillments = raw.get('fulfillments', [{}])
        fulfillment = fulfillments[0] if fulfillments else {}
        end = fulfillment.get('end', {})
        sa_raw = end.get('location', {}).get('address', {})
        contact = end.get('contact', {})

        items = [
            ChannelLineItem(
                channel_sku=li.get('id', ''),
                name=li.get('descriptor', {}).get('name', ''),
                quantity=li.get('quantity', {}).get('count', 1),
                unit_price_paise=int(li.get('price', {}).get('value', 0) * 100),
            )
            for li in raw.get('items', [])
        ]
        placed_str = raw.get('created_at', '')
        try:
            placed_at = datetime.fromisoformat(placed_str.rstrip('Z'))
        except (ValueError, TypeError):
            placed_at = datetime.utcnow()

        payment = raw.get('payment', {})
        addr = ChannelAddress(
            name=contact.get('name', ''),
            line1=sa_raw.get('street', ''),
            city=sa_raw.get('city', ''),
            state=sa_raw.get('state', ''),
            pincode=str(sa_raw.get('area_code', '')),
            phone=contact.get('phone', ''),
            email=contact.get('email', ''),
        )
        return ChannelOrder(
            channel_order_id=str(raw.get('id', '')),
            order_number=str(raw.get('id', '')),
            placed_at=placed_at,
            customer=ChannelCustomer(
                channel_customer_id=contact.get('phone', ''),
                name=contact.get('name', ''),
                phone=contact.get('phone', ''),
                email=contact.get('email', ''),
            ),
            line_items=items,
            shipping_address=addr,
            billing_address=addr,
            payment_method=payment.get('type', 'PRE-FULFILLMENT'),
            payment_status=payment.get('status', ''),
            subtotal_paise=int(float(payment.get('params', {}).get('amount', 0)) * 100),
            shipping_paise=0,
            tax_paise=0,
            discount_paise=0,
            grand_total_paise=int(float(payment.get('params', {}).get('amount', 0)) * 100),
            channel_fulfillment='SELLER_FULFILLED',
            raw_payload=raw,
        )

    def _normalise_return(self, raw: dict) -> ChannelReturn:
        items = [
            ChannelLineItem(
                channel_sku=li.get('id', ''),
                name=li.get('descriptor', {}).get('name', ''),
                quantity=li.get('quantity', {}).get('count', 1),
                unit_price_paise=int(li.get('price', {}).get('value', 0) * 100),
            )
            for li in raw.get('items', [])
        ]
        initiated_str = raw.get('updated_at', raw.get('created_at', ''))
        try:
            initiated_at = datetime.fromisoformat(initiated_str.rstrip('Z'))
        except (ValueError, TypeError):
            initiated_at = datetime.utcnow()
        cancellation = raw.get('cancellation', {})
        return ChannelReturn(
            channel_return_id=str(raw.get('id', '')),
            channel_order_id=str(raw.get('id', '')),
            reason=cancellation.get('reason', {}).get('descriptor', {}).get('name', ''),
            line_items=items,
            initiated_at=initiated_at,
            status=raw.get('state', ''),
            raw_payload=raw,
        )
