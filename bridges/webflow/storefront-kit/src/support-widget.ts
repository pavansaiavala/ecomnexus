/**
 * Support widget. Floating button bottom-right. On click we inject an iframe
 * pointed at the Nexus support widget CDN, so the chat UI is versioned
 * independently of this kit.
 *
 * We do NOT load the widget JS eagerly — only after user intent — to keep
 * the first-load footprint small.
 */

import type { NexusConfig } from "./types.js";

const WIDGET_URL_DEFAULT = "https://cdn.ecomnexus.com/widgets/support/v1/widget.js";

export class SupportWidget {
  static auto(config: NexusConfig): void {
    const btn = document.createElement("button");
    btn.setAttribute("aria-label", "Customer support");
    btn.setAttribute("data-nexus-support-toggle", "");
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" width="24" height="24" fill="#fff" aria-hidden="true"><path d="M12 2a9 9 0 0 0-9 9v6a3 3 0 0 0 3 3h2v-8H5v-1a7 7 0 0 1 14 0v1h-3v8h2a3 3 0 0 0 3-3v-6a9 9 0 0 0-9-9z"/></svg>';
    Object.assign(btn.style, {
      position: "fixed",
      right: "20px",
      bottom: "20px",
      width: "56px",
      height: "56px",
      borderRadius: "50%",
      background: "#146de4",
      border: "none",
      boxShadow: "0 4px 14px rgba(0,0,0,0.2)",
      cursor: "pointer",
      zIndex: "2147483600",
    } as CSSStyleDeclaration);

    btn.addEventListener("click", () => {
      SupportWidget.openIframe(config);
    });

    document.body.appendChild(btn);
  }

  private static openIframe(config: NexusConfig): void {
    const existing = document.querySelector<HTMLIFrameElement>(
      "iframe[data-nexus-support-iframe]",
    );
    if (existing) {
      existing.style.display =
        existing.style.display === "none" ? "block" : "none";
      return;
    }

    const widgetUrl = config.supportWidgetUrl ?? WIDGET_URL_DEFAULT;
    const iframe = document.createElement("iframe");
    iframe.setAttribute("data-nexus-support-iframe", "");
    iframe.setAttribute("title", "Customer support");
    iframe.setAttribute(
      "src",
      `${widgetUrl}?tenant=${encodeURIComponent(
        config.tenantId,
      )}&site=${encodeURIComponent(config.siteId)}`,
    );
    Object.assign(iframe.style, {
      position: "fixed",
      right: "20px",
      bottom: "90px",
      width: "380px",
      height: "560px",
      maxWidth: "calc(100vw - 40px)",
      maxHeight: "calc(100vh - 110px)",
      border: "0",
      borderRadius: "12px",
      boxShadow: "0 10px 30px rgba(0,0,0,0.25)",
      zIndex: "2147483599",
      background: "#fff",
    } as CSSStyleDeclaration);

    document.body.appendChild(iframe);
  }
}
