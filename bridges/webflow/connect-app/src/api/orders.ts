/**
 * Orders: pull for backfill + refund/update during reconciliation.
 */

import { WebflowClient } from "./webflow-client.js";

export interface WebflowOrder {
  orderId: string;
  status: string;
  createdOn: string;
  purchasedItems?: Array<{
    productId: string;
    variantId?: string;
    productName: string;
    count: number;
    price: { value: number; unit: string };
  }>;
  customerInfo?: {
    fullName?: string;
    email?: string;
  };
  customerPaid?: { value: number; unit: string };
  shippingAddress?: Record<string, unknown>;
  billingAddress?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export async function listOrders(
  client: WebflowClient,
  siteId: string,
  offset = 0,
  limit = 100,
): Promise<{ orders: WebflowOrder[]; pagination: { total: number; limit: number; offset: number } }> {
  return client.get(
    `/v2/sites/${siteId}/orders?limit=${limit}&offset=${offset}`,
  );
}

export async function getOrder(
  client: WebflowClient,
  siteId: string,
  orderId: string,
): Promise<WebflowOrder> {
  return client.get(`/v2/sites/${siteId}/orders/${orderId}`);
}
