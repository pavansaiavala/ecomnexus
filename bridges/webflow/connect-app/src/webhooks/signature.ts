/**
 * Webflow webhook HMAC verification per spec B.3.2:
 *
 *   signature   = request.headers['x-webflow-signature']
 *   timestamp   = request.headers['x-webflow-timestamp']
 *   expected    = hmac_sha256(client_secret, `${timestamp}:${rawBody}`)
 *   constant_time_equal(signature, expected)
 *
 * We also reject payloads older than 5 minutes (configurable) to prevent
 * replay attacks against late-arriving or captured webhooks.
 *
 * CRITICAL: `rawBody` must be the unparsed, unmodified bytes exactly as
 * Webflow sent them. JSON.parse + JSON.stringify will re-serialize and break
 * the HMAC. The receiver reads `request.text()` once and passes it through.
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import { getConfig } from "../config.js";

export interface VerificationResult {
  ok: boolean;
  reason?:
    | "missing_signature"
    | "missing_timestamp"
    | "stale_timestamp"
    | "bad_signature";
}

export function verifyWebflowSignature(
  rawBody: string,
  signature: string | null,
  timestamp: string | null,
): VerificationResult {
  if (!signature) return { ok: false, reason: "missing_signature" };
  if (!timestamp) return { ok: false, reason: "missing_timestamp" };

  const cfg = getConfig();
  const tsNum = Number.parseInt(timestamp, 10);
  if (!Number.isFinite(tsNum)) {
    return { ok: false, reason: "missing_timestamp" };
  }

  const age = Math.abs(Date.now() - tsNum);
  if (age > cfg.WEBHOOK_TIMESTAMP_TOLERANCE_MS) {
    return { ok: false, reason: "stale_timestamp" };
  }

  const expected = createHmac("sha256", cfg.WEBFLOW_CLIENT_SECRET)
    .update(`${timestamp}:${rawBody}`)
    .digest("hex");

  // timingSafeEqual requires equal-length buffers; bail if mismatched instead
  // of throwing, so an attacker can't differentiate bad-length vs bad-hmac.
  const sigBuf = Buffer.from(signature, "hex");
  const expBuf = Buffer.from(expected, "hex");
  if (sigBuf.length !== expBuf.length) {
    return { ok: false, reason: "bad_signature" };
  }
  if (!timingSafeEqual(sigBuf, expBuf)) {
    return { ok: false, reason: "bad_signature" };
  }

  return { ok: true };
}
