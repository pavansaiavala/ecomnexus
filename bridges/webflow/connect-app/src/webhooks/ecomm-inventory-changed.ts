/**
 * Inventory-changed webhook. Nexus tracks inventory for multi-channel
 * reconciliation; when Webflow reports a stock change we echo it upstream.
 *
 * Loop prevention: the outbound path (api/inventory.ts) sets a short-lived
 * marker on an in-memory sync-origin cache so that when Webflow fires this
 * webhook back moments after our PATCH, we recognize it as our own write and
 * skip forwarding. Restart-safe because the marker is time-boxed.
 */

import { prisma } from "../db.js";
import { nexusClient } from "../nexus/client.js";
import { wasRecentlyPushedByUs } from "../api/inventory.js";

export async function handleInventoryChanged(
  siteId: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const conn = await prisma.webflowConnection.findUnique({ where: { siteId } });
  if (!conn || !conn.nexusBridgeSecret || !conn.nexusInstallationId) {
    throw new Error(`no active connection for site ${siteId}`);
  }

  const productId = String(payload.productId ?? "");
  const skuId = String(payload.skuId ?? "");
  const quantity = Number(payload.quantity ?? 0);

  if (!productId || !skuId) {
    console.warn("[inventory] missing productId/skuId", payload);
    return;
  }

  if (wasRecentlyPushedByUs(siteId, skuId)) {
    // Echo from our own outbound write — skip to avoid loop.
    return;
  }

  await nexusClient(conn.nexusBridgeSecret).post(
    "/api/v1/bridges/inventory/ingest/",
    {
      installation_id: conn.nexusInstallationId,
      site_id: siteId,
      product_id: productId,
      sku_id: skuId,
      quantity,
      source: "webflow.webhook",
    },
  );
}
