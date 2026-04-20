/// <reference types="@remix-run/node" />
/// <reference types="vite/client" />

declare namespace NodeJS {
  interface ProcessEnv {
    SHOPIFY_API_KEY: string;
    SHOPIFY_API_SECRET: string;
    SCOPES: string;
    APP_URL: string;
    NEXUS_API_BASE: string;
    NEXUS_PLATFORM_TOKEN: string;
    NEXUS_BRIDGE_REGISTER_PATH?: string;
    NEXUS_BRIDGE_EVENTS_PATH?: string;
    NEXUS_SHIPPING_CALC_PATH?: string;
    NEXUS_TRACKING_COLLECT_PATH?: string;
    DATABASE_URL: string;
    REDIS_URL: string;
  }
}
