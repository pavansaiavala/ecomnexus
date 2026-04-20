/**
 * Product pull/push. Used during backfill (pull all products into Nexus) and
 * during mapping (push product metadata / SKUs from Nexus into Webflow).
 */

import { WebflowClient } from "./webflow-client.js";

export interface WebflowProduct {
  id: string;
  lastUpdated?: string;
  createdOn?: string;
  fieldData: {
    name: string;
    slug: string;
    description?: string;
    "sku-properties"?: unknown;
    [key: string]: unknown;
  };
  skus?: WebflowSku[];
}

export interface WebflowSku {
  id: string;
  fieldData: {
    name: string;
    sku: string;
    price?: { value: number; unit: string };
    "compare-at-price"?: { value: number; unit: string };
    quantity?: number;
    "track-inventory"?: boolean;
    [key: string]: unknown;
  };
}

export async function listProducts(
  client: WebflowClient,
  siteId: string,
  offset = 0,
  limit = 100,
): Promise<{ items: WebflowProduct[]; pagination: { total: number; limit: number; offset: number } }> {
  return client.get(
    `/v2/sites/${siteId}/products?limit=${limit}&offset=${offset}`,
  );
}

export async function getProduct(
  client: WebflowClient,
  siteId: string,
  productId: string,
): Promise<WebflowProduct> {
  return client.get(`/v2/sites/${siteId}/products/${productId}`);
}
