/**
 * OAuth callback.
 *
 * After Shopify hands us the access token, this route:
 *   1. Registers the Carrier Service (so Shopify calls us for shipping rates).
 *   2. Creates a Nexus-side installation via POST /bridges/register/
 *      and stores the returned `installation_id`, `bridge_secret`,
 *      `webhook_secret` in the local NexusBridge record.
 *   3. Redirects the merchant into the onboarding wizard.
 *
 * Spec reference: A.2.2 OAuth Onboarding Flow, steps 4–8.
 */
import type { LoaderFunctionArgs } from "@remix-run/node";
import { redirect } from "@remix-run/node";
import { authenticate, prisma } from "../shopify.server";

interface NexusRegisterResponse {
  installation_id: string;
  tenant_id: string | null;
  bridge_secret: string;
  webhook_secret: string;
  api_base: string;
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);

  // 1) Fetch shop metadata (used for Nexus registration + plan-aware features).
  const shopResp = await admin.graphql(`#graphql
    query {
      shop {
        name
        email
        plan { displayName shopifyPlus partnerDevelopment }
        currencyCode
        ianaTimezone
        billingAddress { countryCodeV2 }
      }
    }`);
  const shopJson = (await shopResp.json()) as {
    data?: {
      shop?: {
        name: string;
        email: string;
        plan?: { displayName?: string; shopifyPlus?: boolean };
        currencyCode?: string;
        ianaTimezone?: string;
        billingAddress?: { countryCodeV2?: string };
      };
    };
  };
  const shopMeta = shopJson.data?.shop;

  // 2) Register Carrier Service — calls our /api/carrier-service for rates.
  let carrierServiceId: string | null = null;
  try {
    const carrierResp = await admin.graphql(
      `#graphql
       mutation CarrierServiceCreate($input: DeliveryCarrierServiceCreateInput!) {
         carrierServiceCreate(input: $input) {
           carrierService { id name callbackUrl active }
           userErrors { field message }
         }
       }`,
      {
        variables: {
          input: {
            name: "Nexus Smart Shipping",
            callbackUrl: `${process.env.APP_URL}/api/carrier-service`,
            supportsServiceDiscovery: true,
            active: true,
          },
        },
      },
    );
    const cj = (await carrierResp.json()) as {
      data?: { carrierServiceCreate?: { carrierService?: { id?: string } } };
    };
    carrierServiceId = cj.data?.carrierServiceCreate?.carrierService?.id ?? null;
  } catch {
    // Non-fatal — merchant can retry from Settings.
  }

  // 3) Register with Nexus — server-to-server, NOT signed yet because we
  //    don't have a bridge secret. Uses platform-level auth (bearer token
  //    from env) for this one-time registration call.
  const registerUrl = `${process.env.NEXUS_API_BASE}${process.env.NEXUS_BRIDGE_REGISTER_PATH ?? "/api/v1/bridges/register/"}`;
  const regResp = await fetch(registerUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.NEXUS_PLATFORM_TOKEN ?? ""}`,
    },
    body: JSON.stringify({
      source: "shopify",
      shop_domain: session.shop,
      shop_name: shopMeta?.name ?? null,
      shop_email: shopMeta?.email ?? null,
      shop_plan: shopMeta?.plan?.displayName ?? null,
      shop_is_plus: Boolean(shopMeta?.plan?.shopifyPlus),
      currency: shopMeta?.currencyCode ?? "INR",
      timezone: shopMeta?.ianaTimezone ?? null,
      country_code: shopMeta?.billingAddress?.countryCodeV2 ?? null,
      app_url: process.env.APP_URL,
    }),
  });

  if (!regResp.ok) {
    // Without Nexus credentials we can't do anything useful — stop here.
    throw new Response("Failed to register with Nexus", { status: 502 });
  }

  const reg = (await regResp.json()) as NexusRegisterResponse;

  // 4) Persist the NexusBridge row.
  await prisma.nexusBridge.upsert({
    where: { shop: session.shop },
    create: {
      shop: session.shop,
      accessToken: session.accessToken ?? "",
      scope: session.scope ?? "",
      nexusInstallationId: reg.installation_id,
      nexusTenantId: reg.tenant_id,
      nexusBridgeSecret: reg.bridge_secret,
      nexusWebhookSecret: reg.webhook_secret,
      nexusApiBase: reg.api_base ?? process.env.NEXUS_API_BASE ?? "",
      shopName: shopMeta?.name ?? null,
      shopPlan: shopMeta?.plan?.displayName ?? null,
      shopCurrency: shopMeta?.currencyCode ?? null,
      shopTimezone: shopMeta?.ianaTimezone ?? null,
      shopCountryCode: shopMeta?.billingAddress?.countryCodeV2 ?? null,
      carrierServiceId,
    },
    update: {
      accessToken: session.accessToken ?? "",
      scope: session.scope ?? "",
      nexusInstallationId: reg.installation_id,
      nexusBridgeSecret: reg.bridge_secret,
      nexusWebhookSecret: reg.webhook_secret,
      uninstalledAt: null,
      carrierServiceId: carrierServiceId ?? undefined,
    },
  });

  return redirect("/app/connect");
};
