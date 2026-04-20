/**
 * Thin wrapper around Webflow Data API v2. The `@webflow/webflow-api` SDK is
 * fine for CRUD but has no rate-limit awareness; Webflow returns 429s with
 * `x-ratelimit-remaining` / `x-ratelimit-limit` headers that we honor here
 * to avoid cascading failures during backfill.
 *
 * Strategy: token-bucket in memory, keyed per siteId. A 429 from Webflow
 * backs off exponentially up to 30s. For a multi-instance deployment this
 * should be upgraded to a Redis-backed limiter — flagged in README.
 */

import { getConfig } from "../config.js";

interface RateLimitState {
  remaining: number;
  resetAt: number;
}

const limits = new Map<string, RateLimitState>();

export class WebflowClient {
  private readonly base: string;

  constructor(private readonly accessToken: string) {
    this.base = getConfig().WEBFLOW_API_BASE;
  }

  async get<T>(path: string): Promise<T> {
    return this.request<T>("GET", path);
  }

  async post<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>("POST", path, body);
  }

  async patch<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>("PATCH", path, body);
  }

  async delete<T = unknown>(path: string): Promise<T> {
    return this.request<T>("DELETE", path);
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const url = `${this.base}${path}`;
    const tokenKey = this.accessToken.slice(-12);

    await this.waitForRateLimit(tokenKey);

    let attempt = 0;
    while (true) {
      attempt += 1;
      const resp = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });

      this.updateRateLimit(tokenKey, resp.headers);

      if (resp.status === 429 && attempt < 5) {
        const retryAfter = Number.parseInt(
          resp.headers.get("retry-after") ?? "1",
          10,
        );
        await delay(Math.min(30_000, retryAfter * 1000 * attempt));
        continue;
      }

      if (!resp.ok) {
        const text = await resp.text();
        throw new WebflowApiError(
          `Webflow API ${method} ${path} -> ${resp.status}`,
          resp.status,
          text,
        );
      }

      if (resp.status === 204) return undefined as unknown as T;
      const ct = resp.headers.get("content-type") ?? "";
      if (!ct.includes("application/json")) return undefined as unknown as T;
      return (await resp.json()) as T;
    }
  }

  private async waitForRateLimit(key: string): Promise<void> {
    const state = limits.get(key);
    if (!state) return;
    if (state.remaining > 2) return; // headroom; proceed
    const wait = Math.max(0, state.resetAt - Date.now());
    if (wait > 0) await delay(Math.min(wait, 5_000));
  }

  private updateRateLimit(key: string, headers: Headers): void {
    const remaining = Number.parseInt(
      headers.get("x-ratelimit-remaining") ?? "",
      10,
    );
    const reset = Number.parseInt(headers.get("x-ratelimit-reset") ?? "", 10);
    if (Number.isFinite(remaining) && Number.isFinite(reset)) {
      limits.set(key, { remaining, resetAt: reset * 1000 });
    }
  }
}

export class WebflowApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly body: string,
  ) {
    super(message);
    this.name = "WebflowApiError";
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
