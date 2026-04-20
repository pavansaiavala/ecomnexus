/**
 * Nexus Tracker — Shopify Web Pixel (sandboxed).
 *
 * Per spec A.3. Subscribes to all 13 Shopify Standard Events and posts
 * them to the Nexus tracking collect endpoint. `clientId` is the
 * visitor identifier Shopify hands us automatically.
 *
 * Constraints (sandbox):
 *   - No DOM access
 *   - No form inspection (no "typed vs pasted" detection)
 *   - No cookie writes
 *   - Privacy consent enforced by Shopify automatically
 */
import { register } from "@shopify/web-pixels-extension";

register(({ analytics, browser, init, settings }) => {
  const collectUrl = String(settings.collect_url ?? "");
  const trackingKey = String(settings.tracking_key ?? "");
  const tenantId = String(settings.tenant_id ?? "");

  if (!collectUrl || !trackingKey || !tenantId) {
    // Misconfigured — fail silently.
    return;
  }

  const EVENT_NAMES = [
    "page_viewed",
    "product_viewed",
    "collection_viewed",
    "search_submitted",
    "product_added_to_cart",
    "product_removed_from_cart",
    "cart_viewed",
    "checkout_started",
    "checkout_contact_info_submitted",
    "checkout_address_info_submitted",
    "checkout_shipping_info_submitted",
    "payment_info_submitted",
    "checkout_completed",
  ] as const;

  const send = (body: Record<string, unknown>, path = "") => {
    // `keepalive` lets the request survive page navigations.
    try {
      void browser.fetch(`${collectUrl}${path}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Nexus-Tracking-Key": trackingKey,
          "X-Nexus-Tenant": tenantId,
          "X-Nexus-Source": "shopify-web-pixel",
        },
        body: JSON.stringify(body),
        keepalive: true,
      });
    } catch {
      // Never block the storefront.
    }
  };

  // Main subscription loop — one subscription per standard event.
  EVENT_NAMES.forEach((eventName) => {
    analytics.subscribe(eventName, (event) => {
      const ctx = event.context ?? {};
      const doc = ctx.document ?? ({} as { location?: { href?: string }; referrer?: string; title?: string });
      const win = ctx.window ?? ({} as { innerWidth?: number; innerHeight?: number });

      send({
        event_name: event.name,
        event_id: event.id,
        timestamp: event.timestamp,
        client_id: event.clientId,
        seq: event.seq,
        url: doc.location?.href ?? "",
        referrer: doc.referrer ?? "",
        page_title: doc.title ?? "",
        viewport: {
          width: win.innerWidth ?? 0,
          height: win.innerHeight ?? 0,
        },
        data: event.data,
      });
    });
  });

  // Customer identify — fires once per session when we know who they are.
  const customer = init?.data?.customer;
  if (customer?.id) {
    send(
      {
        client_id: init?.data?.clientId,
        customer_id: customer.id,
        email: customer.email,
        phone: customer.phone,
        first_name: customer.firstName,
        last_name: customer.lastName,
        timestamp: Date.now(),
      },
      "/identify",
    );
  }
});
