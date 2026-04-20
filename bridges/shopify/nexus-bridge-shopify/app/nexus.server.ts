/**
 * Nexus API client — server-side only.
 *
 * Responsibilities:
 *   1. Load the per-shop NexusBridge record from Prisma.
 *   2. Sign every outbound call with HMAC-SHA256 using
 *      `nexusBridgeSecret`.
 *   3. Retry with exponential backoff (3 attempts: 250ms, 750ms, 2250ms).
 *   4. Trip a simple in-memory circuit breaker after 5 consecutive
 *      failures for a shop → short-circuits subsequent calls for 60s.
 *
 * Important: this module is imported only from server-side files
 * (`*.server.ts`, action/loader functions). Never ship to the client.
 */
import crypto from "node:crypto";
import { prisma } from "./shopify.server";

type CircuitState = { failures: number; openedAt: number | null };
const circuits = new Map<string, CircuitState>();
const CIRCUIT_OPEN_MS = 60_000;
const CIRCUIT_FAILURE_THRESHOLD = 5;

export interface NexusRequest {
  shop: string;
  path: string;                       // absolute path starting with /
  method?: "POST" | "PUT" | "PATCH" | "DELETE" | "GET";
  body?: Record<string, unknown> | null;
  idempotencyKey?: string;            // e.g. `${topic}:${webhookId}`
  timeoutMs?: number;                 // default 8000
}

export interface NexusResponse<T = unknown> {
  ok: boolean;
  status: number;
  data: T | null;
  error?: string;
}

/**
 * HMAC-sign a request per the Nexus bridge spec.
 *   base = `${timestamp}.${bodyString}`
 *   signature = base64( HMAC-SHA256(bridge_secret, base) )
 */
export function signNexusRequest(
  bridgeSecret: string,
  timestampMs: number,
  body: string,
): string {
  const hmac = crypto.createHmac("sha256", bridgeSecret);
  hmac.update(`${timestampMs}.${body}`);
  return hmac.digest("base64");
}

function circuitFor(shop: string): CircuitState {
  let c = circuits.get(shop);
  if (!c) {
    c = { failures: 0, openedAt: null };
    circuits.set(shop, c);
  }
  return c;
}

function circuitOpen(shop: string): boolean {
  const c = circuitFor(shop);
  if (c.openedAt === null) return false;
  if (Date.now() - c.openedAt < CIRCUIT_OPEN_MS) return true;
  // half-open — clear
  c.openedAt = null;
  c.failures = 0;
  return false;
}

function markFailure(shop: string): void {
  const c = circuitFor(shop);
  c.failures += 1;
  if (c.failures >= CIRCUIT_FAILURE_THRESHOLD) {
    c.openedAt = Date.now();
  }
}

function markSuccess(shop: string): void {
  const c = circuitFor(shop);
  c.failures = 0;
  c.openedAt = null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Send a signed, retried request to Nexus on behalf of a given shop.
 */
export async function postToNexus<T = unknown>(
  req: NexusRequest,
): Promise<NexusResponse<T>> {
  if (circuitOpen(req.shop)) {
    return { ok: false, status: 0, data: null, error: "circuit_open" };
  }

  const bridge = await prisma.nexusBridge.findUnique({
    where: { shop: req.shop },
  });
  if (!bridge) {
    return { ok: false, status: 0, data: null, error: "bridge_not_registered" };
  }
  if (bridge.uninstalledAt) {
    return { ok: false, status: 0, data: null, error: "bridge_uninstalled" };
  }

  const method = req.method ?? "POST";
  const url = `${bridge.nexusApiBase.replace(/\/$/, "")}${req.path}`;
  const bodyString = req.body == null ? "" : JSON.stringify(req.body);
  const timeoutMs = req.timeoutMs ?? 8000;

  const attempts = [250, 750, 2250]; // ms — 3 retries
  let lastError = "unknown";
  let lastStatus = 0;

  for (let i = 0; i <= attempts.length; i += 1) {
    const timestamp = Date.now();
    const signature = signNexusRequest(
      bridge.nexusBridgeSecret,
      timestamp,
      bodyString,
    );

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const resp = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          "X-Nexus-Bridge-Id": bridge.nexusInstallationId,
          "X-Nexus-Tenant-Id": bridge.nexusTenantId ?? "",
          "X-Nexus-Timestamp": String(timestamp),
          "X-Nexus-Signature": signature,
          "X-Nexus-Source": "shopify",
          "X-Nexus-Shop-Domain": bridge.shop,
          "X-Nexus-Idempotency":
            req.idempotencyKey ?? `${method}:${req.path}:${timestamp}`,
        },
        body: method === "GET" ? undefined : bodyString,
        signal: controller.signal,
      });
      clearTimeout(timer);
      lastStatus = resp.status;
      const text = await resp.text();
      const data = text ? safeJson<T>(text) : null;
      if (resp.ok) {
        markSuccess(req.shop);
        return { ok: true, status: resp.status, data };
      }
      // 4xx — don't retry, client error
      if (resp.status >= 400 && resp.status < 500 && resp.status !== 429) {
        markFailure(req.shop);
        return {
          ok: false,
          status: resp.status,
          data,
          error: `http_${resp.status}`,
        };
      }
      lastError = `http_${resp.status}`;
    } catch (err: unknown) {
      clearTimeout(timer);
      lastError = err instanceof Error ? err.message : "fetch_failed";
    }

    if (i < attempts.length) {
      await sleep(attempts[i] ?? 1000);
    }
  }

  markFailure(req.shop);
  return { ok: false, status: lastStatus, data: null, error: lastError };
}

function safeJson<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/**
 * Verify an inbound HMAC signature from Nexus (api.nexus-events route).
 * Uses the per-installation `nexusWebhookSecret`.
 */
export function verifyNexusSignature(
  webhookSecret: string,
  timestampHeader: string,
  signatureHeader: string,
  rawBody: string,
  skewToleranceMs = 5 * 60 * 1000,
): boolean {
  const timestamp = Number(timestampHeader);
  if (!Number.isFinite(timestamp)) return false;
  if (Math.abs(Date.now() - timestamp) > skewToleranceMs) return false;
  const expected = signNexusRequest(webhookSecret, timestamp, rawBody);
  try {
    return crypto.timingSafeEqual(
      Buffer.from(expected, "base64"),
      Buffer.from(signatureHeader, "base64"),
    );
  } catch {
    return false;
  }
}

/**
 * Convenience wrapper for the most common call — forwarding a webhook
 * event to Nexus.
 */
export async function forwardWebhookToNexus(params: {
  shop: string;
  nexusEventType: string;
  topic: string;
  webhookId: string;
  payload: unknown;
}): Promise<NexusResponse> {
  return postToNexus({
    shop: params.shop,
    path: `${process.env.NEXUS_BRIDGE_EVENTS_PATH ?? "/api/v1/bridges/events/"}`,
    body: {
      nexus_event_type: params.nexusEventType,
      source: "shopify",
      shop_domain: params.shop,
      shopify_topic: params.topic,
      shopify_webhook_id: params.webhookId,
      occurred_at: new Date().toISOString(),
      payload: params.payload,
    },
    idempotencyKey: `${params.topic}:${params.webhookId}`,
  });
}
