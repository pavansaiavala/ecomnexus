/**
 * Shopify Carrier Service callback — real-time shipping rates via Nexus.
 *
 * Spec A.5. Registered in auth.callback.tsx during install. Shopify posts
 * the cart + origin/destination addresses here; we forward to Nexus's
 * rate-shopping endpoint and transform the response into Shopify's
 * expected `{rates: [...]}` shape.
 *
 * Latency budget: Shopify times out after 10s. We use 1.5s timeout on
 * the Nexus call and fall back to an empty rates array (Shopify will
 * then use the merchant's configured static rates).
 */
import type { ActionFunctionArgs } from "@remix-run/node";
import { prisma } from "../shopify.server";
import { postToNexus } from "../nexus.server";

interface ShopifyCarrierRequest {
  rate: {
    origin: {
      country: string;
      postal_code: string;
      province: string;
      city: string;
      name: string;
      address1: string;
      address2: string | null;
      address3: string | null;
      phone: string | null;
      fax: string | null;
      email: string | null;
      address_type: string | null;
      company_name: string | null;
    };
    destination: {
      country: string;
      postal_code: string;
      province: string;
      city: string;
      name: string;
      address1: string;
      address2: string | null;
      address3: string | null;
      phone: string | null;
      fax: string | null;
      email: string | null;
      address_type: string | null;
      company_name: string | null;
    };
    items: Array<{
      name: string;
      sku: string;
      quantity: number;
      grams: number;
      price: number;            // price in cents/paise
      vendor: string;
      requires_shipping: boolean;
      taxable: boolean;
      fulfillment_service: string;
      properties: Record<string, unknown> | null;
      product_id: number;
      variant_id: number;
    }>;
    currency: string;
    locale: string;
  };
}

interface ShopifyCarrierResponse {
  rates: Array<{
    service_name: string;
    service_code: string;
    total_price: string;   // string, in cents/paise
    description: string;
    currency: string;
    min_delivery_date?: string;
    max_delivery_date?: string;
  }>;
}

interface NexusRateResponse {
  rates: Array<{
    display_name: string;
    carrier: string;
    service_type: string;
    amount_paise: number;
    estimated_days: number;
    min_eta_iso?: string;
    max_eta_iso?: string;
  }>;
}

export const action = async ({ request }: ActionFunctionArgs) => {
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  const body = (await request.json()) as ShopifyCarrierRequest;
  const shopHeader = request.headers.get("X-Shopify-Shop-Domain");

  if (!shopHeader) {
    return new Response(JSON.stringify({ rates: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  const bridge = await prisma.nexusBridge.findUnique({
    where: { shop: shopHeader },
  });
  if (!bridge || bridge.uninstalledAt) {
    return new Response(JSON.stringify({ rates: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  const totalGrams = body.rate.items.reduce(
    (sum, i) => sum + i.grams * i.quantity,
    0,
  );
  const totalValuePaise = body.rate.items.reduce(
    (sum, i) => sum + i.price * i.quantity,
    0,
  );

  const resp = await postToNexus<NexusRateResponse>({
    shop: shopHeader,
    path: process.env.NEXUS_SHIPPING_CALC_PATH ?? "/api/v1/bridges/shipping/calculate/",
    method: "POST",
    timeoutMs: 1500,
    body: {
      pickup: {
        country: body.rate.origin.country,
        postal_code: body.rate.origin.postal_code,
        province: body.rate.origin.province,
        city: body.rate.origin.city,
      },
      drop: {
        country: body.rate.destination.country,
        postal_code: body.rate.destination.postal_code,
        province: body.rate.destination.province,
        city: body.rate.destination.city,
      },
      weight_grams: totalGrams,
      value_paise: totalValuePaise,
      currency: body.rate.currency,
      items: body.rate.items.map((i) => ({
        sku: i.sku,
        quantity: i.quantity,
        grams: i.grams,
        price_paise: i.price,
        product_id: i.product_id,
        variant_id: i.variant_id,
      })),
    },
  });

  const shopifyResponse: ShopifyCarrierResponse = { rates: [] };
  if (resp.ok && resp.data) {
    shopifyResponse.rates = resp.data.rates.map((r) => ({
      service_name: r.display_name,
      service_code: `nexus_${r.carrier}_${r.service_type}`.toLowerCase(),
      total_price: String(r.amount_paise),
      currency: body.rate.currency,
      description: `${r.estimated_days} day delivery`,
      ...(r.min_eta_iso ? { min_delivery_date: r.min_eta_iso } : {}),
      ...(r.max_eta_iso ? { max_delivery_date: r.max_eta_iso } : {}),
    }));
  }

  return new Response(JSON.stringify(shopifyResponse), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
};
