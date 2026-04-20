/**
 * Order-changed webhook — fired when the order status, line items, or any
 * field updates. We forward the full transformed payload along with the
 * event type; Nexus diffs server-side.
 */

import { prisma } from "../db.js";
import { nexusClient } from "../nexus/client.js";
import { transformOrder } from "../sync/order-transformer.js";

export async function handleOrderChanged(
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
      event: "order.updated",
    },
  );
}
