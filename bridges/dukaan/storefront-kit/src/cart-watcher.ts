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
      // Dukaan often exposes cart via window.__dukaan_data
      const dukaan = (window as any).__dukaan_data;
      if (dukaan?.cart?.items) {
        return dukaan.cart.items.map((it: any) => ({
          sku: it.variant_id || it.product_id || it.id,
          name: it.name || it.product_name,
          quantity: it.quantity,
          price: it.price || it.sale_price || it.mrp,
        }));
      }

      // Fallback to localStorage
      for (const key of ["dukaan_cart", "dukaan-store", "store_cart"]) {
        const raw = localStorage.getItem(key);
        if (raw) {
          const data = JSON.parse(raw);
          const items = data?.cart?.items || data?.items || [];
          if (Array.isArray(items) && items.length) {
            return items.map((it: any) => ({
              sku: it.variant_id || it.product_id || it.id,
              name: it.name || it.product_name,
              quantity: it.quantity,
              price: it.price || it.sale_price || it.mrp,
            }));
          }
        }
      }

      // DOM fallback
      const els = document.querySelectorAll("[data-cart-item], .cart-item, .dukaan-cart-item");
      if (els.length) {
        return Array.from(els).map((el) => ({
          sku: el.getAttribute("data-variant-id") || el.getAttribute("data-product-id") || "",
          name: el.querySelector(".product-name, .item-name")?.textContent || "",
          quantity: parseInt(el.querySelector(".quantity")?.textContent || "1", 10),
          price: parseFloat(el.querySelector(".price")?.textContent?.replace(/[^0-9.]/g, "") || "0"),
        }));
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
