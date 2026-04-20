# Extensions

Each subdirectory is an independent Shopify extension deployed via `shopify app deploy`. Summary:

| Handle | Type | Purpose | Implementation |
|---|---|---|---|
| `nexus-tracker` | Web Pixel | Subscribes to 13 Standard Events and posts to Nexus | Fully implemented |
| `nexus-fraud-banner` | Checkout UI | Polaris Banner nudge when fraud score ≥ 61 (Standard plans) | Fully implemented |
| `nexus-payment-customizer` | Shopify Function (JS) | Hides COD when fraud score ≥ threshold (Plus plans) | Fully implemented |
| `nexus-tracking-block` | Theme App Block | Loads Nexus order-tracking widget on order-status / custom page | Fully implemented |
| `nexus-support-widget` | Theme App Block | Floating Nexus support chat on every page | Fully implemented |
| `nexus-return-block` | Theme App Block | Return-request form on order-status / account page | Fully implemented |

All three App Blocks load the same `cdn.ecomnexus.com/widgets/v1/nexus-widget.min.js` bundle used by the WooCommerce plugin and Webflow Storefront Kit — single source of truth.
