/**
 * HMAC-signed HTTP client for outbound calls to Nexus.
 *
 * Every request carries:
 *   X-Nexus-Bridge-Id:       installation / client id
 *   X-Nexus-Timestamp:       epoch ms (replay window 5m server-side)
 *   X-Nexus-Signature:       hex(hmac_sha256(secret, `${ts}.${method}.${path}.${body}`))
 *
 * `secret` is the per-connection `nexusBridgeSecret` returned at registration
 * time. For the /bridges/register/ call itself we use the pre-shared
 * NEXUS_BRIDGE_CLIENT_SECRET from env.
 */

import { createHmac } from "node:crypto";
import { getConfig } from "../config.js";

export interface NexusClient {
  post<T = unknown>(path: string, body: unknown): Promise<T>;
  get<T = unknown>(path: string): Promise<T>;
}

export function nexusClient(secret: string, clientId?: string): NexusClient {
  const cfg = getConfig();
  const base = cfg.NEXUS_API_ENDPOINT.replace(/\/+$/, "");
  const bridgeId = clientId ?? cfg.NEXUS_BRIDGE_CLIENT_ID;

  async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const ts = Date.now().toString();
    const rawBody = body === undefined ? "" : JSON.stringify(body);
    const sig = createHmac("sha256", secret)
      .update(`${ts}.${method}.${path}.${rawBody}`)
      .digest("hex");

    const resp = await fetch(`${base}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "X-Nexus-Bridge-Id": bridgeId,
        "X-Nexus-Timestamp": ts,
        "X-Nexus-Signature": sig,
      },
      body: method === "POST" ? rawBody : undefined,
    });

    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(
        `Nexus ${method} ${path} -> ${resp.status}: ${text.slice(0, 400)}`,
      );
    }
    if (resp.status === 204) return undefined as unknown as T;
    const ct = resp.headers.get("content-type") ?? "";
    if (!ct.includes("application/json")) return undefined as unknown as T;
    return (await resp.json()) as T;
  }

  return {
    post: (p, b) => call("POST", p, b),
    get: (p) => call("GET", p),
  };
}
