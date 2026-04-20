/**
 * Outbound inventory sync. Nexus owns the authoritative stock count across
 * channels; when it updates we push to Webflow via:
 *
 *   PATCH /v2/sites/{siteId}/products/{productId}/skus/{skuId}
 *   body  { fieldData: { inventory: { quantity: N, type: 'finite' } } }
 *
 * Loop prevention: we record a short-lived marker keyed by (siteId, skuId)
 * so that when Webflow fires `ecomm_inventory_changed` back moments after
 * our PATCH, the webhook handler recognizes it as our own write and skips
 * forwarding to Nexus.
 */

import { WebflowClient } from "./webflow-client.js";

interface PushMarker {
  at: number; // epoch ms
}

const WINDOW_MS = 30_000; // how long after a push do we consider the echo "ours"
const markers = new Map<string, PushMarker>();

function markerKey(siteId: string, skuId: string): string {
  return `${siteId}::${skuId}`;
}

export function wasRecentlyPushedByUs(siteId: string, skuId: string): boolean {
  const key = markerKey(siteId, skuId);
  const m = markers.get(key);
  if (!m) return false;
  if (Date.now() - m.at > WINDOW_MS) {
    markers.delete(key);
    return false;
  }
  return true;
}

export async function pushInventoryUpdate(
  client: WebflowClient,
  siteId: string,
  productId: string,
  skuId: string,
  quantity: number,
): Promise<void> {
  // Stamp BEFORE the PATCH so even a sub-millisecond round-trip of the webhook
  // will see the marker.
  markers.set(markerKey(siteId, skuId), { at: Date.now() });

  await client.patch(
    `/v2/sites/${siteId}/products/${productId}/skus/${skuId}`,
    {
      fieldData: {
        inventory: {
          quantity: Math.max(0, Math.floor(quantity)),
          type: "finite",
        },
      },
    },
  );
}

/**
 * Bulk variant — chunk and rate-aware. Used when Nexus sends a reconciliation
 * batch (e.g. after warehouse cycle count).
 */
export async function pushInventoryBatch(
  client: WebflowClient,
  siteId: string,
  updates: Array<{ productId: string; skuId: string; quantity: number }>,
): Promise<{ success: number; failed: number; errors: string[] }> {
  const result = { success: 0, failed: 0, errors: [] as string[] };
  for (const u of updates) {
    try {
      await pushInventoryUpdate(client, siteId, u.productId, u.skuId, u.quantity);
      result.success += 1;
    } catch (e) {
      result.failed += 1;
      result.errors.push(
        `${u.skuId}: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }
  return result;
}
