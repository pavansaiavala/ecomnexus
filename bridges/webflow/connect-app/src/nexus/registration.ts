/**
 * Initial bridge registration. Called from the OAuth callback once we have a
 * Webflow access token + site_id. Nexus returns the credentials we need to
 * (a) sign future outbound calls and (b) verify inbound calls from Nexus.
 */

import { getConfig } from "../config.js";
import { nexusClient } from "./client.js";

export interface RegistrationRequest {
  platform: "WEBFLOW";
  site_url: string;
  site_id: string;
  access_token: string;
  scopes: string[];
  capabilities: {
    order_sync: boolean;
    inventory_sync: boolean;
    product_sync: boolean;
    behavioral_tracking: "native" | "storefront-kit-only" | "none";
    cod_blocking: boolean;
    shipping_calc: boolean;
    cart_webhook: boolean;
    refund_events: boolean;
  };
}

export interface RegistrationResponse {
  installation_id: string;
  bridge_secret: string;
  webhook_secret: string;
  nexus_tenant_id: string;
}

export async function registerWithNexus(
  req: RegistrationRequest,
): Promise<RegistrationResponse> {
  const cfg = getConfig();
  // The very first call uses the global NEXUS_BRIDGE_CLIENT_SECRET pre-shared
  // key. Subsequent calls for this installation use bridge_secret returned
  // here.
  const client = nexusClient(cfg.NEXUS_BRIDGE_CLIENT_SECRET);
  return client.post<RegistrationResponse>("/api/v1/bridges/register/", req);
}
