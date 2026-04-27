import type { Tracker } from "./tracker.js";
import type { NexusConfig } from "./types.js";

interface CartItem {
  sku?: string;
  name?: string;
  quantity?: number;
  price?: number;
}

export class CartWatcher {
  private lastCartJson = "";
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly idleMs = 30000;
  private readonly pollMs = 3000;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private tracker: Tracker, private config: NexusConfig) {}

  start(): void {
    this.poll();
  }

  private poll(): void {
    const cart = this.readCart();
    const cartJson = JSON.stringify(cart);
    if (cartJson !== this.lastCartJson && cart.length > 0) {
      this.tracker.track("cart_updated", { items: cart, item_count: cart.length });
      this.resetIdleTimer(cart);
    }
    this.lastCartJson = cartJson;
    this.pollTimer = setTimeout(() => this.poll(), this.pollMs);
  }

  private resetIdleTimer(cart: CartItem[]): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      this.tracker.track("cart_abandoned", { items: cart, item_count: cart.length });
    }, this.idleMs);
  }

  private readCart(): CartItem[] {
    try {
      // Try WooCommerce cart fragments
      if (typeof window.wc_cart_fragments_params !== "undefined") {
        const raw = localStorage.getItem("wc_cart_fragments") || "{}";
        const data = JSON.parse(raw);
        const div = document.createElement("div");
        div.innerHTML = data?.div || "";
        const items: CartItem[] = [];
        div.querySelectorAll(".cart_item").forEach((el) => {
          items.push({
            sku: el.querySelector(".product-sku")?.textContent || "",
            name: el.querySelector(".product-name")?.textContent || "",
            quantity: parseInt(el.querySelector(".product-quantity")?.textContent || "1", 10),
            price: parseFloat(el.querySelector(".product-price")?.textContent?.replace(/[^0-9.]/g, "") || "0"),
          });
        });
        if (items.length) return items;
      }

      // Fallback: scan DOM for common Hostinger cart selectors
      const selectors = [
        "[data-cart-item]",
        ".cart-item",
        ".hostinger-cart-item",
        ".mini-cart-item",
      ];
      for (const sel of selectors) {
        const els = document.querySelectorAll(sel);
        if (els.length) {
          return Array.from(els).map((el) => ({
            sku: el.getAttribute("data-sku") || el.querySelector("[data-sku]")?.getAttribute("data-sku") || "",
            name: el.querySelector(".product-name, .item-name, .title")?.textContent || "",
            quantity: parseInt(el.querySelector(".quantity, .qty")?.textContent || "1", 10),
            price: parseFloat(el.querySelector(".price, .amount")?.textContent?.replace(/[^0-9.]/g, "") || "0"),
          }));
        }
      }

      // Last resort: localStorage keys
      for (const key of Object.keys(localStorage)) {
        if (key.toLowerCase().includes("cart")) {
          const data = JSON.parse(localStorage.getItem(key) || "{}");
          const items = data?.items || data?.cart?.items || [];
          if (Array.isArray(items) && items.length) {
            return items.map((it: any) => ({
              sku: it.id || it.sku || it.product_id,
              name: it.name || it.product_name,
              quantity: it.quantity,
              price: it.price || it.amount,
            }));
          }
        }
      }
    } catch {
      // ignore
    }
    return [];
  }

  destroy(): void {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    if (this.idleTimer) clearTimeout(this.idleTimer);
  }
}
