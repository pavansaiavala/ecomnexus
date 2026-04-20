# Nexus Bridge for WooCommerce

Connects your WooCommerce store to the Nexus operations platform. Once installed and connected, your orders, products, inventory, and customers flow to Nexus automatically; Nexus runs fraud checks, smart shipping rates, returns, tickets, and behavioral insights and hands outcomes back to WooCommerce.

- Plugin version: 2.0.0
- Requires: WordPress 6.2+, WooCommerce 7.0+, PHP 8.0+
- License: GPL-2.0-or-later

---

## Installation

### Option A — Merchant (one-click install)

1. Download the `nexus-bridge` plugin zip from your Nexus tenant dashboard.
2. In WordPress admin, go to **Plugins → Add New → Upload Plugin** and upload the zip.
3. Click **Activate**.
4. WordPress will redirect you to **Nexus Bridge → Settings**. Paste the credentials from your Nexus dashboard (see below) and **Save**.
5. Click **Run health probe now** to confirm the connection. You should see **OK (200)**.

### Option B — Developer (via Composer)

```bash
cd wp-content/plugins/
git clone https://github.com/ecomnexus/nexus-bridge.git
cd nexus-bridge
composer install --no-dev
```

Then activate through the WP admin.

---

## Configuration

All settings live at **WP Admin → Nexus Bridge → Settings**.

### Credentials

You will get five values from your Nexus dashboard (Settings → Bridges → WooCommerce):

| Field | What it is | Where it's used |
|---|---|---|
| **Tenant ID** | Your Nexus tenant identifier | Every API call |
| **Bridge Token** | Secret bearer token for outbound calls | HMAC signing + `Authorization` header |
| **Webhook Secret** | Shared secret for inbound webhooks | Verifies Nexus → WC calls |
| **Widget Token** | Public token for the support widget | Embedded in JS (safe to expose) |
| **Tracking Key** | Public token for the behavioral tracker | Embedded in JS (safe to expose) |

Credentials are stored in `wp_options` encrypted with AES-256-CBC, keyed by your site's `AUTH_KEY`.

### Feature toggles

| Setting | Default | Notes |
|---|---|---|
| Async sync | on | Uses Action Scheduler. Turn off only for debugging. |
| Sync products | on | Pushes WC products to Nexus on save. |
| Sync inventory | on | Two-way stock sync. |
| Fraud guard | on | Runs pre-order fraud check at checkout (1.5s timeout, fail-open). |
| Smart shipping | on | Registers `nexus_smart_shipping` shipping method. Enable it in your shipping zone. |
| Support widget | on | Embeds Nexus's chat widget on storefront. |
| Behavioral tracking | on | Sends pageview + event telemetry. |
| Return window (days) | 7 | Local gate for showing the "Request Return" button. Nexus does the authoritative check. |
| Return form | modal | `modal` = plugin-rendered; `iframe` = Nexus-hosted. |

---

## Architecture in 30 seconds

| Concern | Who owns it |
|---|---|
| Orders, products, inventory, customers | WooCommerce is source of truth; plugin pushes deltas to Nexus. |
| Fraud, shipping rates | Live API calls to Nexus during checkout. |
| Returns workflow | **Nexus.** Plugin captures intent + displays status. |
| Tickets | **Nexus.** Plugin embeds widget only. |
| Behavioral analytics | Plugin emits events; Nexus analyzes. |

See `NEXUS_WOOCOMMERCE_PLUGIN_SPEC_V2.md` for the full architecture.

---

## Webhooks

Nexus calls these routes on your site:

| Route | Purpose |
|---|---|
| `POST /wp-json/nexus-bridge/v1/events` | Generic event intake (dispatched by `WebhookRouter`) |
| `POST /wp-json/nexus-bridge/v1/returns/update` | Return status change |
| `POST /wp-json/nexus-bridge/v1/tickets/update` | Ticket event |
| `GET  /wp-json/nexus-bridge/v1/ping` | Health check (public) |

All POST routes require valid HMAC signature headers:

- `X-Nexus-Timestamp` — unix seconds
- `X-Nexus-Nonce` — random hex
- `X-Nexus-Signature` — hex `HMAC-SHA256` of the canonical string

Replay protection: timestamps outside ±5 min are rejected; nonces are cached for 5 min.

---

## API endpoints (outbound)

The plugin calls these Nexus endpoints:

| Endpoint | Module |
|---|---|
| `POST /api/v1/bridges/orders/ingest/` | OrderSync |
| `POST /api/v1/bridges/orders/update/` | OrderSync |
| `POST /api/v1/bridges/orders/note/` | OrderSync |
| `POST /api/v1/bridges/products/upsert/` | ProductSync |
| `POST /api/v1/bridges/products/delete/` | ProductSync |
| `POST /api/v1/bridges/inventory/update/` | InventorySync |
| `POST /api/v1/bridges/customers/upsert/` | CustomerSync |
| `POST /api/v1/bridges/fraud/check/` | FraudGuard |
| `POST /api/v1/bridges/shipping/calculate/` | ShippingCalc |
| `POST /api/v1/bridges/cart/snapshot/` | CartAbandonment |
| `POST /api/v1/bridges/cart/converted/` | CartAbandonment |
| `POST /api/v1/bridges/cart/abandoned/` | CartAbandonment |
| `POST /api/v1/bridges/tracking/collect/` | Tracker (browser) / TrackerEndpoint (relay) |
| `POST /api/v1/returns/intent` | ReturnIntent |
| `GET  /api/v1/bridges/health/` | HealthDashboard |

---

## Troubleshooting

### "Not connected" banner never goes away
Check that all five credentials are filled in, and that your site can reach `api.ecomnexus.com` over HTTPS. Run **Nexus Bridge → Health → Run health probe now** — you should see `OK (200)`. `FAIL` with status `0` usually means outbound TLS is blocked (host firewall) or the API endpoint is wrong.

### Orders aren't showing up in Nexus
1. Confirm **Async sync** is enabled.
2. Go to **WooCommerce → Status → Scheduled Actions** and look for pending jobs in the `nexus-bridge` group.
3. If many actions are `failed`, check **WooCommerce → Status → Logs** with source `nexus-bridge` for the error.
4. If you see `circuit breaker TRIPPED`, wait 5 minutes — it will close automatically, or deactivate/reactivate the plugin to reset.

### COD is missing at checkout for some customers
That's the fraud guard working. The decision is stamped on the order as `_nexus_fraud_decision`; check it in the order admin. To temporarily disable: **Settings → Fraud guard → off**.

### Return button not showing on order page
The button only appears for orders that are (a) `completed` status, (b) inside the configured return window. If Nexus has marked the order `delivered` via webhook, that updates `_nexus_delivered_at` which is used as the window anchor.

### Widget not rendering
The widget is loaded from `https://cdn.ecomnexus.com/widgets/support/v1/widget.js`. Any ad-blocker or Content-Security-Policy that blocks this host will break it. Check the browser console for blocked requests.

### Where are the logs?
WooCommerce's built-in logger — **WC → Status → Logs → Source: `nexus-bridge`**.

---

## Developer notes

### Hooks (WP actions we expose)

- `nexus_bridge_loaded` — fires after the plugin finishes booting. Receives the `Plugin` instance.
- `nexus_bridge_return_status_changed` — fires when a Nexus return update lands. `do_action($order, $status, $webhook_body)`.
- `nexus_bridge_ticket_event` — fires on every inbound ticket event. `do_action($event_type, $webhook_body)`.
- `nexus_bridge_unhandled_event` — fires for unrecognized event types. Hook this to add your own handlers.

### Filters (planned)

- `nexus_bridge_order_payload` — modify the payload sent to Nexus.
- `nexus_bridge_fraud_fail_open` — override fail-open policy per request.

### HPOS (High-Performance Order Storage)

The plugin declares compatibility with HPOS and uses `WC_Order::get_meta()` / `save()` throughout — no direct postmeta access. It also declares compatibility with the Cart & Checkout block.

### Uninstall

Deleting the plugin removes:

- `nexus_bridge_settings`, `nexus_bridge_credentials`, `nexus_bridge_health`
- All `nexus-bridge` transients
- Scheduled actions in the `nexus-bridge` group

Order meta (`_nexus_order_id`, `_nexus_return_id`, etc.) is **preserved** by default so you keep forensic history. To hard-purge, set `update_option('nexus_bridge_purge_on_uninstall', 'yes')` before deleting.

---

## Support

- Docs: https://docs.ecomnexus.com/bridges/woocommerce
- Issues: https://github.com/ecomnexus/nexus-bridge/issues
- Email: support@ecomnexus.com
