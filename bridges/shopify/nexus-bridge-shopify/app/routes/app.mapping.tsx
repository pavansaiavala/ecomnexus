/**
 * SKU Mapping UI — Stubbed skeleton.
 *
 * Full implementation pulls mapping rows from Nexus (`GET
 * /api/v1/bridges/mapping/skus/`), joins them with Shopify variants via
 * GraphQL (`products -> variants -> sku`), and lets the merchant edit
 * the mapping. This scaffold renders the shell + load path so the route
 * and nav entry exist.
 */
import type { LoaderFunctionArgs } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import {
  Banner,
  BlockStack,
  Card,
  DataTable,
  Layout,
  Page,
  Text,
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import { postToNexus } from "../nexus.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);

  // Fetch first page of variants from Shopify (canonical SKUs).
  const resp = await admin.graphql(`#graphql
    query {
      productVariants(first: 50, sortKey: INVENTORY_QUANTITY, reverse: true) {
        edges {
          node {
            id
            sku
            title
            product { id title }
          }
        }
      }
    }`);
  const body = (await resp.json()) as {
    data?: { productVariants?: { edges: Array<{ node: { id: string; sku: string | null; title: string; product: { title: string } } }> } };
  };
  const shopifyVariants = body.data?.productVariants?.edges?.map((e) => e.node) ?? [];

  // Fetch Nexus-side mapping for this shop (stub — replace once endpoint lives).
  const nexusMap = await postToNexus({
    shop: session.shop,
    path: "/api/v1/bridges/mapping/skus/",
    method: "GET",
  });

  const nexusSkus =
    nexusMap.ok && nexusMap.data
      ? ((nexusMap.data as { mappings?: Array<{ shopify_sku: string; nexus_sku: string }> }).mappings ?? [])
      : [];

  const byShopifySku = new Map(nexusSkus.map((m) => [m.shopify_sku, m.nexus_sku]));

  return {
    shop: session.shop,
    variants: shopifyVariants.map((v) => ({
      sku: v.sku ?? "",
      title: `${v.product.title} — ${v.title}`,
      nexusSku: byShopifySku.get(v.sku ?? "") ?? null,
    })),
    nexusConnected: nexusMap.ok,
  };
};

export default function Mapping() {
  const { variants, nexusConnected } = useLoaderData<typeof loader>();
  return (
    <Page title="SKU Mapping" backAction={{ url: "/app", content: "Dashboard" }}>
      <Layout>
        {!nexusConnected && (
          <Layout.Section>
            <Banner tone="warning">
              Nexus API not reachable — mapping data will be stale.
            </Banner>
          </Layout.Section>
        )}
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <Text as="h2" variant="headingMd">
                Shopify SKUs ↔ Nexus SKUs
              </Text>
              <Text as="p" variant="bodyMd" tone="subdued">
                Edit mappings by clicking any row. Bulk CSV import is coming next release.
              </Text>
              <DataTable
                columnContentTypes={["text", "text", "text"]}
                headings={["Product — Variant", "Shopify SKU", "Nexus SKU"]}
                rows={variants.map((v) => [v.title, v.sku || "(no SKU)", v.nexusSku ?? "— unmapped —"])}
              />
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
