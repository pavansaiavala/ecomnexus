/**
 * Loop prevention (spec A.2.4).
 *
 * When Nexus pushes an update to Shopify (e.g. `inventoryAdjust`), we
 * also write a metafield on the resource:
 *
 *   namespace: "nexus"
 *   key:       "last_sync_origin"
 *   value:     "nexus"
 *   updated:   <ts>
 *
 * Shopify then fires `inventory_levels/update` (or equivalent) back at
 * us. Without loop prevention we'd forward this right back to Nexus,
 * triggering an infinite echo. This module checks the metafield and —
 * if set to "nexus" and written within the past 60 seconds — tells
 * the worker to drop the event.
 *
 * The metafield read happens through a GraphQL query against the
 * Shopify Admin API using the per-shop offline access token stored in
 * the Prisma session.
 */
import { unauthenticated } from "../shopify.server";

const LOOP_WINDOW_MS = 60_000;

/**
 * Returns true when the webhook payload should be dropped because it
 * represents our own write echoing back.
 */
export async function shouldSkipLoop(
  shop: string,
  topic: string,
  payload: Record<string, unknown>,
): Promise<boolean> {
  const ownerId = extractOwnerGid(topic, payload);
  if (!ownerId) return false;

  try {
    const { admin } = await unauthenticated.admin(shop);
    const response = await admin.graphql(
      `#graphql
       query LoopCheck($ownerId: ID!) {
         node(id: $ownerId) {
           ... on HasMetafields {
             metafield(namespace: "nexus", key: "last_sync_origin") {
               value
               updatedAt
             }
           }
         }
       }`,
      { variables: { ownerId } },
    );

    const json = (await response.json()) as {
      data?: {
        node?: {
          metafield?: { value?: string; updatedAt?: string } | null;
        };
      };
    };
    const mf = json.data?.node?.metafield;
    if (!mf?.value || mf.value !== "nexus") return false;
    if (!mf.updatedAt) return false;

    const age = Date.now() - new Date(mf.updatedAt).getTime();
    return age >= 0 && age < LOOP_WINDOW_MS;
  } catch {
    // Never block forwarding because the loop-check itself failed.
    return false;
  }
}

/**
 * Resolve the Shopify GID for the resource this webhook pertains to.
 * Only a best-effort mapping — if we can't resolve it we just forward
 * the event (the worst case is a single echo, which Nexus is idempotent
 * against anyway).
 */
function extractOwnerGid(
  topic: string,
  payload: Record<string, unknown>,
): string | null {
  const id = payload.id as string | number | undefined;
  if (topic.startsWith("products/") && id) {
    return `gid://shopify/Product/${id}`;
  }
  if (topic.startsWith("orders/") && id) {
    return `gid://shopify/Order/${id}`;
  }
  if (topic.startsWith("customers/") && id) {
    return `gid://shopify/Customer/${id}`;
  }
  if (topic.startsWith("inventory_levels/") || topic.startsWith("inventory_items/")) {
    const invId =
      (payload.inventory_item_id as string | number | undefined) ??
      (payload.id as string | number | undefined);
    return invId ? `gid://shopify/InventoryItem/${invId}` : null;
  }
  return null;
}

/**
 * Write the `last_sync_origin=nexus` metafield on a resource before
 * performing an outbound mutation. Call this from Nexus → Shopify push
 * code paths (e.g. when Nexus tells us to adjust inventory).
 */
export async function markWriteAsNexusOrigin(
  shop: string,
  ownerId: string,
): Promise<void> {
  try {
    const { admin } = await unauthenticated.admin(shop);
    await admin.graphql(
      `#graphql
       mutation MarkNexusOrigin($metafields: [MetafieldsSetInput!]!) {
         metafieldsSet(metafields: $metafields) {
           userErrors { field message }
         }
       }`,
      {
        variables: {
          metafields: [
            {
              ownerId,
              namespace: "nexus",
              key: "last_sync_origin",
              type: "single_line_text_field",
              value: "nexus",
            },
          ],
        },
      },
    );
  } catch {
    // Non-fatal — if the metafield write fails we'll just absorb one
    // extra webhook round-trip.
  }
}
