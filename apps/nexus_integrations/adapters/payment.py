import hashlib
import hmac
import logging
from abc import ABC, abstractmethod

import requests

logger = logging.getLogger('nexus.integrations.payment')


class PaymentGateway(ABC):
    """Abstract base class for payment gateway adapters."""

    def __init__(self, config: dict):
        self.config = config

    @abstractmethod
    def create_order(self, amount_paise: int, currency: str, metadata: dict) -> dict:
        """Create a payment order. Returns gateway order dict."""
        ...

    @abstractmethod
    def verify_payment(self, payment_id: str, order_id: str, signature: str) -> bool:
        """Verify payment signature. Returns True if valid."""
        ...

    @abstractmethod
    def refund(self, payment_id: str, amount_paise: int) -> dict:
        """Initiate a refund. Returns refund response dict."""
        ...


class RazorpayGateway(PaymentGateway):
    """Razorpay payment gateway adapter."""

    ORDERS_URL = 'https://api.razorpay.com/v1/orders'
    REFUNDS_URL = 'https://api.razorpay.com/v1/payments/{payment_id}/refund'

    def _auth(self):
        return (self.config['key_id'], self.config['key_secret'])

    def create_order(self, amount_paise: int, currency: str, metadata: dict) -> dict:
        """Create a Razorpay order using the Orders API."""
        payload = {
            'amount': amount_paise,
            'currency': currency,
            'notes': metadata,
        }
        try:
            resp = requests.post(
                self.ORDERS_URL,
                json=payload,
                auth=self._auth(),
                timeout=self.config.get('timeout_seconds', 30),
            )
            resp.raise_for_status()
            return resp.json()
        except requests.RequestException as exc:
            logger.error('Razorpay create_order failed', exc_info=exc)
            return {'status': 'error', 'error': str(exc)}

    def verify_payment(self, payment_id: str, order_id: str, signature: str) -> bool:
        """
        Verify Razorpay payment signature using HMAC-SHA256.
        The signed message is: order_id|payment_id
        """
        key_secret = self.config['key_secret']
        message = f'{order_id}|{payment_id}'
        expected = hmac.new(
            key_secret.encode('utf-8'),
            message.encode('utf-8'),
            hashlib.sha256,
        ).hexdigest()
        return hmac.compare_digest(expected, signature)

    def refund(self, payment_id: str, amount_paise: int) -> dict:
        """Initiate a Razorpay refund for a given payment."""
        url = self.REFUNDS_URL.format(payment_id=payment_id)
        payload = {'amount': amount_paise}
        try:
            resp = requests.post(
                url,
                json=payload,
                auth=self._auth(),
                timeout=self.config.get('timeout_seconds', 30),
            )
            resp.raise_for_status()
            return resp.json()
        except requests.RequestException as exc:
            logger.error('Razorpay refund failed', exc_info=exc)
            return {'status': 'error', 'error': str(exc)}


class PayUGateway(PaymentGateway):
    """PayU payment gateway adapter."""

    def _compute_hash(
        self,
        txnid: str,
        amount: str,
        productinfo: str,
        firstname: str,
        email: str,
    ) -> str:
        """
        Compute PayU hash:
        SHA512(key|txnid|amount|productinfo|firstname|email|||||||||||salt)
        """
        merchant_key = self.config['merchant_key']
        merchant_salt = self.config['merchant_salt']
        hash_string = (
            f'{merchant_key}|{txnid}|{amount}|{productinfo}|'
            f'{firstname}|{email}|||||||||||{merchant_salt}'
        )
        return hashlib.sha512(hash_string.encode('utf-8')).hexdigest()

    def create_order(self, amount_paise: int, currency: str, metadata: dict) -> dict:
        """Return a PayU order stub with the hash parameters for client-side redirect."""
        return {'status': 'pending', 'adapter': 'payu'}

    def verify_payment(self, payment_id: str, order_id: str, signature: str) -> bool:
        """Stub: verify PayU payment. Returns False until fully implemented."""
        return False

    def refund(self, payment_id: str, amount_paise: int) -> dict:
        """Stub: initiate a PayU refund."""
        return {'status': 'pending', 'adapter': 'payu'}


def get_gateway(integration_type: str, config: dict) -> PaymentGateway:
    """
    Factory function to return the correct PaymentGateway instance.

    Args:
        integration_type: One of 'RAZORPAY', 'PAYU'
        config: Gateway-specific configuration dict

    Returns:
        A PaymentGateway instance

    Raises:
        ValueError: If integration_type is not supported
    """
    gateways = {
        'RAZORPAY': RazorpayGateway,
        'PAYU': PayUGateway,
    }
    klass = gateways.get(integration_type.upper())
    if klass is None:
        raise ValueError(
            f"Unsupported payment gateway: {integration_type}. "
            f"Supported: {list(gateways.keys())}"
        )
    return klass(config)
