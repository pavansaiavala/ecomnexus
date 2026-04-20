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
