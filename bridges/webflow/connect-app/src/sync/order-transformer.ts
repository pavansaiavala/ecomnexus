/**
 * Convert Webflow's order shape into Nexus's canonical order shape.
 *
 * Webflow's order JSON has historically shifted field names between API
 * versions; we defensively read from either snake_case or camelCase.
 *
 * Money: Webflow prices arrive as `{ value: number, unit: 'USD' }` where the
 * `value` is already in major units (e.g. 49.99 USD). Nexus wants paise /
 * cents (integer minor units). Convert by multiplying by 100 and rounding.
 */

export interface NexusOrderPayload {
  installation_id: string;
  site_id: string;
  external_order_id: string;
  status: string;
  placed_at: string;
  currency: string;
  total_minor: number;
  customer: {
    full_name: string | null;
    email: string | null;
  };
  line_items: Array<{
    product_id: string;
    variant_id: string | null;
    name: string;
    quantity: number;
    unit_price_minor: number;
  }>;
  shipping_address: Record<string, unknown> | null;
  billing_address: Record<string, unknown> | null;
  raw: Record<string, unknown>;
}

interface TransformContext {
  installationId: string;
  siteId: string;
}

export function transformOrder(
  raw: Record<string, unknown>,
  ctx: TransformContext,
): NexusOrderPayload {
  const orderId = String(raw.orderId ?? raw.order_id ?? raw.id ?? "");
  const status = String(raw.status ?? "pending");
  const placedAt = String(
    raw.createdOn ?? raw.created_on ?? raw.acceptedOn ?? new Date().toISOString(),
  );

  const paid = (raw.customerPaid ?? raw.customer_paid) as
    | { value?: number; unit?: string }
    | undefined;
  const currency = paid?.unit ?? "USD";
  const totalMinor = toMinor(paid?.value);

  const items =
    (raw.purchasedItems as Array<Record<string, unknown>> | undefined) ??
    (raw.purchased_items as Array<Record<string, unknown>> | undefined) ??
    [];

  const line_items = items.map((i) => {
    const price = (i.price ?? i.unit_price) as
      | { value?: number; unit?: string }
      | undefined;
    return {
      product_id: String(i.productId ?? i.product_id ?? ""),
      variant_id:
        (i.variantId as string | undefined) ??
        (i.variant_id as string | undefined) ??
        null,
      name: String(i.productName ?? i.product_name ?? i.name ?? ""),
      quantity: Number(i.count ?? i.quantity ?? 1),
      unit_price_minor: toMinor(price?.value),
    };
  });

  const customer = (raw.customerInfo ?? raw.customer_info) as
    | { fullName?: string; full_name?: string; email?: string }
    | undefined;

  return {
    installation_id: ctx.installationId,
    site_id: ctx.siteId,
    external_order_id: orderId,
    status,
    placed_at: placedAt,
    currency,
    total_minor: totalMinor,
    customer: {
      full_name: customer?.fullName ?? customer?.full_name ?? null,
      email: customer?.email ?? null,
    },
    line_items,
    shipping_address:
      (raw.shippingAddress as Record<string, unknown> | undefined) ??
      (raw.shipping_address as Record<string, unknown> | undefined) ??
      null,
    billing_address:
      (raw.billingAddress as Record<string, unknown> | undefined) ??
      (raw.billing_address as Record<string, unknown> | undefined) ??
      null,
    raw,
  };
}

function toMinor(major: number | undefined): number {
  if (typeof major !== "number" || !Number.isFinite(major)) return 0;
  return Math.round(major * 100);
}
