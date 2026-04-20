/**
 * Inbound webhook receiver for events FROM Nexus → Shopify Bridge.
 *
 * Handles events like:
 *   - return.status_updated   — update the Shopify Return object
 *   - order.tracking_updated  — push tracking number to the Fulfillment
 *   - inventory.adjust_to     — set Shopify inventory to N (e.g. Nexus is source-of-truth)
 *
 * Authenticates the inbound call with the per-installation
 * `nexusWebhookSecret` HMAC (spec A.2.x). Dispatches to a small
 * handler function (kept tiny here; production handlers call
 * admin.graphql).
 */
import type { ActionFunctionArgs } from "@remix-run/node";
import { prisma } from "../shopify.server";
import { verifyNexusSignature } from "../nexus.server";
import { markWriteAsNexusOrigin } from "../lib/loop-prevention";

interface NexusEvent {
  event_type: string;
  installation_id: string;
  shop_domain: string;
  occurred_at: string;
  payload: Record<string, unknown>;
}

export const action = async ({ request }: ActionFunctionArgs) => {
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  const rawBody = await request.text();
  const timestamp = request.headers.get("X-Nexus-Timestamp") ?? "";
  const signature = request.headers.get("X-Nexus-Signature") ?? "";
  const installationId = request.headers.get("X-Nexus-Bridge-Id") ?? "";

  if (!timestamp || !signature || !installationId) {
    return new Response("Unauthorized", { status: 401 });
  }

  const bridge = await prisma.nexusBridge.findFirst({
    where: { nexusInstallationId: installationId },
  });
  if (!bridge || bridge.uninstalledAt) {
    return new Response("Unknown installation", { status: 404 });
  }

  if (!verifyNexusSignature(bridge.nexusWebhookSecret, timestamp, signature, rawBody)) {
    return new Response("Invalid signature", { status: 401 });
  }

  let event: NexusEvent;
  try {
    event = JSON.parse(rawBody) as NexusEvent;
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  // Dispatch — stubbed handlers log + acknowledge. Production handlers
  // call admin.graphql to mirror the change into Shopify. Each handler
  // MUST call markWriteAsNexusOrigin on the owner GID before mutating
  // so the subsequent Shopify webhook echo is dropped (spec A.2.4).
  switch (event.event_type) {
    case "return.status_updated":
    case "order.tracking_updated":
    case "inventory.adjust_to": {
      const ownerId = event.payload.owner_id as string | undefined;
      if (ownerId) await markWriteAsNexusOrigin(bridge.shop, ownerId);
      // TODO: perform the actual mutation
      break;
    }
    default:
      break;
  }

  return new Response(JSON.stringify({ received: true }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
};
