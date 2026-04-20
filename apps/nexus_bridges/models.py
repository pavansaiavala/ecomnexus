"""
Data model for the shared bridges API surface.

Four entities:
  - BridgeInstallation — one row per (tenant, platform, site). Stores
    encrypted credentials for bi-directional HMAC signing.
  - BridgeEvent        — append-only inbound event log. Enforces
    idempotency via unique (bridge, external_event_id).
  - TrackingEvent      — behavioral / analytics events from bridges.
  - AbandonedCart      — rolling snapshot of stalled carts for recovery.

Secrets (access_token, bridge_secret, webhook_secret) are stored as
encrypted JSONField dicts using the same Fernet wrapper as
nexus_channels (apps.nexus_channels.services.credentials).
"""
from __future__ import annotations

from django.db import models

from apps.nexus_core.models import NexusBaseModel


# ────────────────────────────────────────────────────────────────
#  Choices
# ────────────────────────────────────────────────────────────────

BRIDGE_PLATFORMS = [
    ('WOOCOMMERCE', 'WooCommerce'),
    ('SHOPIFY', 'Shopify'),
    ('WEBFLOW', 'Webflow'),
]

INSTALLATION_STATUS = [
    ('ACTIVE', 'Active'),
    ('PAUSED', 'Paused'),
    ('ERROR', 'Error'),
    ('UNINSTALLED', 'Uninstalled'),
]

BRIDGE_EVENT_TYPES = [
    ('ORDER_CREATED', 'Order created'),
    ('ORDER_UPDATED', 'Order updated'),
    ('ORDER_CANCELLED', 'Order cancelled'),
    ('PRODUCT_UPSERT', 'Product upsert'),
    ('INVENTORY_UPDATE', 'Inventory update'),
    ('CART_UPDATE', 'Cart update'),
    ('FRAUD_SIGNAL', 'Fraud signal'),
    ('REFUND', 'Refund issued'),
    ('GENERIC', 'Generic bridge event'),
]

PROCESSING_RESULT = [
    ('PENDING', 'Pending'),
    ('SUCCESS', 'Success'),
    ('FAILED', 'Failed'),
    ('SKIPPED_DUPLICATE', 'Skipped duplicate'),
]


# ────────────────────────────────────────────────────────────────
#  BridgeInstallation
# ────────────────────────────────────────────────────────────────


class BridgeInstallation(NexusBaseModel):
    """One per (tenant, platform, site_url) — the bridge's identity."""

    platform = models.CharField(
        max_length=20, choices=BRIDGE_PLATFORMS, db_index=True,
    )
    site_url = models.URLField(max_length=500)

    # Credentials — each stored as an encrypted JSON blob (Fernet-wrapped).
    # Use apps.nexus_channels.services.credentials.encrypt_credentials /
    # decrypt_credentials for round-trips.
    access_token = models.JSONField(
        default=dict, blank=True,
        help_text='Encrypted access token used by Nexus to call the bridge',
    )
    bridge_secret = models.JSONField(
        default=dict, blank=True,
        help_text='Encrypted HMAC secret — bridge uses this to sign inbound calls to Nexus',
    )
    webhook_secret = models.JSONField(
        default=dict, blank=True,
        help_text='Encrypted HMAC secret — Nexus uses this to sign outbound webhooks to the bridge',
    )

    # Public (non-secret) identifiers
    public_tracking_key = models.CharField(
        max_length=64, blank=True, db_index=True,
        help_text='Publishable key embedded in <script> tags for behavioral tracking',
    )

    scopes = models.JSONField(
        default=list, blank=True,
        help_text='List of scopes the bridge has been granted',
    )
    capabilities = models.JSONField(
        default=dict, blank=True,
        help_text='Per-platform feature flags (e.g. {"carrier_service": true, '
                  '"refund_webhook": true, "inventory_push": true})',
    )

    status = models.CharField(
        max_length=20, choices=INSTALLATION_STATUS, default='ACTIVE', db_index=True,
    )
    last_heartbeat_at = models.DateTimeField(null=True, blank=True)
    installed_at = models.DateTimeField(auto_now_add=True)
    uninstalled_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_bridges'
        constraints = [
            models.UniqueConstraint(
                fields=['tenant', 'platform', 'site_url'],
                name='uq_bridge_tenant_platform_site',
            ),
        ]
        indexes = [
            models.Index(fields=['tenant', 'status']),
            models.Index(fields=['tenant', 'platform']),
            models.Index(fields=['public_tracking_key']),
        ]

    def __str__(self):
        return f'{self.platform}:{self.site_url} ({self.status})'


# ────────────────────────────────────────────────────────────────
#  BridgeEvent
# ────────────────────────────────────────────────────────────────


class BridgeEvent(NexusBaseModel):
    """
    Append-only log of every inbound event from a bridge. Used for
    audit + replay + idempotency.
    """

    bridge = models.ForeignKey(
        BridgeInstallation, on_delete=models.CASCADE, related_name='events',
    )
    event_type = models.CharField(max_length=40, db_index=True)
    external_event_id = models.CharField(
        max_length=128, blank=True,
        help_text='Bridge-supplied idempotency key — e.g. wc_order_id or shopify_event_id',
    )
    raw_payload = models.JSONField(default=dict)
    processing_result = models.CharField(
        max_length=20, choices=PROCESSING_RESULT, default='PENDING',
    )
    error_msg = models.TextField(blank=True)
    received_at = models.DateTimeField(auto_now_add=True)
    processed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_bridges'
        indexes = [
            models.Index(fields=['tenant', 'event_type', '-received_at']),
            models.Index(fields=['bridge', 'processing_result']),
        ]
        constraints = [
            # Null external_event_id is common for stateless events — only
            # uniqueness-constrain when it is populated.
            models.UniqueConstraint(
                fields=['bridge', 'external_event_id'],
                condition=models.Q(external_event_id__gt=''),
                name='uq_bridge_external_event_id',
            ),
        ]

    def __str__(self):
        return f'{self.bridge} {self.event_type} @ {self.received_at}'


# ────────────────────────────────────────────────────────────────
#  TrackingEvent
# ────────────────────────────────────────────────────────────────


class TrackingEvent(NexusBaseModel):
    """
    Fire-and-forget behavioral tracker events. We never fail the
    customer-facing request on a tracker write.
    """

    bridge = models.ForeignKey(
        BridgeInstallation, on_delete=models.CASCADE, related_name='tracking_events',
    )
    visitor_id = models.CharField(
        max_length=64, db_index=True,
        help_text='Cross-browser stable ID allocated by the tracker',
    )
    session_id = models.CharField(max_length=64, blank=True)
    event_name = models.CharField(max_length=64, db_index=True)
    url = models.URLField(max_length=1000, blank=True)
    referrer = models.URLField(max_length=1000, blank=True)
    product_id = models.CharField(max_length=128, blank=True)
    payload = models.JSONField(default=dict, blank=True)
    received_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        app_label = 'nexus_bridges'
        indexes = [
            models.Index(fields=['tenant', 'visitor_id', '-received_at']),
            models.Index(fields=['tenant', 'event_name', '-received_at']),
        ]

    def __str__(self):
        return f'{self.event_name} by {self.visitor_id}'


# ────────────────────────────────────────────────────────────────
#  AbandonedCart
# ────────────────────────────────────────────────────────────────


class AbandonedCart(NexusBaseModel):
    """
    Cart rows that have stalled. We track them for recovery campaigns
    and mark recovered_at / order_id once an Order finally materialises.
    """

    bridge = models.ForeignKey(
        BridgeInstallation, on_delete=models.CASCADE, related_name='abandoned_carts',
    )
    visitor_id = models.CharField(max_length=64, db_index=True)
    customer_email = models.EmailField(blank=True)
    items_json = models.JSONField(default=list)
    subtotal_paise = models.BigIntegerField(default=0)
    last_activity_at = models.DateTimeField(db_index=True)
    recovery_email_sent_at = models.DateTimeField(null=True, blank=True)
    recovered_at = models.DateTimeField(null=True, blank=True)
    order = models.ForeignKey(
        'nexus_orders.Order',
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name='recovered_from_cart',
    )

    class Meta:
        app_label = 'nexus_bridges'
        indexes = [
            # Primary recovery-queue lookup — "what is still stalled?"
            models.Index(
                fields=['tenant', '-last_activity_at'],
                name='idx_cart_active_recovery',
                condition=models.Q(recovered_at__isnull=True),
            ),
            models.Index(fields=['tenant', 'visitor_id']),
            models.Index(fields=['tenant', 'customer_email']),
        ]

    def __str__(self):
        state = 'recovered' if self.recovered_at else 'stalled'
        return f'Cart {self.visitor_id} ({state})'
