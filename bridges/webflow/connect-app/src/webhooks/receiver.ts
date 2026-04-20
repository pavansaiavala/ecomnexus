/**
 * Single webhook endpoint that:
 *   - Reads raw body before any JSON parsing
 *   - Verifies HMAC + timestamp BEFORE doing any work (spec rule)
 *   - Persists the delivery for idempotency + audit
 *   - Dispatches to the per-topic handler
 *   - Returns 200 in <5s regardless of downstream success (Webflow doesn't
 *     retry as aggressively as Shopify, but we still want fast ack)
 */

import type { Context } from "hono";
import { prisma } from "../db.js";
import { verifyWebflowSignature } from "./signature.js";
import { handleNewOrder } from "./ecomm-new-order.js";
import { handleOrderChanged } from "./ecomm-order-changed.js";
import { handleInventoryChanged } from "./ecomm-inventory-changed.js";
import { handleFormSubmission } from "./form-submission.js";

type WebflowEnvelope = {
  triggerType: string;
  payload?: Record<string, unknown>;
  site?: string;
  _id?: string; // delivery id, varies by topic
};

export async function webhookReceiver(c: Context): Promise<Response> {
  // Read raw body FIRST — never call c.req.json() before HMAC.
  const raw = await c.req.text();
  const signature = c.req.header("x-webflow-signature") ?? null;
  const timestamp = c.req.header("x-webflow-timestamp") ?? null;

  const verify = verifyWebflowSignature(raw, signature, timestamp);
  if (!verify.ok) {
    // Do NOT leak reason to caller beyond 401; the structured reason is
    // logged for operator debugging only.
    console.warn("[webhooks] rejected:", verify.reason);
    return c.json({ error: "unauthorized" }, 401);
  }

  let envelope: WebflowEnvelope;
  try {
    envelope = JSON.parse(raw) as WebflowEnvelope;
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }

  const topic = envelope.triggerType;
  const siteId = envelope.site ?? (envelope.payload?.siteId as string | undefined);
  if (!topic || !siteId) {
    return c.json({ error: "missing_topic_or_site" }, 400);
  }

  // Idempotency: Webflow may retry; skip if we've seen this _id before.
  const deliveryId = envelope._id ?? null;
  if (deliveryId) {
    const existing = await prisma.webhookDelivery.findUnique({
      where: { webflowId: deliveryId },
    });
    if (existing) {
      return c.json({ status: "duplicate" }, 200);
    }
  }

  const delivery = await prisma.webhookDelivery.create({
    data: {
      siteId,
      eventType: topic,
      webflowId: deliveryId,
      status: "received",
      payload: envelope as unknown as object,
    },
  });

  // Dispatch async — return 200 fast. We intentionally do NOT await here;
  // errors are captured and written back to the delivery row.
  void dispatch(topic, siteId, envelope.payload ?? {}, delivery.id);

  return c.json({ status: "accepted" }, 200);
}

async function dispatch(
  topic: string,
  siteId: string,
  payload: Record<string, unknown>,
  deliveryId: string,
): Promise<void> {
  try {
    switch (topic) {
      case "ecomm_new_order":
        await handleNewOrder(siteId, payload);
        break;
      case "ecomm_order_changed":
        await handleOrderChanged(siteId, payload);
        break;
      case "ecomm_inventory_changed":
        await handleInventoryChanged(siteId, payload);
        break;
      case "form_submission":
        await handleFormSubmission(siteId, payload);
        break;
      case "collection_item_created":
      case "collection_item_changed":
        // CMS item — currently a no-op but logged for future mapping.
        break;
      default:
        console.info(`[webhooks] unhandled topic: ${topic}`);
    }
    await prisma.webhookDelivery.update({
      where: { id: deliveryId },
      data: { status: "processed", processedAt: new Date() },
    });
  } catch (e) {
    console.error(`[webhooks] ${topic} failed for ${siteId}:`, e);
    await prisma.webhookDelivery.update({
      where: { id: deliveryId },
      data: {
        status: "failed",
        processedAt: new Date(),
        error: e instanceof Error ? e.message : String(e),
      },
    });
  }
}
