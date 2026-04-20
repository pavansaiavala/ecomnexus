/**
 * Shopify Product → Nexus Product transformer.
 */

export interface NexusProduct {
  source: "shopify";
  source_id: string;
  handle: string | null;
  title: string;
  body_html: string | null;
  vendor: string | null;
  product_type: string | null;
  status: string | null;
  tags: string[];
  variants: NexusVariant[];
  images: { src: string; alt: string | null }[];
  updated_at: string | null;
  raw: Record<string, unknown>;
}

export interface NexusVariant {
  source_id: string;
  sku: string | null;
  barcode: string | null;
  title: string;
  price_paise: number;
  compare_at_price_paise: number;
  inventory_item_id: string | null;
  inventory_quantity: number | null;
  grams: number | null;
  requires_shipping: boolean;
  option1: string | null;
  option2: string | null;
  option3: string | null;
}

const toPaise = (v: unknown): number => {
  if (v == null) return 0;
  const n = typeof v === "string" ? parseFloat(v) : Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};

const asString = (v: unknown): string | null => (v == null ? null : String(v));

export function transformProduct(payload: Record<string, unknown>): NexusProduct {
  const variantsRaw = (payload.variants ?? []) as Array<Record<string, unknown>>;
  const imagesRaw = (payload.images ?? []) as Array<Record<string, unknown>>;
  const tagsRaw = payload.tags;

  const variants: NexusVariant[] = variantsRaw.map((v) => ({
    source_id: String(v.id ?? ""),
    sku: asString(v.sku),
    barcode: asString(v.barcode),
    title: String(v.title ?? ""),
    price_paise: toPaise(v.price),
    compare_at_price_paise: toPaise(v.compare_at_price),
    inventory_item_id: asString(v.inventory_item_id),
    inventory_quantity: v.inventory_quantity == null ? null : Number(v.inventory_quantity),
    grams: v.grams == null ? null : Number(v.grams),
    requires_shipping: Boolean(v.requires_shipping ?? true),
    option1: asString(v.option1),
    option2: asString(v.option2),
    option3: asString(v.option3),
  }));

  return {
    source: "shopify",
    source_id: String(payload.id ?? ""),
    handle: asString(payload.handle),
    title: String(payload.title ?? ""),
    body_html: asString(payload.body_html),
    vendor: asString(payload.vendor),
    product_type: asString(payload.product_type),
    status: asString(payload.status),
    tags: typeof tagsRaw === "string"
      ? tagsRaw.split(",").map((t) => t.trim()).filter(Boolean)
      : Array.isArray(tagsRaw) ? tagsRaw.map(String) : [],
    variants,
    images: imagesRaw.map((img) => ({
      src: String(img.src ?? ""),
      alt: asString(img.alt),
    })),
    updated_at: asString(payload.updated_at),
    raw: payload,
  };
}
