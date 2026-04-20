/**
 * Step 1 of Webflow OAuth. Redirect merchant to Webflow's consent screen with
 * a fresh CSRF state token persisted in our DB so callback can verify it.
 */

import { randomBytes } from "node:crypto";
import type { Context } from "hono";
import { getConfig, WEBFLOW_OAUTH_SCOPES } from "../config.js";
import { prisma } from "../db.js";

export async function oauthStart(c: Context): Promise<Response> {
  const cfg = getConfig();

  // CSRF state — random opaque token, persisted with TTL semantics.
  const state = randomBytes(32).toString("hex");
  const redirectTo = c.req.query("redirect_to") ?? null;

  await prisma.oAuthState.create({
    data: { state, redirectTo },
  });

  const authorizeUrl = new URL(`${cfg.WEBFLOW_OAUTH_BASE}/authorize`);
  authorizeUrl.searchParams.set("client_id", cfg.WEBFLOW_CLIENT_ID);
  authorizeUrl.searchParams.set("response_type", "code");
  authorizeUrl.searchParams.set("scope", WEBFLOW_OAUTH_SCOPES.join(" "));
  authorizeUrl.searchParams.set("state", state);
  authorizeUrl.searchParams.set(
    "redirect_uri",
    `${cfg.APP_URL}/oauth/callback`,
  );

  return c.redirect(authorizeUrl.toString(), 302);
}
