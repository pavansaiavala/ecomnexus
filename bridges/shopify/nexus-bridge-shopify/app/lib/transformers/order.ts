/**
 * Shopify Order → Nexus Order transformer.
 *
 * Shopify `orders/*` webhook payloads are voluminous. Nexus wants a
 * compact canonical shape focused on what its fulfillment + fraud
 * engines need. Fields not enumerated here pass through in `raw`.
 */

export interface NexusOrder {
  source: "shopify";
  source_id: string;                 // Shopify order id
  source_number: string | null;      // human "#1001"
  source_name: string | null;        // "#1001" variant
  currency: string;
  financial_status: string | null;
  fulfillment_status: string | null;
  risk_level: string | null;
  placed_at: string | null;
  updated_at: string | null;
  total_paise: number;
  subtotal_paise: number;
  discount_paise: number;
  shipping_paise: number;
  tax_paise: number;
  customer: {
    source_id: string | null;
    email: string | null;
    phone: string | null;
    first_name: string | null;
    last_name: string | null;
  } | null;
  shipping_address: Address | null;
  billing_address: Address | null;
  line_items: LineItem[];
  attributes: Record<string, string>;
  tags: string[];
  raw: Record<string, unknown>;
}

interface Address {
  name: string | null;
  phone: string | null;
  line1: string | null;
  line2: string | null;
  city: string | null;
  province: string | null;
  province_code: string | null;
  country: string | null;
  country_code: string | null;
  zip: string | null;
}

interface LineItem {
  source_id: string;
  product_id: string | null;
  variant_id: string | null;
  sku: string | null;
  name: string;
  quantity: number;
  price_paise: number;
  total_paise: number;
  grams: number | null;
  requires_shipping: boolean;
}

const toPaise = (amount: unknown): number => {
  if (amount == null) return 0;
  const num = typeof amount === "string" ? parseFloat(amount) : Number(amount);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
};

const asString = (v: unknown): string | null =>
  v == null ? null : String(v);

const mapAddress = (a: Record<string, unknown> | null | undefined): Address | null => {
  if (!a) return null;
  return {
    name: asString(a.name),
    phone: asString(a.phone),
    line1: asString(a.address1),
    line2: asString(a.address2),
    city: asString(a.city),
    province: asString(a.province),
    province_code: asString(a.province_code),
    country: asString(a.country),
    country_code: asString(a.country_code),
    zip: asString(a.zip),
  };
};

export function transformOrder(payload: Record<string, unknown>): NexusOrder {
  const rawLineItems = (payload.line_items ?? []) as Record<string, unknown>[];
  const lineItems: LineItem[] = rawLineItems.map((li) => ({
    source_id: String(li.id ?? ""),
    product_id: asString(li.product_id),
    variant_id: asString(li.variant_id),
    sku: asString(li.sku),
    name: String(li.name ?? li.title ?? ""),
    quantity: Number(li.quantity ?? 0),
    price_paise: toPaise(li.price),
    total_paise: toPaise(
      typeof li.price === "string" || typeof li.price === "number"
        ? Number(li.price) * Number(li.quantity ?? 1)
        : 0,
    ),
    grams: li.grams == null ? null : Number(li.grams),
    requires_shipping: Boolean(li.requires_shipping ?? true),
  }));

  const customerRaw = (payload.customer ?? null) as Record<string, unknown> | null;
  const customer = customerRaw
    ? {
        source_id: asString(customerRaw.id),
        email: asString(customerRaw.email ?? payload.email),
        phone: asString(customerRaw.phone ?? payload.phone),
        first_name: asString(customerRaw.first_name),
        last_name: asString(customerRaw.last_name),
      }
    : null;

  const attrs: Record<string, string> = {};
  const noteAttrs = (payload.note_attributes ?? []) as Array<{ name?: string; value?: string }>;
  noteAttrs.forEach((a) => {
    if (a?.name) attrs[a.name] = a.value ?? "";
  });

  const tagsRaw = payload.tags;
  const tags = typeof tagsRaw === "string"
    ? tagsRaw.split(",").map((t) => t.trim()).filter(Boolean)
    : Array.isArray(tagsRaw) ? tagsRaw.map(String) : [];

  return {
    source: "shopify",
    source_id: String(payload.id ?? ""),
    source_number: asString(payload.order_number ?? payload.number),
    source_name: asString(payload.name),
    currency: String(payload.currency ?? "INR"),
    financial_status: asString(payload.financial_status),
    fulfillment_status: asString(payload.fulfillment_status),
    risk_level: asString(payload.risk_level),
    placed_at: asString(payload.created_at ?? payload.processed_at),
    updated_at: asString(payload.updated_at),
    total_paise: toPaise(payload.total_price),
    subtotal_paise: toPaise(payload.subtotal_price),
    discount_paise: toPaise(payload.total_discounts),
    shipping_paise: toPaise(
      Array.isArray(payload.shipping_lines)
        ? (payload.shipping_lines as Array<Record<string, unknown>>).reduce(
            (sum, l) => sum + Number(l.price ?? 0),
            0,
          )
        : 0,
    ),
    tax_paise: toPaise(payload.total_tax),
    customer,
    shipping_address: mapAddress(payload.shipping_address as Record<string, unknown> | null),
    billing_address: mapAddress(payload.billing_address as Record<string, unknown> | null),
    line_items: lineItems,
    attributes: attrs,
    tags,
    raw: payload,
  };
}
