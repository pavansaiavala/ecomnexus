/**
 * Hono server entrypoint. Hono is runtime-agnostic — the same handler map
 * runs on Cloudflare Workers, Bun, and Node via `@hono/node-server`.
 *
 * Routes:
 *   GET  /oauth/start                        -> Webflow OAuth kickoff
 *   GET  /oauth/callback                     -> OAuth token exchange
 *   POST /oauth/disconnect/:siteId           -> teardown
 *
 *   POST /webhooks/webflow                   -> all Webflow webhook topics
 *   POST /nexus/events                       -> inbound from Nexus
 *
 *   GET  /settings?site=...                  -> merchant settings UI
 *   GET  /diagnostics?site=...               -> operator debugging view
 *   GET  /healthz                            -> process liveness
 */

import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { getConfig } from "./config.js";
import { prisma } from "./db.js";
import { oauthStart } from "./oauth/start.js";
import { oauthCallback } from "./oauth/callback.js";
import { oauthDisconnect } from "./oauth/disconnect.js";
import { webhookReceiver } from "./webhooks/receiver.js";
import { nexusEventReceiver } from "./nexus/events.js";
import { SettingsPage } from "./ui/settings.js";
import { DiagnosticsPage } from "./ui/diagnostics.js";

const app = new Hono();

// --- OAuth ------------------------------------------------------------------
app.get("/oauth/start", oauthStart);
app.get("/oauth/callback", oauthCallback);
app.post("/oauth/disconnect/:siteId", oauthDisconnect);

// --- Webhooks ---------------------------------------------------------------
app.post("/webhooks/webflow", webhookReceiver);
app.post("/nexus/events", nexusEventReceiver);

// --- UI ---------------------------------------------------------------------
app.get("/settings", async (c) => {
  const siteId = c.req.query("site");
  if (!siteId) return c.text("missing ?site=", 400);
  const conn = await prisma.webflowConnection.findUnique({ where: { siteId } });
  if (!conn) return c.text("not found", 404);
  const cfg = getConfig();
  return c.html(
    <SettingsPage
      siteUrl={conn.siteUrl}
      siteId={conn.siteId}
      installedAt={conn.installedAt.toISOString()}
      lastSyncAt={conn.lastSyncAt?.toISOString() ?? null}
      disconnectedAt={conn.disconnectedAt?.toISOString() ?? null}
      nexusInstallationId={conn.nexusInstallationId}
      dashboardUrl={`${cfg.NEXUS_API_ENDPOINT.replace("/api", "")}/dashboard`}
    />,
  );
});

app.get("/diagnostics", async (c) => {
  const siteId = c.req.query("site");
  if (!siteId) return c.text("missing ?site=", 400);
  const conn = await prisma.webflowConnection.findUnique({ where: { siteId } });
  if (!conn) return c.text("not found", 404);
  const recent = await prisma.webhookDelivery.findMany({
    where: { siteId },
    orderBy: { receivedAt: "desc" },
    take: 20,
  });
  return c.html(
    <DiagnosticsPage
      siteId={siteId}
      lastSyncAt={conn.lastSyncAt?.toISOString() ?? null}
      recentDeliveries={recent.map((d) => ({
        id: d.id,
        eventType: d.eventType,
        status: d.status,
        error: d.error,
        receivedAt: d.receivedAt.toISOString(),
      }))}
    />,
  );
});

// --- Liveness ---------------------------------------------------------------
app.get("/healthz", (c) => c.json({ ok: true, ts: Date.now() }));

// --- Boot -------------------------------------------------------------------
const cfg = getConfig();
serve({ fetch: app.fetch, port: cfg.PORT }, (info) => {
  console.log(`[nexus-connect-webflow] listening on :${info.port}`);
});

export default app;
