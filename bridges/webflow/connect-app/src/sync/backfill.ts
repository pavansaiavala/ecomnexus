/**
 * Initial backfill after OAuth connect. Paginates through:
 *   - All products (+ SKUs) -> Nexus /products/bulk/
 *   - All open + recent orders (last 90 days) -> Nexus /orders/ingest/
 *
 * Runs asynchronously on a background task. Idempotent — safe to re-run
 * (Nexus upserts by external_order_id / external_product_id). On long-
 * running backfills we update `lastSyncAt` at each page boundary so an
 * interrupted run can resume approximately.
 */

import { prisma } from "../db.js";
import { getConfig } from "../config.js";
import { WebflowClient } from "../api/webflow-client.js";
import { listProducts } from "../api/products.js";
import { listOrders } from "../api/orders.js";
import { transformProduct } from "./product-transformer.js";
import { transformOrder } from "./order-transformer.js";
import { nexusClient } from "../nexus/client.js";

export async function scheduleBackfill(siteId: string): Promise<void> {
  // Fire-and-forget. In a real deployment, push to a queue (BullMQ/SQS/
  // CF Queues). For the standalone Node container we invoke immediately
  // in a detached promise.
  setImmediate(() => {
    runBackfill(siteId).catch((e) =>
      console.error(`[backfill] failed for ${siteId}:`, e),
    );
  });
}

export async function runBackfill(siteId: string): Promise<void> {
  const conn = await prisma.webflowConnection.findUnique({ where: { siteId } });
  if (!conn || !conn.nexusBridgeSecret || !conn.nexusInstallationId) {
    throw new Error(`no active connection for site ${siteId}`);
  }

  const cfg = getConfig();
  const client = new WebflowClient(conn.accessToken);
  const nexus = nexusClient(conn.nexusBridgeSecret);
  const pageSize = cfg.BACKFILL_PAGE_SIZE;
  const ctx = {
    installationId: conn.nexusInstallationId,
    siteId,
  };

  // Products
  let offset = 0;
  while (true) {
    const page = await listProducts(client, siteId, offset, pageSize);
    if (!page.items?.length) break;
    const transformed = page.items.map((p) => transformProduct(p, ctx));
    await nexus.post("/api/v1/bridges/products/bulk/", {
      installation_id: ctx.installationId,
      site_id: siteId,
      products: transformed,
    });
    offset += page.items.length;
    await prisma.webflowConnection.update({
      where: { siteId },
      data: { lastSyncAt: new Date() },
    });
    if (page.items.length < pageSize) break;
  }

  // Orders — last 90 days approximately. Webflow's list is newest-first so
  // we stop once we cross the threshold.
  const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
  offset = 0;
  let done = false;
  while (!done) {
    const page = await listOrders(client, siteId, offset, pageSize);
    if (!page.orders?.length) break;

    for (const o of page.orders) {
      const placed = Date.parse(o.createdOn);
      if (Number.isFinite(placed) && placed < cutoff) {
        done = true;
        break;
      }
      const transformed = transformOrder(
        o as unknown as Record<string, unknown>,
        ctx,
      );
      await nexus.post("/api/v1/bridges/orders/ingest/", {
        ...transformed,
        event: "order.backfill",
      });
    }
    offset += page.orders.length;
    if (page.orders.length < pageSize) break;
  }

  await prisma.webflowConnection.update({
    where: { siteId },
    data: { lastSyncAt: new Date() },
  });
}
