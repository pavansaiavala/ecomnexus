/**
 * app/uninstalled — the merchant uninstalled us.
 *
 * Required cleanup:
 *   1. Drop the Shopify session(s) from Prisma (Shopify Remix template
 *      default does this already if we return 200 from authenticate.webhook;
 *      we additionally clear the offline session explicitly for safety).
 *   2. Mark the NexusBridge row `uninstalledAt`.
 *   3. Fire-and-forget notify Nexus so they mark the installation
 *      UNINSTALLED (via unsigned platform-token call since we're tearing
 *      down the bridge credentials).
 */
import type { ActionFunctionArgs } from "@remix-run/node";
import { authenticate, prisma } from "../shopify.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, session } = await authenticate.webhook(request);

  if (session) {
    await prisma.session
      .deleteMany({ where: { shop } })
      .catch(() => undefined);
  }

  const bridge = await prisma.nexusBridge
    .update({
      where: { shop },
      data: { uninstalledAt: new Date() },
    })
    .catch(() => null);

  // Notify Nexus (best-effort — our credentials still work for a short
  // grace window, but we use platform auth here for reliability).
  if (bridge) {
    const url = `${process.env.NEXUS_API_BASE}/api/v1/bridges/${bridge.nexusInstallationId}/uninstall/`;
    fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.NEXUS_PLATFORM_TOKEN ?? ""}`,
      },
      body: JSON.stringify({ shop_domain: shop, uninstalled_at: new Date().toISOString() }),
    }).catch(() => undefined);
  }

  return new Response(null, { status: 200 });
};
