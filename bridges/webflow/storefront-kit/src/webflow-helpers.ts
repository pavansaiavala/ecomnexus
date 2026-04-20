/**
 * Webflow-aware page/type detection + safe access to Webflow's commerce API.
 *
 * Webflow exposes `Webflow.commerce` at runtime on Ecommerce-enabled sites.
 * It's *semi-documented* and its exact method signatures have shifted across
 * Webflow versions. We access it defensively — wrap every call in try/catch,
 * treat absence as "no cart".
 */

import type { WebflowCart } from "./types.js";

interface WebflowCommerce {
  cart?: {
    get: () => WebflowCart | Promise<WebflowCart>;
  };
}

interface WebflowGlobal {
  commerce?: WebflowCommerce;
}

export function onWebflowReady(cb: () => void): void {
  const wf = window.Webflow;
  if (wf && typeof wf.push === "function") {
    wf.push(cb);
  } else {
    // Webflow JS not present (CMS-only site). Defer a tick to let any late-
    // loading polyfills settle, then invoke.
    setTimeout(cb, 0);
  }
}

export async function getWebflowCart(): Promise<WebflowCart | null> {
  try {
    const wf = (window as unknown as { Webflow?: WebflowGlobal }).Webflow;
    const cart = wf?.commerce?.cart;
    if (!cart || typeof cart.get !== "function") return null;
    const result = await Promise.resolve(cart.get());
    if (!result || !Array.isArray(result.items)) return null;
    return result;
  } catch {
    return null;
  }
}

export function detectPageType(): string {
  // Webflow sets page-level body classes for Ecommerce pages.
  const body = document.body;
  const classes = body.className || "";
  if (classes.includes("page-cart") || document.querySelector('[data-node-type="commerce-cart-container"]')) {
    return "cart";
  }
  if (classes.includes("page-checkout")) {
    return "checkout";
  }
  if (document.querySelector("[data-commerce-product-id]")) {
    return "product";
  }
  if (document.querySelector('[data-node-type="commerce-cart-open-link"]')) {
    // Any Ecomm-aware page
    return "listing";
  }
  return "other";
}

export function detectProduct(): { product_id: string; name: string | null } | null {
  const el = document.querySelector<HTMLElement>("[data-commerce-product-id]");
  if (!el) return null;
  const productId = el.getAttribute("data-commerce-product-id");
  if (!productId) return null;
  const name =
    el.querySelector("h1")?.textContent?.trim() ??
    document.querySelector("h1")?.textContent?.trim() ??
    null;
  return { product_id: productId, name };
}

/**
 * Subscribe to Webflow's `add-to-cart` DOM event. Webflow dispatches this on
 * the document (not window) after a successful cart addition. The payload
 * shape has varied; we read defensively.
 */
export function onAddToCart(
  handler: (detail: {
    productId: string;
    variantId?: string;
    quantity: number;
  }) => void,
): void {
  document.addEventListener("add-to-cart", (e: Event) => {
    const ce = e as CustomEvent<{ productId?: string; variantId?: string; quantity?: number }>;
    const detail = ce.detail ?? {};
    if (!detail.productId) return;
    handler({
      productId: detail.productId,
      variantId: detail.variantId,
      quantity: detail.quantity ?? 1,
    });
  });
}
