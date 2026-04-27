# Nexus Channels — Multichannel Integration Hub

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    INTEGRATION HUB                          │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐      │
│  │   Platform   │  │  Marketplace │  │   Social     │      │
│  │   Adapters   │  │  Adapters    │  │  Adapters    │      │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘      │
│         │                 │                 │               │
│  ┌──────▼─────────────────▼─────────────────▼──────┐       │
│  │         UNIFIED SYNC ENGINE (Core)              │       │
│  │  • Product Sync  • Order Sync  • Inventory      │       │
│  │  • Pricing Rules • Returns     • Webhooks       │       │
│  └──────┬────────────────────────────────────┬─────┘       │
│         │                                    │              │
│  ┌──────▼──────────┐              ┌──────────▼──────┐      │
│  │  DATABASE LAYER │              │  QUEUE SYSTEM   │      │
│  │  (Products,     │              │  (Redis/Celery) │      │
│  │   Orders, Logs) │              │                 │      │
│  └─────────────────┘              └─────────────────┘      │
└─────────────────────────────────────────────────────────────┘
```

## Supported Channels

| Channel | Status | Auth | Webhooks | Inventory | Orders | Fulfillment |
|---------|--------|------|----------|-----------|--------|-------------|
| Shopify | ✅ Implemented | OAuth Token | ✅ HMAC-SHA256 | ✅ | ✅ | ✅ |
| Amazon SP-API | ✅ Implemented | LWA + AWS SigV4 | ❌ (SQS) | ✅ | ✅ | ✅ |
| WhatsApp Business | ✅ Implemented | Access Token | ✅ Meta verify | ❌ | ❌ | ❌ (notifications only) |
| Webflow | 📝 Stub | Bearer Token | 📝 | 📝 | 📝 | 📝 |
| Wix | 📝 Stub | OAuth 2.0 | 📝 | 📝 | 📝 | 📝 |
| WooCommerce/Hostinger | 📝 Stub | Basic Auth | 📝 | 📝 | 📝 | 📝 |
| Dukaan | 📝 Stub | API Key | 📝 | 📝 | 📝 | 📝 |
| Flipkart | 📝 Stub | OAuth 2.0 | 📝 | 📝 | 📝 | 📝 |
| Meesho | 📝 Stub | API Key | 📝 | 📝 | 📝 | 📝 |
| JioMart | 📝 Stub | API Key + HMAC | 📝 | 📝 | 📝 | 📝 |
| Myntra | 📝 Stub | OAuth 2.0 | 📝 | 📝 | 📝 | 📝 |
| eBay | 📝 Stub | OAuth 2.0 | 📝 | 📝 | 📝 | 📝 |
| Facebook/Meta | 📝 Stub | Page Token | 📝 | 📝 | 📝 | 📝 |
| Instagram | 📝 Stub | Page Token | 📝 | 📝 | 📝 | 📝 |

## Quick Start

### 1. Create a Channel Connection

```bash
curl -X POST http://localhost:8000/api/channels/connections/ \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "channel_code": "SHOPIFY",
    "connection_name": "My Shopify Store",
    "credentials_plain": {
      "shop_domain": "my-store.myshopify.com",
      "access_token": "shpat_xxx",
      "api_version": "2026-01"
    },
    "webhook_secret": "whsec_xxx",
    "webhook_endpoint_url": "https://myapp.com/api/channels/webhooks/SHOPIFY/"
  }'
```

### 2. Register Webhooks

```bash
curl -X POST http://localhost:8000/api/channels/connections/<id>/register_webhooks/ \
  -H "Authorization: Bearer <token>" \
  -d '{"callback_url": "https://myapp.com/api/channels/webhooks/SHOPIFY/<connection_id>/"}'
```

### 3. Map SKUs

```bash
curl -X POST http://localhost:8000/api/channels/sku-mappings/bulk_import/ \
  -H "Authorization: Bearer <token>" \
  -d '{
    "mappings": [
      {
        "connection_id": "<conn_id>",
        "channel_sku": "TSHIRT-BLU-M",
        "nexus_variant_id": "<uuid>",
        "channel_listing_id": "shopify_123"
      }
    ]
  }'
```

### 4. Trigger Sync

```bash
# Sync inventory for all mapped SKUs
curl -X POST http://localhost:8000/api/channels/connections/<id>/sync_inventory/ \
  -H "Authorization: Bearer <token>"

# Or trigger a bulk sync job
curl -X POST http://localhost:8000/api/channels/sync-jobs/trigger/ \
  -H "Authorization: Bearer <token>" \
  -d '{
    "sync_type": "INVENTORY",
    "channel_code": "SHOPIFY",
    "entity_ids": ["SKU-001", "SKU-002"]
  }'
```

## Webhook Endpoints

Channels send webhooks to:

```
POST /api/channels/webhooks/<channel_code>/<connection_id>/
```

- **Shopify**: HMAC-SHA256 verified via `X-Shopify-Hmac-Sha256`
- **WhatsApp**: Meta hub verification via `hub.challenge` + `hub.verify_token`
- **Amazon**: Uses SQS polling (no HTTP webhook)

## Celery Tasks

| Task | Purpose | Schedule |
|------|---------|----------|
| `sync_product_to_channel` | Push product to single channel | On-demand |
| `sync_inventory_to_channel` | Push inventory update | On-demand / signal |
| `process_channel_webhook` | Process inbound webhook | Queue |
| `push_fulfillment_to_channel` | Push tracking update | On order ship |
| `backfill_orders` | Historical order import | On-demand |
| `health_check_all_channels` | Health check all connections | Every 5 min |
| `cleanup_old_webhook_logs` | Housekeeping | Daily |

## Adding a New Channel Adapter

1. Create `apps/nexus_channels/adapters/<channel>.py`
2. Subclass `AbstractChannelAdapter`
3. Implement all abstract methods
4. Update `apps/nexus_channels/adapters/registry.py`
5. Add tests in `apps/nexus_channels/tests/test_adapters.py`
6. Run `python manage.py test apps.nexus_channels.tests`

## Environment Variables

```bash
# Shopify
SHOPIFY_API_VERSION=2026-01

# Amazon SP-API
AMAZON_SPAPI_CLIENT_ID=
AMAZON_SPAPI_CLIENT_SECRET=
AMAZON_SPAPI_AWS_ACCESS_KEY=
AMAZON_SPAPI_AWS_SECRET_KEY=
AMAZON_SPAPI_REFRESH_TOKEN=

# WhatsApp
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_BUSINESS_ACCOUNT_ID=
```

## Data Models

### SyncJob
Tracks batch sync operations with progress reporting.

### ChannelCategoryMapping
Maps internal categories to channel-specific taxonomy IDs.

### ChannelPricingRule
Per-channel commission, markup, and min/max price rules.

### ChannelWebhookLog
Immutable audit log of every inbound webhook.

### ChannelPushLog
Immutable audit log of every outbound API call.
