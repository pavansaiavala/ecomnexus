/**
 * Disconnect flow: called when a merchant uninstalls the app from Webflow, or
 * explicitly disconnects from the Nexus dashboard. We must:
 *
 *   1. Unregister each webhook we created (best-effort — Webflow may have
 *      already cleared them on uninstall)
 *   2. Mark the connection record as disconnected (keep the row for audit;
 *      do NOT hard-delete — orders referencing this siteId still need the
 *      tenant pointer)
 *   3. Notify Nexus so it flags the bridge installation inactive
 */

import type { Context } from "hono";
import { getConfig } from "../config.js";
import { prisma } from "../db.js";
import { WebflowClient } from "../api/webflow-client.js";
import { nexusClient } from "../nexus/client.js";

export async function oauthDisconnect(c: Context): Promise<Response> {
  const siteId = c.req.param("siteId") ?? c.req.query("site_id");
  if (!siteId) return c.json({ error: "missing_site_id" }, 400);

  const conn = await prisma.webflowConnection.findUnique({ where: { siteId } });
  if (!conn) return c.json({ error: "not_found" }, 404);

  const client = new WebflowClient(conn.accessToken);
  for (const id of conn.webhookIds) {
    try {
      await client.delete(`/v2/webhooks/${id}`);
    } catch (e) {
      console.warn(`[disconnect] failed to remove webhook ${id}:`, e);
    }
  }

  if (conn.nexusInstallationId && conn.nexusBridgeSecret) {
    try {
      await nexusClient(conn.nexusBridgeSecret).post(
        `/api/v1/bridges/installations/${conn.nexusInstallationId}/disconnect/`,
        {},
      );
    } catch (e) {
      console.warn("[disconnect] Nexus notification failed:", e);
    }
  }

  await prisma.webflowConnection.update({
    where: { siteId },
    data: { disconnectedAt: new Date() },
  });

  // Ensure we don't hang on to Nexus config access in stale processes
  void getConfig();

  return c.json({ status: "disconnected", site_id: siteId });
}
