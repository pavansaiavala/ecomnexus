/**
 * checkouts/create | checkouts/update | checkouts/delete.
 *
 * `checkouts/delete` is the abandonment signal — Shopify fires it
 * after a checkout has been idle past the expiry (see spec A.1.5).
 * We forward to Nexus as `cart.abandoned` when the topic is delete.
 */
import type { ActionFunctionArgs } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import { enqueueEvent } from "../lib/webhook-queue";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic, payload, webhookId } = await authenticate.webhook(request);
  await enqueueEvent({
    topic,
    shop,
    webhookId,
    payload: payload as Record<string, unknown>,
  });
  return new Response(null, { status: 200 });
};
