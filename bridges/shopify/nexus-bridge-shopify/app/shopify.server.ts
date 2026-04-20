/**
 * Shopify app bootstrap.
 *
 * Single source of truth for the app's configuration: API key/secret,
 * scopes, webhook subscription topics, and the Prisma-backed session
 * storage. Every route imports `authenticate`, `login`, `shopify`, etc.
 * from this module.
 */
import "@shopify/shopify-app-remix/adapters/node";
import {
  ApiVersion,
  AppDistribution,
  DeliveryMethod,
  shopifyApp,
} from "@shopify/shopify-app-remix/server";
import { PrismaSessionStorage } from "@shopify/shopify-app-session-storage-prisma";
import { PrismaClient } from "@prisma/client";

export const prisma = new PrismaClient();

const REQUIRED_SCOPES = [
  "read_products",
  "write_products",
  "read_orders",
  "write_orders",
  "read_customers",
  "write_customers",
  "read_inventory",
  "write_inventory",
  "read_fulfillments",
  "write_fulfillments",
  "read_draft_orders",
  "write_draft_orders",
  "read_returns",
  "write_returns",
  "read_checkouts",
];

const shopify = shopifyApp({
  apiKey: process.env.SHOPIFY_API_KEY,
  apiSecretKey: process.env.SHOPIFY_API_SECRET || "",
  apiVersion: ApiVersion.January25,
  scopes: (process.env.SCOPES || REQUIRED_SCOPES.join(",")).split(","),
  appUrl: process.env.APP_URL || "",
  authPathPrefix: "/auth",
  sessionStorage: new PrismaSessionStorage(prisma),
  distribution: AppDistribution.AppStore,
  isEmbeddedApp: true,
  future: {
    unstable_newEmbeddedAuthStrategy: true,
    removeRest: true,
  },
  webhooks: {
    APP_UNINSTALLED: {
      deliveryMethod: DeliveryMethod.Http,
      callbackUrl: "/webhooks/app/uninstalled",
    },
    APP_SCOPES_UPDATE: {
      deliveryMethod: DeliveryMethod.Http,
      callbackUrl: "/webhooks/app/scopes_update",
    },
    // Orders
    ORDERS_CREATE: { deliveryMethod: DeliveryMethod.Http, callbackUrl: "/webhooks/orders/create" },
    ORDERS_UPDATED: { deliveryMethod: DeliveryMethod.Http, callbackUrl: "/webhooks/orders/updated" },
    ORDERS_PAID: { deliveryMethod: DeliveryMethod.Http, callbackUrl: "/webhooks/orders/paid" },
    ORDERS_CANCELLED: { deliveryMethod: DeliveryMethod.Http, callbackUrl: "/webhooks/orders/cancelled" },
    ORDERS_FULFILLED: { deliveryMethod: DeliveryMethod.Http, callbackUrl: "/webhooks/orders/fulfilled" },
    ORDERS_EDITED: { deliveryMethod: DeliveryMethod.Http, callbackUrl: "/webhooks/orders/updated" },
    ORDERS_RISK_ASSESSMENT_CHANGED: {
      deliveryMethod: DeliveryMethod.Http,
      callbackUrl: "/webhooks/orders/updated",
    },
    // Refunds
    REFUNDS_CREATE: { deliveryMethod: DeliveryMethod.Http, callbackUrl: "/webhooks/refunds/create" },
    // Products
    PRODUCTS_CREATE: { deliveryMethod: DeliveryMethod.Http, callbackUrl: "/webhooks/products/create" },
    PRODUCTS_UPDATE: { deliveryMethod: DeliveryMethod.Http, callbackUrl: "/webhooks/products/update" },
    PRODUCTS_DELETE: { deliveryMethod: DeliveryMethod.Http, callbackUrl: "/webhooks/products/update" },
    // Inventory
    INVENTORY_LEVELS_UPDATE: {
      deliveryMethod: DeliveryMethod.Http,
      callbackUrl: "/webhooks/inventory_levels/update",
    },
    INVENTORY_ITEMS_UPDATE: {
      deliveryMethod: DeliveryMethod.Http,
      callbackUrl: "/webhooks/inventory_levels/update",
    },
    // Customers
    CUSTOMERS_CREATE: { deliveryMethod: DeliveryMethod.Http, callbackUrl: "/webhooks/customers/create" },
    CUSTOMERS_UPDATE: { deliveryMethod: DeliveryMethod.Http, callbackUrl: "/webhooks/customers/create" },
    // Fulfillments
    FULFILLMENTS_CREATE: {
      deliveryMethod: DeliveryMethod.Http,
      callbackUrl: "/webhooks/orders/fulfilled",
    },
    FULFILLMENTS_UPDATE: {
      deliveryMethod: DeliveryMethod.Http,
      callbackUrl: "/webhooks/orders/fulfilled",
    },
    // Cart / Checkout
    CARTS_UPDATE: { deliveryMethod: DeliveryMethod.Http, callbackUrl: "/webhooks/carts/update" },
    CARTS_CREATE: { deliveryMethod: DeliveryMethod.Http, callbackUrl: "/webhooks/carts/update" },
    CHECKOUTS_UPDATE: {
      deliveryMethod: DeliveryMethod.Http,
      callbackUrl: "/webhooks/checkouts/update",
    },
    CHECKOUTS_CREATE: {
      deliveryMethod: DeliveryMethod.Http,
      callbackUrl: "/webhooks/checkouts/update",
    },
    CHECKOUTS_DELETE: {
      deliveryMethod: DeliveryMethod.Http,
      callbackUrl: "/webhooks/checkouts/update",
    },
  },
  hooks: {
    afterAuth: async ({ session }) => {
      // Register webhooks programmatically (spec A.2.2 step 5).
      await shopify.registerWebhooks({ session });
      // The carrier service registration + Nexus /bridges/register call
      // happens in `auth.callback.tsx` so we can use the access token
      // to make both calls and persist the resulting credentials.
    },
  },
});

export default shopify;
export const apiVersion = ApiVersion.January25;
export const addDocumentResponseHeaders = shopify.addDocumentResponseHeaders;
export const authenticate = shopify.authenticate;
export const unauthenticated = shopify.unauthenticated;
export const login = shopify.login;
export const registerWebhooks = shopify.registerWebhooks;
export const sessionStorage = shopify.sessionStorage;
