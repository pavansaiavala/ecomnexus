/**
 * Step 2 of Webflow OAuth. The exact flow per spec B.3.1:
 *
 *   1. Exchange `code` for `access_token` via Webflow OAuth
 *   2. Fetch the site list to resolve site_id
 *   3. Register webhooks for the 4 topics on `api.webflow.com/v2/sites/{siteId}/webhooks`
 *   4. Call Nexus POST /api/v1/bridges/register/ with platform + capabilities
 *   5. Persist {accessToken, nexusInstallationId, nexusBridgeSecret, nexusWebhookSecret}
 *   6. Kick off backfill asynchronously (does NOT block the redirect)
 *
 * Everything here is in strict order — token must exist before webhook
 * registration, and Nexus registration must complete before backfill.
 */

import type { Context } from "hono";
import { getConfig, WEBFLOW_WEBHOOK_TOPICS } from "../config.js";
import { prisma } from "../db.js";
import { WebflowClient } from "../api/webflow-client.js";
import { registerWithNexus } from "../nexus/registration.js";
import { scheduleBackfill } from "../sync/backfill.js";

interface TokenResponse {
  access_token: string;
  token_type: string;
  scope?: string;
}

interface WebflowSite {
  id: string;
  displayName: string;
  shortName: string;
  customDomains?: Array<{ url: string }>;
  previewUrl?: string;
}

export async function oauthCallback(c: Context): Promise<Response> {
  const cfg = getConfig();
  const code = c.req.query("code");
  const state = c.req.query("state");
  const error = c.req.query("error");

  if (error) {
    return c.json({ error: "oauth_denied", detail: error }, 400);
  }
  if (!code || !state) {
    return c.json({ error: "missing_code_or_state" }, 400);
  }

  // Verify CSRF state
  const stored = await prisma.oAuthState.findUnique({ where: { state } });
  if (!stored) {
    return c.json({ error: "invalid_state" }, 400);
  }
  // Single-use — delete immediately regardless of outcome below.
  await prisma.oAuthState.delete({ where: { state } }).catch(() => undefined);

  // 1. Exchange code for access token
  const tokenResp = await fetch(`${cfg.WEBFLOW_API_BASE}/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: cfg.WEBFLOW_CLIENT_ID,
      client_secret: cfg.WEBFLOW_CLIENT_SECRET,
      code,
      grant_type: "authorization_code",
      redirect_uri: `${cfg.APP_URL}/oauth/callback`,
    }),
  });

  if (!tokenResp.ok) {
    const body = await tokenResp.text();
    return c.json(
      { error: "token_exchange_failed", status: tokenResp.status, body },
      502,
    );
  }
  const token = (await tokenResp.json()) as TokenResponse;
  const scopes = (token.scope ?? "").split(" ").filter(Boolean);

  // 2. Fetch site list. The OAuth token is scoped to sites the merchant
  //    authorized — typically one, but loop defensively and take the first.
  const client = new WebflowClient(token.access_token);
  const sites = await client.get<{ sites: WebflowSite[] }>("/v2/sites");
  if (!sites.sites?.length) {
    return c.json({ error: "no_sites_authorized" }, 400);
  }

  const site = sites.sites[0];
  if (!site) {
    return c.json({ error: "no_sites_authorized" }, 400);
  }
  const siteUrl =
    site.customDomains?.[0]?.url ?? site.previewUrl ?? `https://${site.shortName}.webflow.io`;

  // 3. Register webhooks. Non-fatal if one topic is rejected (e.g. on a
  //    non-Ecommerce plan), but we record the IDs of successful ones for
  //    cleanup on disconnect.
  const webhookIds: string[] = [];
  const webhookUrl = `${cfg.APP_URL}/webhooks/webflow`;
  for (const topic of WEBFLOW_WEBHOOK_TOPICS) {
    try {
      const wh = await client.post<{ id: string }>(
        `/v2/sites/${site.id}/webhooks`,
        {
          triggerType: topic,
          url: webhookUrl,
        },
      );
      if (wh?.id) webhookIds.push(wh.id);
    } catch (e) {
      // Log but continue. Inventory/Ecomm webhooks fail on sites without
      // Ecomm enabled; that's expected on CMS-only plans.
      console.warn(`[oauth] webhook registration failed for ${topic}:`, e);
    }
  }

  // 4. Register with Nexus. Capabilities list is honest about what this
  //    bridge does and doesn't do (see spec B.3.3).
  const registration = await registerWithNexus({
    platform: "WEBFLOW",
    site_url: siteUrl,
    site_id: site.id,
    access_token: token.access_token,
    scopes,
    capabilities: {
      order_sync: true,
      inventory_sync: true,
      product_sync: true,
      behavioral_tracking: "storefront-kit-only",
      cod_blocking: false,
      shipping_calc: false,
      cart_webhook: false,
      refund_events: false,
    },
  });

  // 5. Persist. Upsert by siteId so re-install updates credentials cleanly.
  await prisma.webflowConnection.upsert({
    where: { siteId: site.id },
    create: {
      siteId: site.id,
      siteUrl,
      accessToken: token.access_token,
      scopes,
      webhookIds,
      nexusInstallationId: registration.installation_id,
      nexusBridgeSecret: registration.bridge_secret,
      nexusWebhookSecret: registration.webhook_secret,
    },
    update: {
      siteUrl,
      accessToken: token.access_token,
      scopes,
      webhookIds,
      nexusInstallationId: registration.installation_id,
      nexusBridgeSecret: registration.bridge_secret,
      nexusWebhookSecret: registration.webhook_secret,
      disconnectedAt: null,
    },
  });

  // 6. Fire-and-forget backfill — never block the redirect.
  if (cfg.ENABLE_BACKFILL) {
    scheduleBackfill(site.id).catch((e) =>
      console.error("[oauth] backfill scheduling failed", e),
    );
  }

  const redirectTo = stored.redirectTo ?? `${cfg.APP_URL}/settings?site=${site.id}`;
  return c.redirect(redirectTo, 302);
}
