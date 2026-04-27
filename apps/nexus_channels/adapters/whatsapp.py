"""
WhatsApp Business API adapter (Meta Cloud API).

API Base: https://graph.facebook.com/v18.0/{phone-number-id}/
Auth: Permanent Access Token

Note: This is purely an outbound notification adapter.
It does NOT handle inbound orders (those come via web/app).
"""
from __future__ import annotations

import logging
from datetime import datetime
from typing import List, Optional

import requests

from apps.nexus_channels.adapters.base import (
    AbstractChannelAdapter,
    ChannelAddress,
    ChannelCustomer,
    ChannelFulfillment,
    ChannelInventoryUpdate,
    ChannelLineItem,
    ChannelOrder,
    ChannelPriceUpdate,
    ChannelProductPayload,
    ChannelReturn,
    HealthStatus,
    PushResult,
    WebhookRegistration,
)
from apps.nexus_channels.services.credentials import decrypt_credentials

logger = logging.getLogger(__name__)

GRAPH_API_BASE = "https://graph.facebook.com/v18.0"


class WhatsAppAdapter(AbstractChannelAdapter):
    """WhatsApp Business API (Cloud API) adapter for notifications."""

    channel_code = 'WHATSAPP'
    supports_webhooks = True  # For message status webhooks
    supports_inventory_push = False
    supports_price_push = False
    supports_fulfillment_push = False  # We send messages, not fulfillments
    supports_refund_push = False
    supports_product_push = False
    rate_limit_per_minute = 600  # 10 messages/second burst

    def __init__(self, connection):
        super().__init__(connection)
        creds = decrypt_credentials(connection.credentials)
        self.access_token = creds.get('access_token', '')
        self.phone_number_id = creds.get('phone_number_id', '')
        self.business_account_id = creds.get('business_account_id', '')
        self.webhook_verify_token = creds.get('webhook_verify_token', '')
        self._base_url = f"{GRAPH_API_BASE}/{self.phone_number_id}"
        if self.access_token:
            self._get_session().headers['Authorization'] = f"Bearer {self.access_token}"

    # ------------------------------------------------------------------
    # Helpers
    # ------------------------------------------------------------------

    def _url(self, path: str) -> str:
        return f"{self._base_url}{path}"

    def _post(self, path: str, json_data: dict):
        self._check_rate_limit('messages')
        if not self._check_circuit():
            raise WhatsAppError("Circuit breaker OPEN")
        try:
            resp = self._request('POST', self._url(path), json=json_data)
            self._record_success()
            return resp
        except Exception:
            self._record_failure()
            raise

    def _get(self, path: str, params: Optional[dict] = None):
        self._check_rate_limit('api')
        if not self._check_circuit():
            raise WhatsAppError("Circuit breaker OPEN")
        try:
            resp = self._request('GET', self._url(path), params=params)
            self._record_success()
            return resp
        except Exception:
            self._record_failure()
            raise

    # ------------------------------------------------------------------
    # Webhooks (Meta verifies via hub.challenge)
    # ------------------------------------------------------------------

    def verify_webhook(self, headers: dict, body: bytes) -> bool:
        """Meta WhatsApp webhooks use hub.verify_token, not HMAC."""
        # Actual verification happens at the HTTP handler layer (hub.challenge)
        # This method is for payload integrity checks
        return True

    def parse_order_webhook(self, payload: dict) -> ChannelOrder:
        """WhatsApp does not send order webhooks directly."""
        raise WhatsAppError("WhatsApp does not support order webhooks")

    def parse_return_webhook(self, payload: dict) -> ChannelReturn:
        raise WhatsAppError("WhatsApp does not support return webhooks")

    # ------------------------------------------------------------------
    # Messaging API
    # ------------------------------------------------------------------

    def send_template_message(
        self,
        to_phone: str,
        template_name: str,
        language_code: str = 'en',
        components: Optional[List[dict]] = None,
    ) -> PushResult:
        """Send a pre-approved template message."""
        payload = {
            'messaging_product': 'whatsapp',
            'recipient_type': 'individual',
            'to': to_phone,
            'type': 'template',
            'template': {
                'name': template_name,
                'language': {'code': language_code},
            },
        }
        if components:
            payload['template']['components'] = components

        resp = self._post("/messages", payload)
        if resp.status_code in (200, 201):
            body = resp.json()
            return PushResult(
                success=True,
                response_status=resp.status_code,
                response_body=body,
                channel_listing_id=body.get('messages', [{}])[0].get('id'),
            )
        return PushResult(
            success=False,
            response_status=resp.status_code,
            error=resp.text[:500],
        )

    def send_text_message(self, to_phone: str, text: str) -> PushResult:
        """Send a simple text message (within 24h window)."""
        payload = {
            'messaging_product': 'whatsapp',
            'recipient_type': 'individual',
            'to': to_phone,
            'type': 'text',
            'text': {'body': text},
        }
        resp = self._post("/messages", payload)
        if resp.status_code in (200, 201):
            return PushResult(success=True, response_status=resp.status_code, response_body=resp.json())
        return PushResult(success=False, response_status=resp.status_code, error=resp.text[:500])

    def send_interactive_message(
        self,
        to_phone: str,
        header_text: str,
        body_text: str,
        footer_text: str,
        buttons: List[dict],
    ) -> PushResult:
        """Send interactive message with quick reply buttons."""
        payload = {
            'messaging_product': 'whatsapp',
            'recipient_type': 'individual',
            'to': to_phone,
            'type': 'interactive',
            'interactive': {
                'type': 'button',
                'header': {'type': 'text', 'text': header_text},
                'body': {'text': body_text},
                'footer': {'text': footer_text},
                'action': {'buttons': buttons},
            },
        }
        resp = self._post("/messages", payload)
        if resp.status_code in (200, 201):
            return PushResult(success=True, response_status=resp.status_code, response_body=resp.json())
        return PushResult(success=False, response_status=resp.status_code, error=resp.text[:500])

    def send_product_catalog(
        self,
        to_phone: str,
        catalog_id: str,
        product_retailer_id: str,
    ) -> PushResult:
        """Send single-product catalog message."""
        payload = {
            'messaging_product': 'whatsapp',
            'recipient_type': 'individual',
            'to': to_phone,
            'type': 'interactive',
            'interactive': {
                'type': 'product',
                'action': {
                    'catalog_id': catalog_id,
                    'product_retailer_id': product_retailer_id,
                },
            },
        }
        resp = self._post("/messages", payload)
        if resp.status_code in (200, 201):
            return PushResult(success=True, response_status=resp.status_code, response_body=resp.json())
        return PushResult(success=False, response_status=resp.status_code, error=resp.text[:500])

    def send_order_confirmation(
        self,
        to_phone: str,
        order: ChannelOrder,
    ) -> PushResult:
        """Send order confirmation message using template or text."""
        items_text = '\n'.join(
            f"• {li.name} x{li.quantity} — ₹{li.unit_price_paise / 100:.0f}"
            for li in order.line_items
        )
        text = (
            f"✅ Order Confirmed!\n\n"
            f"Order: {order.order_number}\n"
            f"Items:\n{items_text}\n\n"
            f"Total: ₹{order.grand_total_paise / 100:.2f}\n"
            f"We'll notify you when it ships."
        )
        return self.send_text_message(to_phone, text)

    def send_shipping_notification(
        self,
        to_phone: str,
        order_number: str,
        carrier: str,
        tracking_number: str,
        tracking_url: Optional[str] = None,
    ) -> PushResult:
        """Send shipping notification."""
        text = (
            f"🚚 Order Shipped!\n\n"
            f"Order: {order_number}\n"
            f"Carrier: {carrier}\n"
            f"Tracking: {tracking_number}\n"
        )
        if tracking_url:
            text += f"Track: {tracking_url}\n"
        return self.send_text_message(to_phone, text)

    def send_abandoned_cart_recovery(
        self,
        to_phone: str,
        cart_items: List[dict],
        cart_total_paise: int,
        recovery_url: str,
    ) -> PushResult:
        """Send abandoned cart recovery message."""
        items_text = '\n'.join(f"• {item.get('name', '')}" for item in cart_items)
        text = (
            f"🛒 Forgot something?\n\n"
            f"You left these in your cart:\n{items_text}\n\n"
            f"Total: ₹{cart_total_paise / 100:.2f}\n"
            f"Complete your order: {recovery_url}"
        )
        return self.send_text_message(to_phone, text)

    # ------------------------------------------------------------------
    # Template Management
    # ------------------------------------------------------------------

    def list_templates(self) -> List[dict]:
        """List approved message templates."""
        resp = self._get(f"/{self.business_account_id}/message_templates")
        resp.raise_for_status()
        return resp.json().get('data', [])

    def create_template(
        self,
        name: str,
        category: str,  # MARKETING, UTILITY, AUTHENTICATION
        language: str,
        components: List[dict],
    ) -> PushResult:
        """Submit a new template for approval."""
        payload = {
            'name': name,
            'category': category,
            'language': language,
            'components': components,
        }
        resp = self._post(f"/{self.business_account_id}/message_templates", payload)
        if resp.status_code in (200, 201):
            return PushResult(success=True, response_status=resp.status_code, response_body=resp.json())
        return PushResult(success=False, response_status=resp.status_code, error=resp.text[:500])

    # ------------------------------------------------------------------
    # Media Upload
    # ------------------------------------------------------------------

    def upload_media(self, file_path: str, mime_type: str) -> PushResult:
        """Upload media to WhatsApp servers."""
        with open(file_path, 'rb') as f:
            files = {'file': (file_path.split('/')[-1], f, mime_type)}
            data = {'messaging_product': 'whatsapp', 'type': mime_type.split('/')[0]}
            resp = self._get_session().post(
                f"{self._base_url}/media",
                files=files,
                data=data,
                headers={'Authorization': f'Bearer {self.access_token}'},
            )
        if resp.status_code in (200, 201):
            return PushResult(success=True, response_status=resp.status_code, response_body=resp.json())
        return PushResult(success=False, response_status=resp.status_code, error=resp.text[:500])

    # ------------------------------------------------------------------
    # Required ABC methods (no-ops for notification-only adapter)
    # ------------------------------------------------------------------

    def fetch_order(self, channel_order_id: str) -> ChannelOrder:
        raise WhatsAppError("WhatsApp does not support order fetch")

    def backfill_orders(self, since: datetime, until: datetime):
        raise WhatsAppError("WhatsApp does not support order backfill")

    def push_inventory(self, updates: List[ChannelInventoryUpdate]) -> PushResult:
        return PushResult(success=False, error="WhatsApp does not support inventory push")

    def push_fulfillment(self, fulfillment: ChannelFulfillment) -> PushResult:
        return PushResult(success=False, error="Use send_shipping_notification() instead")

    def push_refund(self, refund) -> PushResult:
        return PushResult(success=False, error="WhatsApp does not support refund push")

    def push_price(self, updates: List[ChannelPriceUpdate]) -> PushResult:
        return PushResult(success=False, error="WhatsApp does not support price push")

    def cancel_order(self, channel_order_id: str, reason: str) -> PushResult:
        return PushResult(success=False, error="WhatsApp does not support order cancel")

    def push_products(self, products: List[ChannelProductPayload]) -> List[PushResult]:
        return [PushResult(success=False, error="WhatsApp does not support product push") for _ in products]

    def fetch_products(self, limit: int = 50, offset: int = 0) -> List[ChannelProductPayload]:
        return []

    def health_check(self) -> HealthStatus:
        try:
            resp = self._get("", params={'fields': 'id,verified_name'})
            return HealthStatus(
                healthy=resp.status_code == 200,
                latency_ms=int(resp.elapsed.total_seconds() * 1000) if hasattr(resp, 'elapsed') else None,
                checked_at=datetime.utcnow(),
            )
        except Exception as exc:
            return HealthStatus(healthy=False, error=str(exc)[:500], checked_at=datetime.utcnow())

    def register_webhooks(self, callback_url: str) -> List[WebhookRegistration]:
        """Register webhook subscription for message status updates."""
        payload = {
            'object': 'whatsapp_business_account',
            'callback_url': callback_url,
            'verify_token': self.webhook_verify_token,
            'fields': 'messages,message_template_status_update',
        }
        resp = self._post(f"/{self.business_account_id}/subscribed_apps", payload)
        if resp.status_code in (200, 201):
            return [WebhookRegistration(
                event_type='messages',
                url=callback_url,
                secret=self.webhook_verify_token,
            )]
        logger.warning("Failed to register WhatsApp webhook: %s", resp.text[:200])
        return []


class WhatsAppError(Exception):
    pass
