/**
 * New order webhook — transform Webflow's order shape into Nexus's canonical
 * order shape and forward to /api/v1/bridges/orders/ingest/.
 *
 * This is the primary revenue event. If this handler fails, Nexus misses the
 * order and downstream fulfillment / shipping / tracking are all affected.
 * Therefore we log and let the receiver mark the delivery failed for retry.
 */

import { prisma } from "../db.js";
import { nexusClient } from "../nexus/client.js";
import { transformOrder } from "../sync/order-transformer.js";

export async function handleNewOrder(
  siteId: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const conn = await prisma.webflowConnection.findUnique({ where: { siteId } });
  if (!conn || !conn.nexusBridgeSecret || !conn.nexusInstallationId) {
    throw new Error(`no active connection for site ${siteId}`);
  }

  const nexusPayload = transformOrder(payload, {
    installationId: conn.nexusInstallationId,
    siteId,
  });

  await nexusClient(conn.nexusBridgeSecret).post(
    "/api/v1/bridges/orders/ingest/",
    {
      ...nexusPayload,
      event: "order.created",
    },
  );
}
