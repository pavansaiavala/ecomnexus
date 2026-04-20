# Nexus Bridge for Shopify

Embedded Shopify app that connects a Shopify store to the Nexus OMS platform — real-time order/product/inventory sync, pre-order fraud signals, COD gating on Shopify Plus, Carrier Service integration, behavioral tracking, and customer-facing theme blocks (tracking, returns, support widget).

Built on Shopify's recommended 2025 stack: **Remix + TypeScript + Polaris + App Bridge + Prisma session storage**, with extensions for Web Pixels, Checkout UI, Shopify Functions, and App Blocks.

## For Merchants

### Install

1. From the Shopify App Store, search **Nexus Bridge** and click **Install**.
2. Approve the requested scopes (orders, products, customers, inventory, fulfillments, returns, checkouts).
3. After install you land in the Nexus onboarding wizard inside Shopify Admin. Follow the 3 steps:
   - Connect to your Nexus tenant (paste tenant ID, or sign in with Nexus SSO)
   - Review SKU mapping (auto-match by SKU + fuzzy-match suggestions for the rest)
   - Configure fraud thresholds + enable tracker / widgets

### What you get

- **Real-time sync** — orders, products, inventory, fulfillments, refunds, disputes
- **Pre-order fraud scoring** — Nexus computes a risk score per visitor using behavioral signals
- **COD gating** (Shopify Plus) — auto-hides COD at checkout when risk score ≥ 61
- **Smart shipping** — Nexus rate-shops carriers via the Carrier Service API
- **Live tracking page** — drop an App Block into your order-status page
- **Return request flow** — App Block that starts a Nexus-managed return
- **Support widget** — App Block that embeds the Nexus customer-facing chat
- **Abandoned cart signals** — via `checkouts/*` webhooks + Web Pixel events

### Shopify Plan Caveats

| Feature | Standard | Advanced | Plus |
|---|---|---|---|
| Sync, tracking, widgets | ✅ | ✅ | ✅ |
| Carrier Service (real-time shipping calc) | ✅ | ✅ | ✅ |
| Checkout UI banner nudge | ✅ | ✅ | ✅ |
| Shopify Function: hide COD at checkout | ❌ | ❌ | ✅ |

On Standard/Advanced, the banner warns the customer and nudges toward prepaid. On Plus, COD is transparently removed from the payment method list.

### Uninstall

Uninstall from Shopify Admin → Apps. We receive an `app/uninstalled` webhook and mark the Nexus-side installation as `UNINSTALLED`. Your Nexus data is retained per your Nexus retention policy.

## For Developers

### Prerequisites

- Node **20.10+** (or 22)
- Redis (for BullMQ webhook queue)
- A Shopify Partner account with a custom/public app created
- `shopify` CLI (`npm i -g @shopify/cli`)

### Local dev

```bash
cp .env.example .env
# fill in SHOPIFY_API_KEY / SHOPIFY_API_SECRET / NEXUS_API_BASE
npm install
npm run setup    # prisma generate + migrate
npm run dev      # launches `shopify app dev`
```

`shopify app dev` handles HMR, tunnels the webhook URLs through Cloudflare, and re-registers scopes as `shopify.app.toml` changes.

### Layout

```
app/
  shopify.server.ts       — shopifyApp() + session storage
  nexus.server.ts         — HMAC-signed HTTP client + retry/circuit-breaker
  routes/
    app._index.tsx        — Dashboard (Polaris)
    app.connect.tsx       — Onboarding wizard
    app.mapping.tsx       — SKU mapping UI
    app.settings.tsx      — Fraud / tracker / widget settings
    auth.$.tsx            — OAuth splat
    auth.callback.tsx     — Post-OAuth: register carrier service + Nexus installation
    webhooks.*.ts         — one route per subscribed topic; 200 + enqueue
    api.carrier-service.ts — Shopify Carrier Service callback (rate calc)
    api.nexus-events.ts   — Receiver for events FROM Nexus (tracking status, etc.)
    api.health.ts         — Health check
  lib/
    webhook-queue.ts      — BullMQ wrapper
    nexus-client.ts       — HMAC signing
    loop-prevention.ts    — Metafield-based echo detection
    transformers/         — Shopify → Nexus shape

extensions/
  nexus-tracker/          — Web Pixel (sandboxed JS, 13 standard events)
  nexus-fraud-banner/     — Checkout UI extension (Banner for Standard)
  nexus-payment-customizer/ — Shopify Function JS (hide COD on Plus)
  nexus-tracking-block/   — App Block (order-status page)
  nexus-support-widget/   — App Block (support chat)
  nexus-return-block/     — App Block (return request)

prisma/
  schema.prisma           — Session + NexusBridge models
```

### Deploying

Target **Node 20 LTS**, hosted on Fly.io / Render / a dedicated container. The Remix app is **not** Workers-compatible because `@shopify/shopify-app-remix` currently requires Node APIs (`crypto`, `Buffer`). Use a Redis instance for BullMQ. See `/docs/deploy-shopify.md` (to be added) for full checklist.

### Outbound calls to Nexus

Every outbound call is signed:

```
X-Nexus-Bridge-Id:    <installation id>
X-Nexus-Timestamp:    <unix ms>
X-Nexus-Signature:    base64(HMAC-SHA256(bridge_secret, timestamp + "." + body))
X-Nexus-Idempotency:  <topic>:<webhook_id>
```

`bridge_secret` is issued by Nexus during `POST /bridges/register/` (see `auth.callback.tsx`). Rotation: call `POST /bridges/rotate-secret/`.

### Loop prevention

We write a `nexus.last_sync_origin = "nexus"` metafield on the resource before any outbound mutation. Incoming webhooks that see this metafield within the last 60s are dropped (spec A.2.4).

### Testing

```bash
npm test
```

Uses Vitest; transformers + HMAC signing + loop-prevention are unit-tested. Webhook routes are integration-tested with a Shopify-style payload + signature.
