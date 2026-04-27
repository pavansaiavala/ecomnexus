import { postJson } from "./transport.js";
import type { NexusConfig } from "./types.js";

export interface TrackingEvent {
  event: string;
  payload: Record<string, unknown>;
  ts: number;
  url: string;
  referrer: string;
}

export class Tracker {
  private queue: TrackingEvent[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly flushInterval = 5000;

  constructor(private config: NexusConfig) {}

  start(): void {
    this.flushTimer = setInterval(() => this.flush(), this.flushInterval);
    this.track("page_view", {
      title: document.title,
      path: location.pathname + location.search,
    });
  }

  track(event: string, payload: Record<string, unknown> = {}): void {
    this.queue.push({
      event,
      payload,
      ts: Date.now(),
      url: location.href,
      referrer: document.referrer,
    });
    if (this.queue.length >= 10) {
      this.flush();
    }
  }

  async flush(): Promise<void> {
    if (!this.queue.length) return;
    const batch = this.queue.splice(0, this.queue.length);
    const endpoint = `${this.config.apiEndpoint}/bridges/tracking/collect/`;
    await postJson({
      url: endpoint,
      body: {
        tenant_id: this.config.tenantId,
        tracking_key: this.config.trackingKey,
        events: batch,
      },
    });
  }

  destroy(): void {
    if (this.flushTimer) clearInterval(this.flushTimer);
    this.flush();
  }
}
