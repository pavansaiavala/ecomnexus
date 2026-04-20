/**
 * Centralized configuration. All endpoints, secrets, and runtime flags come
 * from env vars. Nothing is hardcoded — so the same image runs against dev,
 * staging, and production by swapping env.
 */

import { z } from "zod";

const envSchema = z.object({
  // Server
  PORT: z.coerce.number().default(3000),
  APP_URL: z.string().url(), // Public URL of this connect-app (used as OAuth redirect base)
  NODE_ENV: z.enum(["development", "staging", "production"]).default("development"),

  // Database
  DATABASE_URL: z.string(),

  // Webflow OAuth
  WEBFLOW_CLIENT_ID: z.string(),
  WEBFLOW_CLIENT_SECRET: z.string(),
  WEBFLOW_OAUTH_BASE: z.string().url().default("https://webflow.com/oauth"),
  WEBFLOW_API_BASE: z.string().url().default("https://api.webflow.com"),

  // Nexus
  NEXUS_API_ENDPOINT: z.string().url(),
  NEXUS_BRIDGE_CLIENT_ID: z.string(),
  NEXUS_BRIDGE_CLIENT_SECRET: z.string(), // Pre-shared secret for /bridges/register/ call

  // Feature flags
  ENABLE_BACKFILL: z.coerce.boolean().default(true),
  BACKFILL_PAGE_SIZE: z.coerce.number().default(100),
  WEBHOOK_TIMESTAMP_TOLERANCE_MS: z.coerce.number().default(5 * 60 * 1000),
});

export type Config = z.infer<typeof envSchema>;

let cached: Config | null = null;

export function getConfig(): Config {
  if (cached) return cached;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join(", ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  cached = parsed.data;
  return cached;
}

export const WEBFLOW_WEBHOOK_TOPICS = [
  "ecomm_new_order",
  "ecomm_order_changed",
  "ecomm_inventory_changed",
  "collection_item_created",
] as const;

export type WebflowWebhookTopic = (typeof WEBFLOW_WEBHOOK_TOPICS)[number];

export const WEBFLOW_OAUTH_SCOPES = [
  "sites:read",
  "ecommerce:read",
  "ecommerce:write",
  "cms:read",
  "cms:write",
  "forms:read",
] as const;
