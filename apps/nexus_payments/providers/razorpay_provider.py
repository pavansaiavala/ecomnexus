"""
Razorpay payment provider for Nexus OMS.
Closes FIN-080–085.
"""
import hashlib
import hmac
import logging
from dataclasses import dataclass, field
from typing import Optional

logger = logging.getLogger(__name__)


@dataclass
class RefundResult:
    """Result object returned by RazorpayProvider.refund()."""
    success: bool
    refund_id: str = ''
    amount_paise: int = 0
    status: str = ''
    error: str = ''
    raw: dict = field(default_factory=dict)


@dataclass
class OrderResult:
    """Result object returned by RazorpayProvider.create_order()."""
    success: bool
    order_id: str = ''
    amount_paise: int = 0
    currency: str = 'INR'
    receipt: str = ''
    error: str = ''
    raw: dict = field(default_factory=dict)


class RazorpayProvider:
    """
    Wrapper around the Razorpay Python SDK.

    Configuration is tenant-scoped via Tenant.payment_config or TenantSettings.
    Supports both:
      - tenant.payment_config['razorpay'] dict  (preferred, JSON field)
      - TenantSettings keys: razorpay_key_id, razorpay_key_secret, razorpay_webhook_secret
    """

    def __init__(self, tenant):
        import razorpay  # deferred import so tests can mock easily

        config = self._load_config(tenant)
        self.client = razorpay.Client(auth=(config['key_id'], config['key_secret']))
        self.webhook_secret: str = config['webhook_secret']
        self._tenant = tenant

    # ------------------------------------------------------------------ #
    # Config loading                                                       #
    # ------------------------------------------------------------------ #

    @staticmethod
    def _load_config(tenant) -> dict:
        """
        Tries tenant.payment_config first, falls back to TenantSettings.
        Raises ValueError if credentials are missing.
        """
        config = {}

        # 1. Try payment_config JSON field
        payment_config = getattr(tenant, 'payment_config', None)
        if isinstance(payment_config, dict):
            config = payment_config.get('razorpay', {})

        # 2. Fall back to TenantSettings
        if not config.get('key_id') or not config.get('key_secret'):
            try:
                from apps.nexus_core.models import TenantSettings
                key_id = TenantSettings.get(tenant, 'razorpay_key_id', '')
                key_secret = TenantSettings.get(tenant, 'razorpay_key_secret', '')
                webhook_secret = TenantSettings.get(tenant, 'razorpay_webhook_secret', '')
                config = {
                    'key_id': key_id,
                    'key_secret': key_secret,
                    'webhook_secret': webhook_secret,
                }
            except Exception as exc:
                logger.error('Failed to load Razorpay config from TenantSettings: %s', exc)

        if not config.get('key_id') or not config.get('key_secret'):
            raise ValueError(
                'Razorpay key_id and key_secret must be configured for the tenant.'
            )

        config.setdefault('webhook_secret', '')
        return config

    # ------------------------------------------------------------------ #
    # Public API                                                           #
    # ------------------------------------------------------------------ #

    def create_order(
        self,
        amount_paise: int,
        currency: str = 'INR',
        receipt: Optional[str] = None,
        notes: Optional[dict] = None,
    ) -> OrderResult:
        """
        Creates a Razorpay order.

        Returns OrderResult with the Razorpay order_id that the frontend passes
        to Razorpay Checkout.
        """
        payload = {
            'amount': int(amount_paise),
            'currency': currency,
        }
        if receipt:
            payload['receipt'] = receipt[:40]  # Razorpay limit
        if notes:
            payload['notes'] = notes

        try:
            response = self.client.order.create(data=payload)
            logger.info('Razorpay order created: %s', response.get('id'))
            return OrderResult(
                success=True,
                order_id=response.get('id', ''),
                amount_paise=response.get('amount', amount_paise),
                currency=response.get('currency', currency),
                receipt=response.get('receipt', receipt or ''),
                raw=response,
            )
        except Exception as exc:
            logger.error('Razorpay create_order failed: %s', exc)
            return OrderResult(success=False, error=str(exc))

    def capture_payment(self, payment_id: str, amount_paise: int) -> dict:
        """
        Captures an authorized Razorpay payment.

        Returns the raw Razorpay payment entity dict on success.
        Raises razorpay.errors.BadRequestError or ServerError on failure.
        """
        response = self.client.payment.capture(
            payment_id,
            int(amount_paise),
            {'currency': 'INR'},
        )
        logger.info('Razorpay payment captured: %s', payment_id)
        return response

    def refund(
        self,
        payment_id: str,
        amount_paise: Optional[int] = None,
        notes: Optional[dict] = None,
    ) -> RefundResult:
        """
        Issues a partial or full refund.

        If amount_paise is None → full refund (Razorpay will refund the entire
        captured amount).
        """
        payload: dict = {'speed': 'normal'}
        if amount_paise is not None:
            payload['amount'] = int(amount_paise)
        if notes:
            payload['notes'] = notes

        try:
            response = self.client.payment.refund(payment_id, payload)
            logger.info(
                'Razorpay refund initiated: %s → refund %s',
                payment_id,
                response.get('id'),
            )
            return RefundResult(
                success=True,
                refund_id=response.get('id', ''),
                amount_paise=response.get('amount', amount_paise or 0),
                status=response.get('status', ''),
                raw=response,
            )
        except Exception as exc:
            logger.error('Razorpay refund failed for %s: %s', payment_id, exc)
            return RefundResult(success=False, error=str(exc))

    def verify_webhook(self, payload_bytes: bytes, signature_header: str) -> bool:
        """
        Verifies the X-Razorpay-Signature HMAC-SHA256 header.

        Returns True if signature is valid, False otherwise.
        Never raises — always returns bool.
        """
        if not self.webhook_secret:
            logger.warning('Razorpay webhook_secret not set; skipping verification')
            return False

        try:
            expected = hmac.new(
                self.webhook_secret.encode('utf-8'),
                payload_bytes,
                hashlib.sha256,
            ).hexdigest()
            return hmac.compare_digest(expected, signature_header)
        except Exception as exc:
            logger.error('Razorpay webhook verification error: %s', exc)
            return False
