/**
 * Cart watcher — browser-side cart-abandonment detection.
 *
 * Per spec B.4.2: Webflow emits no cart/checkout webhooks, so we poll the
 * in-page `Webflow.commerce.cart` every 5s, detect changes by hashing
 * `items`, push each change to Nexus, and reset a 30-minute idle timer.
 *
 * Known limitation: this only runs while the tab is open. If the customer
 * closes the tab, our idle timer dies with it. Nexus runs a parallel
 * server-side idle timer from last `cart_updated` event — documented in the
 * connect-app README as the compensating behavior.
 */

import { getWebflowCart, onWebflowReady } from "./webflow-helpers.js";
import type { Tracker } from "./tracker.js";
import type { NexusConfig, WebflowCart } from "./types.js";

const POLL_INTERVAL_MS = 5000;
const IDLE_THRESHOLD_MS = 30 * 60 * 1000;

export class CartWatcher {
  private readonly tracker: Tracker;
  private readonly config: NexusConfig;
  private lastHash = "";
  private pollHandle: ReturnType<typeof setInterval> | null = null;
  private idleHandle: ReturnType<typeof setTimeout> | null = null;

  constructor(tracker: Tracker, config: NexusConfig) {
    this.tracker = tracker;
    this.config = config;
  }

  start(): void {
    onWebflowReady(() => {
      this.pollHandle = setInterval(() => void this.check(), POLL_INTERVAL_MS);
      // Immediate first check — no need to wait 5s.
      void this.check();
    });
  }

  stop(): void {
    if (this.pollHandle) clearInterval(this.pollHandle);
    if (this.idleHandle) clearTimeout(this.idleHandle);
    this.pollHandle = null;
    this.idleHandle = null;
  }

  private async check(): Promise<void> {
    const cart = await getWebflowCart();
    if (!cart) return;

    const hash = this.hash(cart);
    if (hash === this.lastHash) return;

    this.lastHash = hash;
    if (cart.items.length > 0) {
      this.tracker.track("cart_updated", {
        site_id: this.config.siteId,
        item_count: cart.items.length,
        total: cart.total ?? null,
        items: cart.items.map((i) => ({
          product_id: i.productId ?? null,
          variant_id: i.variantId ?? null,
          sku: i.sku ?? null,
          quantity: i.quantity ?? 1,
          unit_price: i.price ?? null,
          name: i.name ?? null,
        })),
      });
      this.resetIdleTimer(cart);
    } else {
      // Cart emptied — cancel any pending abandonment signal.
      if (this.idleHandle) {
        clearTimeout(this.idleHandle);
        this.idleHandle = null;
      }
    }
  }

  private resetIdleTimer(cart: WebflowCart): void {
    if (this.idleHandle) clearTimeout(this.idleHandle);
    this.idleHandle = setTimeout(() => {
      this.tracker.track("cart_abandoned_browser_signal", {
        site_id: this.config.siteId,
        item_count: cart.items.length,
        total: cart.total ?? null,
        idle_ms: IDLE_THRESHOLD_MS,
      });
    }, IDLE_THRESHOLD_MS);
  }

  private hash(cart: WebflowCart): string {
    // Stable, cheap hash of item id + variant + quantity. Order matters
    // because Webflow may return a consistent order per session.
    return cart.items
      .map(
        (i) =>
          `${i.productId ?? ""}|${i.variantId ?? ""}|${i.sku ?? ""}|${i.quantity ?? 0}`,
      )
      .join("::");
  }
}
