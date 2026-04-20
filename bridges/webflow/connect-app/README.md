# Nexus Connect for Webflow

The server-side half of the Nexus/Webflow bridge. Handles OAuth, receives
webhooks from Webflow, calls the Data API for outbound inventory/product
sync, and talks to Nexus over HMAC-signed HTTP.

## Prerequisites

- Node 20+ or Cloudflare Workers runtime
- Postgres (or SQLite — change `prisma/schema.prisma` datasource)
- Webflow OAuth client ID / secret (from your Webflow App manifest)
- Nexus bridge client ID / secret (issued by Nexus)

## Environment

Copy `.env.example` to `.env`. The full env schema is in `src/config.ts`; here
are the required keys:

```
APP_URL=https://bridge.example.com         # Public URL of this service
DATABASE_URL=postgresql://...
WEBFLOW_CLIENT_ID=...
WEBFLOW_CLIENT_SECRET=...
NEXUS_API_ENDPOINT=https://api.ecomnexus.com
NEXUS_BRIDGE_CLIENT_ID=...
NEXUS_BRIDGE_CLIENT_SECRET=...
```

## Run

```
npm run prisma:migrate
npm run dev          # local dev with tsx watch
npm run build        # production build
npm start            # run compiled
```

Or build the Docker image:

```
docker build -t nexus-connect-webflow .
docker run -p 3000:3000 --env-file .env nexus-connect-webflow
```

## Install flow for a merchant

1. Merchant clicks Install in the Webflow Marketplace; Webflow redirects to
   `GET /oauth/start`.
2. We redirect to Webflow consent with the requested scopes.
3. Webflow redirects back to `GET /oauth/callback` with a `code`.
4. Server exchanges code for an access token, lists sites, registers all four
   webhooks, and calls Nexus `/api/v1/bridges/register/` to obtain the
   installation id + HMAC secrets.
5. We persist a `WebflowConnection` row and kick off backfill.
6. Merchant is redirected to `/settings?site=...` with the Storefront Kit
   snippet to paste into their Webflow site footer.

## What works

| Capability | Status |
| --- | --- |
| Order sync (`ecomm_new_order`, `ecomm_order_changed`) | Works |
| Inventory sync bidirectional | Works |
| Product sync (via webhook + backfill) | Works |
| Form submission / lead capture | Optional, opt-in |

## What does NOT work — honest limitations

These are platform-level Webflow limits. We do **not** advertise these as
available and the diagnostics page tells merchants explicitly.

| Limitation | Why |
| --- | --- |
| COD blocking at checkout | Webflow has no checkout extension / Functions API |
| Real-time shipping rate calc via Nexus | No Carrier Service equivalent on Webflow |
| Native cart abandonment webhook | Not emitted — the Storefront Kit polls browser-side and Nexus runs a server-side idle timer |
| Live checkout step events | No platform events; Storefront Kit tracker JS only |
| Payment / refund / dispute events | Not in Webflow's webhook catalog — integrate PG to Nexus separately |
| Customer registration events | Not in Webflow's webhook catalog |

## Webhook HMAC verification

Per the spec: `hmac_sha256(client_secret, "${x-webflow-timestamp}:${rawBody}")`,
constant-time compared against `x-webflow-signature`, with a 5-minute timestamp
tolerance to prevent replay. See `src/webhooks/signature.ts`.

## Rate limiting

`src/api/webflow-client.ts` honors `x-ratelimit-*` headers per access token
and backs off exponentially on 429. For a multi-instance deployment this
should be upgraded to a Redis-backed limiter — the in-process map only sees
its own replica's history.

## Runtime assumptions

- Default target is a standalone Node container (`Dockerfile` included). The
  server is a Hono app, so the same routes can be deployed to Cloudflare
  Workers by swapping the `serve()` adapter — no code changes inside the
  handlers.
- Database uses Prisma against Postgres. Swap to SQLite for a single-tenant
  hosted install by changing the `datasource` provider in `prisma/schema.prisma`.
- Backfill runs inline via `setImmediate` for simplicity. For production
  scale, replace `scheduleBackfill` with a queue push (BullMQ / SQS /
  CF Queues).
