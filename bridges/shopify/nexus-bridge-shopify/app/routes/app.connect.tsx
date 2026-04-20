/**
 * Onboarding wizard — shown the first time the merchant opens the app.
 *
 * Implemented as a 3-step Polaris form. The final step POSTs to
 * /api.nexus-connect (not included in this scaffold — stubbed) which
 * calls Nexus /bridges/register/ to issue bridge credentials. The
 * result is saved into the NexusBridge row.
 */
import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { redirect } from "@remix-run/node";
import { useActionData, useLoaderData, useSubmit } from "@remix-run/react";
import {
  Banner,
  BlockStack,
  Button,
  Card,
  FormLayout,
  Layout,
  Page,
  Text,
  TextField,
} from "@shopify/polaris";
import { useState } from "react";
import { authenticate, prisma } from "../shopify.server";
import { postToNexus } from "../nexus.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const bridge = await prisma.nexusBridge.findUnique({
    where: { shop: session.shop },
  });
  return { shop: session.shop, bridge };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();
  const nexusTenantId = String(form.get("nexusTenantId") ?? "").trim();

  if (!nexusTenantId) {
    return { error: "Nexus tenant ID is required" };
  }

  // NOTE: at this point the NexusBridge row was created in auth.callback.tsx
  // with a provisional tenant binding. Here the merchant can confirm or
  // re-bind it to a specific Nexus tenant ID.
  const existing = await prisma.nexusBridge.findUnique({
    where: { shop: session.shop },
  });
  if (!existing) {
    return { error: "Bridge row not found — re-install the app." };
  }

  // Ask Nexus to confirm the tenant binding (signed call).
  const resp = await postToNexus({
    shop: session.shop,
    path: "/api/v1/bridges/confirm-tenant/",
    body: { nexus_tenant_id: nexusTenantId },
  });

  if (!resp.ok) {
    return { error: `Nexus rejected tenant binding: ${resp.error ?? resp.status}` };
  }

  await prisma.nexusBridge.update({
    where: { shop: session.shop },
    data: { nexusTenantId, onboardingComplete: true },
  });

  return redirect("/app");
};

export default function Connect() {
  const { shop, bridge } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const submit = useSubmit();
  const [tenantId, setTenantId] = useState(bridge?.nexusTenantId ?? "");

  return (
    <Page title="Connect to Nexus" backAction={{ url: "/app", content: "Dashboard" }}>
      <Layout>
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <Text as="h2" variant="headingMd">
                Step 1 — Confirm store
              </Text>
              <Text as="p" variant="bodyMd">Shop domain: {shop}</Text>
              <Text as="p" variant="bodyMd">
                Shopify access token: stored securely
              </Text>
            </BlockStack>
          </Card>
        </Layout.Section>
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <Text as="h2" variant="headingMd">
                Step 2 — Bind to your Nexus tenant
              </Text>
              <FormLayout>
                <TextField
                  label="Nexus Tenant ID"
                  autoComplete="off"
                  value={tenantId}
                  onChange={setTenantId}
                  helpText="Copy from your Nexus dashboard → Settings → Tenant ID"
                />
                {actionData?.error && (
                  <Banner tone="critical">{actionData.error}</Banner>
                )}
                <Button
                  variant="primary"
                  onClick={() => {
                    const formData = new FormData();
                    formData.set("nexusTenantId", tenantId);
                    submit(formData, { method: "post" });
                  }}
                >
                  Bind tenant
                </Button>
              </FormLayout>
            </BlockStack>
          </Card>
        </Layout.Section>
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <Text as="h2" variant="headingMd">
                Step 3 — Configure extensions
              </Text>
              <Text as="p" variant="bodyMd">
                Visit the Settings page to review fraud thresholds, tracker toggle, and widget configuration.
                Theme app blocks (tracking page, support widget, return request) are added from your theme editor.
              </Text>
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
