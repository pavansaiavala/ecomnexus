"""Thin serializers used by dsar.py to shape exported data."""
from __future__ import annotations


def _serialize_customer(c) -> dict:
    return {
        'id': str(c.id),
        'name': c.name or '',
        'email': c.email or '',
        'phone': c.phone or '',
        'rfm_score': getattr(c, 'rfm_score', 0),
        'rfm_segment': getattr(c, 'rfm_segment', ''),
        'lifetime_value': getattr(c, 'lifetime_value', 0),
        'first_order_at': c.first_order_at.isoformat() if getattr(c, 'first_order_at', None) else None,
        'last_order_at': c.last_order_at.isoformat() if getattr(c, 'last_order_at', None) else None,
        'source_channel': getattr(c, 'source_channel', ''),
        'created_at': c.created_at.isoformat() if c.created_at else None,
    }


def _serialize_address(a) -> dict:
    return {
        'id': str(a.id),
        'line1': a.line1 or '',
        'line2': getattr(a, 'line2', ''),
        'city': a.city or '',
        'state': a.state or '',
        'pincode': a.pincode or '',
        'country': getattr(a, 'country', ''),
        'is_default': bool(getattr(a, 'is_default', False)),
        'label': getattr(a, 'label', ''),
    }


def _serialize_order(o) -> dict:
    return {
        'id': str(o.id),
        'order_number': o.order_number,
        'channel': o.channel,
        'status': o.status,
        'payment_method': o.payment_method,
        'payment_status': o.payment_status,
        'subtotal_paise': o.subtotal_paise,
        'shipping_paise': o.shipping_paise,
        'tax_paise': o.tax_paise,
        'grand_total_paise': o.grand_total_paise,
        'total_paid_paise': getattr(o, 'total_paid_paise', 0),
        'total_refunded_paise': getattr(o, 'total_refunded_paise', 0),
        'created_at': o.created_at.isoformat() if o.created_at else None,
        'delivered_at': o.delivered_at.isoformat() if o.delivered_at else None,
    }


def _serialize_line_item(li) -> dict:
    return {
        'id': str(li.id),
        'order_id': str(li.order_id),
        'sku': li.sku,
        'product_name': li.product_name,
        'quantity': li.quantity,
        'unit_price_paise': li.unit_price_paise,
        'line_total_paise': li.line_total_paise,
    }
