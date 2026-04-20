/**
 * Dashboard — shows connection state, Nexus installation id, webhook
 * subscription health, last sync time, and the latest 20 webhook
 * events.
 *
 * This route is fully implemented end-to-end; it loads the current
 * NexusBridge row from Prisma and renders with Polaris.
 */
import type { LoaderFunctionArgs } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import {
  Badge,
  BlockStack,
  Card,
  DataTable,
  EmptyState,
  InlineStack,
  Layout,
  Page,
  Text,
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import { prisma } from "../shopify.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const bridge = await prisma.nexusBridge.findUnique({
    where: { shop: session.shop },
  });
  const events = bridge
    ? await prisma.webhookEventLog.findMany({
        where: { bridgeId: bridge.id },
        orderBy: { receivedAt: "desc" },
        take: 20,
      })
    : [];
  return { shop: session.shop, bridge, events };
};

export default function Dashboard() {
  const { shop, bridge, events } = useLoaderData<typeof loader>();
  const connected = !!bridge && !bridge.uninstalledAt;

  const rows = events.map((e) => [
    new Date(e.receivedAt).toLocaleString(),
    e.topic,
    statusBadge(e.status),
    `${e.payloadBytes}B`,
    e.error ?? "—",
  ]);

  return (
    <Page title="Nexus Bridge">
      <Layout>
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <InlineStack align="space-between">
                <Text as="h2" variant="headingMd">Connection</Text>
                {connected ? (
                  <Badge tone="success">Connected</Badge>
                ) : (
                  <Badge tone="warning">Not connected</Badge>
                )}
              </InlineStack>
              <Text as="p" variant="bodyMd">Shop: {shop}</Text>
              {bridge ? (
                <>
                  <Text as="p" variant="bodyMd">
                    Nexus installation: {bridge.nexusInstallationId}
                  </Text>
                  <Text as="p" variant="bodyMd">
                    Fraud gating: {bridge.fraudGatingEnabled ? "ON" : "OFF"} • Tracker: {bridge.trackerEnabled ? "ON" : "OFF"} • COD threshold: {bridge.codBlockScore}
                  </Text>
                  <Text as="p" variant="bodyMd">
                    Last sync: {bridge.lastSyncedAt ? new Date(bridge.lastSyncedAt).toLocaleString() : "never"}
                  </Text>
                </>
              ) : (
                <Text as="p" variant="bodyMd">
                  Finish onboarding via the Connect tab.
                </Text>
              )}
            </BlockStack>
          </Card>
        </Layout.Section>
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <Text as="h2" variant="headingMd">Recent webhook activity</Text>
              {rows.length === 0 ? (
                <EmptyState heading="No webhook events yet" image="">
                  <p>Place a test order to verify the bridge is live.</p>
                </EmptyState>
              ) : (
                <DataTable
                  columnContentTypes={["text", "text", "text", "numeric", "text"]}
                  headings={["Received", "Topic", "Status", "Payload", "Error"]}
                  rows={rows}
                />
              )}
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}

function statusBadge(status: string): string {
  switch (status) {
    case "FORWARDED": return "Forwarded";
    case "FAILED": return "Failed";
    case "DROPPED_LOOP": return "Skipped (echo)";
    default: return "Pending";
  }
}
