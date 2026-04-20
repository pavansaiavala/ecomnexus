/**
 * Inbound Nexus -> Bridge events. Nexus calls these when it needs us to act
 * on Webflow (e.g. push inventory, update an order status, cancel a pending
 * line item).
 *
 * Verification uses `nexusWebhookSecret` stored on the WebflowConnection row
 * (returned at registration time). Same HMAC scheme as our outbound calls.
 */

import type { Context } from "hono";
import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "../db.js";
import { WebflowClient } from "../api/webflow-client.js";
import { pushInventoryUpdate } from "../api/inventory.js";

interface NexusEvent {
  event: string;
  installation_id: string;
  site_id: string;
  data: Record<string, unknown>;
}

export async function nexusEventReceiver(c: Context): Promise<Response> {
  const raw = await c.req.text();
  const bridgeId = c.req.header("x-nexus-bridge-id");
  const ts = c.req.header("x-nexus-timestamp");
  const sig = c.req.header("x-nexus-signature");
  if (!bridgeId || !ts || !sig) {
    return c.json({ error: "missing_auth_headers" }, 401);
  }

  // Parse JUST enough to find the installation_id -> connection -> secret.
  // We verify the signature before acting on anything in the body.
  let envelope: NexusEvent;
  try {
    envelope = JSON.parse(raw) as NexusEvent;
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }

  const conn = await prisma.webflowConnection.findFirst({
    where: { nexusInstallationId: envelope.installation_id },
  });
  if (!conn?.nexusWebhookSecret) {
    return c.json({ error: "unknown_installation" }, 404);
  }

  const expected = createHmac("sha256", conn.nexusWebhookSecret)
    .update(`${ts}.POST.${c.req.path}.${raw}`)
    .digest("hex");
  const a = Buffer.from(sig, "hex");
  const b = Buffer.from(expected, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return c.json({ error: "bad_signature" }, 401);
  }
  if (Math.abs(Date.now() - Number.parseInt(ts, 10)) > 5 * 60 * 1000) {
    return c.json({ error: "stale_timestamp" }, 401);
  }

  try {
    await dispatch(conn.siteId, conn.accessToken, envelope);
  } catch (e) {
    console.error("[nexus-event] dispatch failed:", e);
    return c.json({ error: "dispatch_failed" }, 500);
  }
  return c.json({ status: "ok" });
}

async function dispatch(
  siteId: string,
  accessToken: string,
  envelope: NexusEvent,
): Promise<void> {
  const client = new WebflowClient(accessToken);

  switch (envelope.event) {
    case "inventory.update": {
      const { product_id, sku_id, quantity } = envelope.data as {
        product_id: string;
        sku_id: string;
        quantity: number;
      };
      await pushInventoryUpdate(client, siteId, product_id, sku_id, quantity);
      break;
    }
    case "inventory.batch": {
      // Handled via a dedicated endpoint in production; stub for now.
      const updates =
        (envelope.data.updates as Array<{
          product_id: string;
          sku_id: string;
          quantity: number;
        }>) ?? [];
      for (const u of updates) {
        await pushInventoryUpdate(
          client,
          siteId,
          u.product_id,
          u.sku_id,
          u.quantity,
        );
      }
      break;
    }
    default:
      console.info(`[nexus-event] unhandled event: ${envelope.event}`);
  }
}
