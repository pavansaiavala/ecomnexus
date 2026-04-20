/**
 * Public config contract and internal event shapes.
 *
 * NexusConfig is the object merchants place on window.NEXUS_CONFIG before
 * loading the script. All URLs come from here — NONE are hardcoded in the
 * bundle.
 */

export interface NexusConfig {
  tenantId: string; // Nexus installation / tenant id
  siteId: string; // Webflow site id
  trackingKey: string; // Public key for the collect endpoint
  apiEndpoint: string; // e.g. https://api.ecomnexus.com
  /** Optional — path for event collection (defaults to /collect/v1/events) */
  collectPath?: string;
  /** Optional — override widget CDN for support chat (defaults to ecomnexus CDN) */
  supportWidgetUrl?: string;
  /** Optional — flush interval in ms (default 5000) */
  flushIntervalMs?: number;
  /** Optional — max events buffered before forced flush (default 20) */
  batchSize?: number;
  /** Optional — consent enforcement. If false, tracker respects a consent cookie */
  respectConsent?: boolean;
}

export interface NexusEvent {
  event_name: string;
  event_id: string;
  timestamp: number;
  session_id: string;
  visitor_id: string;
  url: string;
  referrer: string | null;
  page_title: string;
  data?: Record<string, unknown>;
}

export interface WebflowCartItem {
  productId?: string;
  variantId?: string;
  sku?: string;
  name?: string;
  quantity?: number;
  price?: { value: number; unit: string };
}

export interface WebflowCart {
  items: WebflowCartItem[];
  total?: { value: number; unit: string };
  itemCount?: number;
}
