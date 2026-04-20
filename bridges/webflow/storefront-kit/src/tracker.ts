/**
 * Behavioral tracker. Collects page_view, product_view, add_to_cart, scroll
 * depth, and session events. Batches up to N events or flushes on interval.
 *
 * Identity:
 *   visitor_id — first-party localStorage UUID, stable across visits
 *   session_id — localStorage UUID, rotates after 30min idle
 *
 * Limits:
 *   - Never reads form fields (no "typed vs pasted" detection — Webflow's
 *     storefront kit is a public-DOM JS, but we respect user privacy)
 *   - Never sets a third-party cookie
 *   - Respects a `nexus-consent=0` cookie when `respectConsent` is true
 */

import { postJson } from "./transport.js";
import {
  detectPageType,
  detectProduct,
  onAddToCart,
  onWebflowReady,
} from "./webflow-helpers.js";
import type { NexusConfig, NexusEvent } from "./types.js";

const VISITOR_KEY = "nexus.vid";
const SESSION_KEY = "nexus.sid";
const SESSION_EXPIRY_KEY = "nexus.sid.exp";
const SESSION_IDLE_MS = 30 * 60 * 1000;

export class Tracker {
  private readonly config: NexusConfig;
  private readonly buffer: NexusEvent[] = [];
  private readonly visitorId: string;
  private sessionId: string;
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private readonly batchSize: number;
  private readonly flushIntervalMs: number;
  private lastScrollDepth = 0;

  constructor(config: NexusConfig) {
    this.config = config;
    this.batchSize = config.batchSize ?? 20;
    this.flushIntervalMs = config.flushIntervalMs ?? 5000;
    this.visitorId = this.loadOrCreate(VISITOR_KEY);
    this.sessionId = this.loadOrRotateSession();
  }

  start(): void {
    if (!this.consentGranted()) {
      console.info("[nexus] tracking paused — consent not granted");
      return;
    }

    // 1. page_view
    this.track("page_view", {
      url: location.href,
      title: document.title,
      referrer: document.referrer || null,
      page_type: detectPageType(),
    });

    // 2. product_view auto-detect
    const product = detectProduct();
    if (product) {
      this.track("product_view", {
        product_id: product.product_id,
        name: product.name,
      });
    }

    // 3. add_to_cart via Webflow event
    onWebflowReady(() => {
      onAddToCart((detail) => {
        this.track("add_to_cart", detail);
      });
    });

    // 4. Scroll depth — throttled to once per 25% threshold.
    document.addEventListener("scroll", this.onScroll, { passive: true });

    // 5. Flush interval
    this.flushTimer = setInterval(() => this.flush(), this.flushIntervalMs);

    // 6. Final flush on unload (keepalive beats beforeunload races)
    window.addEventListener("pagehide", () => this.flush(true));
    window.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") this.flush(true);
    });
  }

  /** Public API — also reachable via window.NexusWebflow.tracker.track(...). */
  track(event_name: string, data: Record<string, unknown> = {}): void {
    if (!this.consentGranted()) return;
    this.refreshSession();

    const ev: NexusEvent = {
      event_name,
      event_id: this.uuid(),
      timestamp: Date.now(),
      session_id: this.sessionId,
      visitor_id: this.visitorId,
      url: location.href,
      referrer: document.referrer || null,
      page_title: document.title,
      data,
    };

    this.buffer.push(ev);
    if (this.buffer.length >= this.batchSize) {
      this.flush();
    }
  }

  private onScroll = (): void => {
    const doc = document.documentElement;
    const total = doc.scrollHeight - doc.clientHeight;
    if (total <= 0) return;
    const pct = Math.min(1, doc.scrollTop / total);
    const bucket = Math.floor(pct * 4) * 25; // 0, 25, 50, 75, 100
    if (bucket > this.lastScrollDepth) {
      this.lastScrollDepth = bucket;
      this.track("scroll_depth", { depth_pct: bucket });
    }
  };

  /**
   * Flush pending events to Nexus. Called on interval, on batch-size, on
   * page hide, on visibility hidden. `keepalive: true` means in-flight
   * requests survive navigation. Always no-throw.
   */
  private flush(isFinal = false): void {
    if (this.buffer.length === 0) return;
    const batch = this.buffer.splice(0, this.buffer.length);
    const url = `${this.config.apiEndpoint.replace(/\/+$/, "")}${
      this.config.collectPath ?? "/collect/v1/events"
    }`;
    void postJson({
      url,
      body: {
        tenant_id: this.config.tenantId,
        site_id: this.config.siteId,
        source: "webflow.storefront-kit",
        final: isFinal,
        events: batch,
      },
      headers: {
        "X-Nexus-Tracking-Key": this.config.trackingKey,
        "X-Nexus-Tenant": this.config.tenantId,
      },
    });
  }

  private consentGranted(): boolean {
    if (this.config.respectConsent === false) return true;
    const cookie = document.cookie
      .split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith("nexus-consent="));
    if (!cookie) return true; // default allow unless explicitly opted out
    return cookie.split("=")[1] !== "0";
  }

  private loadOrCreate(key: string): string {
    try {
      const existing = localStorage.getItem(key);
      if (existing) return existing;
      const id = this.uuid();
      localStorage.setItem(key, id);
      return id;
    } catch {
      // localStorage blocked (Safari private mode) — ephemeral id
      return this.uuid();
    }
  }

  private loadOrRotateSession(): string {
    try {
      const existing = localStorage.getItem(SESSION_KEY);
      const exp = Number.parseInt(localStorage.getItem(SESSION_EXPIRY_KEY) ?? "0", 10);
      if (existing && exp > Date.now()) {
        return existing;
      }
      const sid = this.uuid();
      localStorage.setItem(SESSION_KEY, sid);
      localStorage.setItem(SESSION_EXPIRY_KEY, String(Date.now() + SESSION_IDLE_MS));
      return sid;
    } catch {
      return this.uuid();
    }
  }

  private refreshSession(): void {
    try {
      localStorage.setItem(SESSION_EXPIRY_KEY, String(Date.now() + SESSION_IDLE_MS));
    } catch {
      /* ignore */
    }
  }

  private uuid(): string {
    // Prefer crypto.randomUUID when available; fallback to RFC4122-ish.
    const cr = window.crypto;
    if (cr && "randomUUID" in cr && typeof cr.randomUUID === "function") {
      return cr.randomUUID();
    }
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }
}
