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
      // Wix stores cart data in localStorage under wixEcom
      const raw = localStorage.getItem("wixEcom") || "{}";
      const data = JSON.parse(raw);
      const items = data?.cart?.items || data?.items || [];
      return items.map((it: any) => ({
        sku: it.id || it.sku || it.productId,
        name: it.name || it.productName,
        quantity: it.quantity,
        price: it.price?.amount || it.price,
      }));
    } catch {
      return [];
    }
  }

  destroy(): void {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    if (this.idleTimer) clearTimeout(this.idleTimer);
  }
}
