/**
 * Settings page — fraud thresholds, tracker toggle, widget config.
 *
 * Fully implemented — writes to the NexusBridge row.
 */
import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { useActionData, useLoaderData, useSubmit } from "@remix-run/react";
import {
  Banner,
  BlockStack,
  Button,
  Card,
  Checkbox,
  FormLayout,
  Layout,
  Page,
  Text,
  TextField,
} from "@shopify/polaris";
import { useState } from "react";
import { authenticate, prisma } from "../shopify.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const bridge = await prisma.nexusBridge.findUnique({
    where: { shop: session.shop },
  });
  return { bridge };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();
  const fraudGating = form.get("fraudGating") === "on";
  const tracker = form.get("tracker") === "on";
  const threshold = Number(form.get("threshold") ?? 61);

  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) {
    return { error: "Threshold must be 0–100" };
  }

  await prisma.nexusBridge.update({
    where: { shop: session.shop },
    data: {
      fraudGatingEnabled: fraudGating,
      trackerEnabled: tracker,
      codBlockScore: threshold,
    },
  });

  return { ok: true };
};

export default function Settings() {
  const { bridge } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const submit = useSubmit();
  const [fraudGating, setFraudGating] = useState(bridge?.fraudGatingEnabled ?? true);
  const [tracker, setTracker] = useState(bridge?.trackerEnabled ?? true);
  const [threshold, setThreshold] = useState(String(bridge?.codBlockScore ?? 61));

  const onSave = () => {
    const fd = new FormData();
    if (fraudGating) fd.set("fraudGating", "on");
    if (tracker) fd.set("tracker", "on");
    fd.set("threshold", threshold);
    submit(fd, { method: "post" });
  };

  return (
    <Page title="Settings" backAction={{ url: "/app", content: "Dashboard" }}>
      <Layout>
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <Text as="h2" variant="headingMd">Fraud gating</Text>
              <FormLayout>
                <Checkbox
                  label="Enable pre-order fraud scoring"
                  checked={fraudGating}
                  onChange={setFraudGating}
                  helpText="Required for COD blocking and checkout nudges."
                />
                <TextField
                  label="COD block threshold"
                  type="number"
                  min={0}
                  max={100}
                  autoComplete="off"
                  value={threshold}
                  onChange={setThreshold}
                  helpText="Scores ≥ this value hide COD (Shopify Plus) or show a nudge banner (Standard)."
                />
              </FormLayout>
            </BlockStack>
          </Card>
        </Layout.Section>
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <Text as="h2" variant="headingMd">Behavioral tracker</Text>
              <Checkbox
                label="Enable Web Pixel tracker"
                checked={tracker}
                onChange={setTracker}
                helpText="Sends 13 Shopify Standard Events to Nexus for risk scoring and abandoned cart signals."
              />
            </BlockStack>
          </Card>
        </Layout.Section>
        <Layout.Section>
          <Button variant="primary" onClick={onSave}>Save settings</Button>
          {actionData && "ok" in actionData && actionData.ok && (
            <Banner tone="success" title="Saved" />
          )}
          {actionData && "error" in actionData && (
            <Banner tone="critical">{actionData.error}</Banner>
          )}
        </Layout.Section>
      </Layout>
    </Page>
  );
}
