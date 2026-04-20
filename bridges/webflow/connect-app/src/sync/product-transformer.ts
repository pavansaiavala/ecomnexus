/**
 * Convert Webflow product + SKUs into Nexus's product shape.
 */

import type { WebflowProduct } from "../api/products.js";

export interface NexusProduct {
  installation_id: string;
  site_id: string;
  external_product_id: string;
  name: string;
  slug: string;
  description: string | null;
  variants: Array<{
    external_variant_id: string;
    sku: string;
    name: string;
    price_minor: number;
    compare_at_minor: number | null;
    currency: string;
    quantity: number | null;
    tracked: boolean;
  }>;
  raw: Record<string, unknown>;
}

export function transformProduct(
  product: WebflowProduct,
  ctx: { installationId: string; siteId: string },
): NexusProduct {
  return {
    installation_id: ctx.installationId,
    site_id: ctx.siteId,
    external_product_id: product.id,
    name: product.fieldData.name,
    slug: product.fieldData.slug,
    description: (product.fieldData.description as string | undefined) ?? null,
    variants: (product.skus ?? []).map((sku) => {
      const price = sku.fieldData.price;
      const compare = sku.fieldData["compare-at-price"];
      return {
        external_variant_id: sku.id,
        sku: sku.fieldData.sku,
        name: sku.fieldData.name,
        price_minor: toMinor(price?.value),
        compare_at_minor: compare ? toMinor(compare.value) : null,
        currency: price?.unit ?? "USD",
        quantity:
          typeof sku.fieldData.quantity === "number"
            ? sku.fieldData.quantity
            : null,
        tracked: Boolean(sku.fieldData["track-inventory"]),
      };
    }),
    raw: product as unknown as Record<string, unknown>,
  };
}

function toMinor(major: number | undefined): number {
  if (typeof major !== "number" || !Number.isFinite(major)) return 0;
  return Math.round(major * 100);
}
