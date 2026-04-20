/**
 * Nexus Storefront Kit — entry point.
 *
 * Loaded by a `<script async>` tag in the Webflow site footer. Boot sequence:
 *
 *   1. Validate window.NEXUS_CONFIG; bail gracefully if missing
 *   2. Start the behavioral tracker (page_view, product_view, scroll, etc.)
 *   3. Start the cart watcher (polls Webflow.commerce.cart, detects idle)
 *   4. Mount widgets declared via `[data-nexus-widget]` attributes
 *   5. Auto-inject support widget
 *
 * Rule: never block page rendering. All IO is fire-and-forget; all errors
 * are swallowed with a console.warn. We NEVER throw into merchant code.
 */

import { Tracker } from "./tracker.js";
import { CartWatcher } from "./cart-watcher.js";
import { mountTrackingWidgets } from "./tracking-page.js";
import { mountReturnWidgets } from "./return-form.js";
import { SupportWidget } from "./support-widget.js";
import type { NexusConfig } from "./types.js";

declare global {
  interface Window {
    NEXUS_CONFIG?: NexusConfig;
    NexusWebflow?: { version: string; tracker?: Tracker };
    Webflow?: Array<() => void> & {
      push: (cb: () => void) => void;
    };
  }
}

function boot(): void {
  const config = window.NEXUS_CONFIG;
  if (!config) {
    console.warn("[nexus] window.NEXUS_CONFIG missing; kit is inert");
    return;
  }
  if (!config.tenantId || !config.apiEndpoint) {
    console.warn("[nexus] NEXUS_CONFIG incomplete; kit is inert");
    return;
  }

  try {
    const tracker = new Tracker(config);
    tracker.start();

    const cartWatcher = new CartWatcher(tracker, config);
    cartWatcher.start();

    mountTrackingWidgets(config);
    mountReturnWidgets(config);

    SupportWidget.auto(config);

    window.NexusWebflow = { version: "__BUILD_VERSION__", tracker };
  } catch (e) {
    // NEVER surface errors into Webflow's runtime.
    console.warn("[nexus] boot failed:", e);
  }
}

// Wait for DOM ready (cheaper than DOMContentLoaded listener if already past)
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot, { once: true });
} else {
  boot();
}
