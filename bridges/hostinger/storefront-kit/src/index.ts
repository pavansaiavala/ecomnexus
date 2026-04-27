import { Tracker } from "./tracker.js";
import { CartWatcher } from "./cart-watcher.js";
import { mountReturnWidgets } from "./return-form.js";
import { SupportWidget } from "./support-widget.js";
import type { NexusConfig } from "./types.js";

declare global {
  interface Window {
    NEXUS_CONFIG?: NexusConfig;
    NexusHostinger?: { version: string; tracker?: Tracker };
    wc_cart_fragments_params?: any;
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

    mountReturnWidgets(config);
    SupportWidget.auto(config);

    window.NexusHostinger = { version: "__BUILD_VERSION__", tracker };
  } catch (e) {
    console.warn("[nexus] boot failed:", e);
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot, { once: true });
} else {
  boot();
}
