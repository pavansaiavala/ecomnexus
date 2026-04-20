/**
 * Shopify Inventory → Nexus Inventory transformer.
 * Works for both `inventory_levels/update` and `inventory_items/update`.
 */

export interface NexusInventory {
  source: "shopify";
  inventory_item_id: string | null;
  location_id: string | null;
  available: number | null;
  incoming: number | null;
  committed: number | null;
  on_hand: number | null;
  updated_at: string | null;
  raw: Record<string, unknown>;
}

const asString = (v: unknown): string | null => (v == null ? null : String(v));
const asNumber = (v: unknown): number | null =>
  v == null || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null;

export function transformInventory(payload: Record<string, unknown>): NexusInventory {
  return {
    source: "shopify",
    inventory_item_id: asString(payload.inventory_item_id ?? payload.id),
    location_id: asString(payload.location_id),
    available: asNumber(payload.available),
    incoming: asNumber(payload.incoming),
    committed: asNumber(payload.committed),
    on_hand: asNumber(payload.on_hand),
    updated_at: asString(payload.updated_at),
    raw: payload,
  };
}
