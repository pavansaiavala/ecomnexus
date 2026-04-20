/**
 * BullMQ-backed async queue for Shopify webhook payloads.
 *
 * Webhook routes MUST return 200 within 5s (Shopify retries up to 19×
 * on non-2xx and disables the subscription after 5 consecutive failures)
 * — so the receiver enqueues here and acknowledges immediately. The
 * worker process drains the queue, transforms the payload, calls
 * Nexus, and retries on failure with exponential backoff.
 *
 * Deploy note: run the worker as a separate process (`node build/worker.js`
 * or similar) or as a background worker dyno on your host.
 */
import { Queue, Worker, type Job } from "bullmq";
import IORedis, { type Redis } from "ioredis";
import { forwardWebhookToNexus } from "../nexus.server";
import { prisma } from "../shopify.server";
import { transformOrder } from "./transformers/order";
import { transformProduct } from "./transformers/product";
import { transformCustomer } from "./transformers/customer";
import { transformInventory } from "./transformers/inventory";
import { shouldSkipLoop } from "./loop-prevention";

export interface EnqueuedEvent {
  topic: string;                        // Shopify webhook topic, e.g. "orders/create"
  shop: string;                         // shop domain
  webhookId: string;                    // X-Shopify-Webhook-Id
  payload: Record<string, unknown>;
}

const QUEUE_NAME = "nexus-shopify-events";

let connection: Redis | null = null;
let queueSingleton: Queue<EnqueuedEvent> | null = null;

function getConnection(): Redis {
  if (!connection) {
    connection = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", {
      maxRetriesPerRequest: null, // BullMQ requirement
    });
  }
  return connection;
}

export function getQueue(): Queue<EnqueuedEvent> {
  if (!queueSingleton) {
    queueSingleton = new Queue<EnqueuedEvent>(QUEUE_NAME, {
      connection: getConnection(),
      defaultJobOptions: {
        attempts: 6,
        backoff: { type: "exponential", delay: 2_000 },
        removeOnComplete: { age: 24 * 60 * 60, count: 10_000 },
        removeOnFail: { age: 7 * 24 * 60 * 60 },
      },
    });
  }
  return queueSingleton;
}

/**
 * Called from each webhook route after authenticate.webhook() succeeds.
 * Returns quickly so the route can respond 200.
 */
export async function enqueueEvent(event: EnqueuedEvent): Promise<void> {
  // Idempotency — BullMQ dedupes by jobId.
  const jobId = `${event.topic}:${event.webhookId}`;
  await getQueue().add(event.topic, event, { jobId });

  // Audit log (fire-and-forget; do not block the 200 response).
  try {
    const bridge = await prisma.nexusBridge.findUnique({
      where: { shop: event.shop },
      select: { id: true },
    });
    if (bridge) {
      await prisma.webhookEventLog.upsert({
        where: { webhookId: event.webhookId },
        create: {
          bridgeId: bridge.id,
          shop: event.shop,
          topic: event.topic,
          webhookId: event.webhookId,
          payloadBytes: JSON.stringify(event.payload).length,
          status: "PENDING",
        },
        update: { status: "PENDING" },
      });
    }
  } catch {
    // Audit failures must never fail the webhook response.
  }
}

/**
 * Map a Shopify topic to a Nexus event type + transformer.
 */
function classify(topic: string, payload: Record<string, unknown>) {
  if (topic.startsWith("orders/") || topic.startsWith("fulfillments/")) {
    return { nexusType: `order.${topic.split("/")[1]}`, body: transformOrder(payload) };
  }
  if (topic.startsWith("refunds/")) {
    return { nexusType: "order.refunded", body: transformOrder(payload) };
  }
  if (topic.startsWith("products/")) {
    return { nexusType: `product.${topic.split("/")[1]}`, body: transformProduct(payload) };
  }
  if (topic.startsWith("customers/")) {
    return { nexusType: `customer.${topic.split("/")[1]}`, body: transformCustomer(payload) };
  }
  if (topic.startsWith("inventory_")) {
    return { nexusType: "inventory.updated", body: transformInventory(payload) };
  }
  if (topic.startsWith("carts/") || topic.startsWith("checkouts/")) {
    return { nexusType: `cart.${topic.split("/")[1]}`, body: payload };
  }
  return { nexusType: `raw.${topic}`, body: payload };
}

/**
 * Worker entry point. Run via: `node --experimental-vm-modules build/worker.js`
 * or your host's background-worker dyno. Keep this module server-only.
 */
export function startWorker(): Worker<EnqueuedEvent> {
  return new Worker<EnqueuedEvent>(
    QUEUE_NAME,
    async (job: Job<EnqueuedEvent>) => {
      const { topic, shop, webhookId, payload } = job.data;

      // Loop prevention — if this payload is a direct echo of our own
      // write (detected via the `nexus.last_sync_origin` metafield), skip.
      if (await shouldSkipLoop(shop, topic, payload)) {
        await prisma.webhookEventLog.update({
          where: { webhookId },
          data: { status: "DROPPED_LOOP", forwardedAt: new Date() },
        }).catch(() => undefined);
        return { skipped: "loop" };
      }

      const { nexusType, body } = classify(topic, payload);
      const resp = await forwardWebhookToNexus({
        shop,
        nexusEventType: nexusType,
        topic,
        webhookId,
        payload: body,
      });

      if (!resp.ok) {
        throw new Error(`nexus_forward_failed:${resp.status}:${resp.error ?? ""}`);
      }

      await prisma.webhookEventLog.update({
        where: { webhookId },
        data: { status: "FORWARDED", forwardedAt: new Date() },
      }).catch(() => undefined);
      return { ok: true, status: resp.status };
    },
    { connection: getConnection(), concurrency: 8 },
  );
}
