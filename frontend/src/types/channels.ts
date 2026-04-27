/**
 * Channel Integration Types
 *
 * TypeScript interfaces matching the backend Pydantic schemas.
 * Keep in sync with apps/nexus_channels/schemas.py
 */

// ------------------------------------------------------------------
// Enums
// ------------------------------------------------------------------

export type ProductStatus = 'active' | 'inactive' | 'pending';

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'packed'
  | 'shipped'
  | 'delivered'
  | 'returned'
  | 'cancelled';

export type PaymentMethod = 'cod' | 'prepaid' | 'upi' | 'card' | 'netbanking' | 'wallet';

export type ChannelCode =
  | 'AMAZON_SELLER'
  | 'AMAZON_FBA'
  | 'SHOPIFY'
  | 'WOOCOMMERCE'
  | 'FLIPKART'
  | 'MEESHO'
  | 'MYNTRA'
  | 'JIOMART'
  | 'SNAPDEAL'
  | 'WIX'
  | 'WEBFLOW'
  | 'EBAY'
  | 'FACEBOOK'
  | 'INSTAGRAM'
  | 'WHATSAPP'
  | 'DUKAAN';

export type SyncType = 'product' | 'inventory' | 'price' | 'order' | 'fulfillment' | 'refund';

export type SyncStatus = 'pending' | 'running' | 'completed' | 'failed' | 'quarantined' | 'partial';

export type ConnectionStatus = 'ACTIVE' | 'PAUSED' | 'ERROR' | 'REAUTH_NEEDED';

export type PushType = 'INVENTORY' | 'PRICE' | 'FULFILLMENT' | 'REFUND' | 'CANCEL';

export type WebhookResult = 'SUCCESS' | 'FAILED' | 'DROPPED_DUPLICATE' | 'PENDING';

// ------------------------------------------------------------------
// Base
// ------------------------------------------------------------------

export interface Address {
  name: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
  country?: string;
  phone?: string;
  email?: string;
}

export interface ChannelCustomer {
  channel_customer_id: string;
  name: string;
  email?: string;
  phone?: string;
}

// ------------------------------------------------------------------
// Inventory
// ------------------------------------------------------------------

export interface WarehouseInventory {
  warehouse_id: string;
  qty_on_hand?: number;
  qty_reserved?: number;
  qty_incoming?: number;
  qty_available?: number;
}

// ------------------------------------------------------------------
// Product
// ------------------------------------------------------------------

export interface ChannelCategoryMapping {
  amazon?: string;
  flipkart?: string;
  myntra?: string;
  ebay?: string;
  shopify?: string;
  meesho?: string;
}

export interface SEO {
  title?: string;
  description?: string;
  keywords?: string[];
}

export interface UnifiedVariant {
  sku: string;
  attributes?: Record<string, any>;
  price_paise: number;
  compare_price_paise?: number;
  cost_price_paise?: number;
  weight_grams?: number;
  images?: string[];
  barcode?: string;
}

export interface Pricing {
  mrp_paise: number;
  cost_price_paise: number;
  channel_prices?: Record<string, number>;
}

export interface Compliance {
  hsn_code?: string;
  gst_rate?: number;
  fssai_license?: string;
  isbn?: string;
  ce_mark?: boolean;
}

export interface UnifiedProduct {
  id?: string;
  sku: string;
  name: string;
  description?: string;
  brand?: string;
  category?: Record<string, any>;
  category_mappings?: ChannelCategoryMapping;
  variants?: UnifiedVariant[];
  images?: string[];
  attributes?: Record<string, any>;
  seo?: SEO;
  pricing: Pricing;
  inventory?: Record<string, any>;
  compliance?: Compliance;
  channel_ids?: Record<string, string>;
  status?: ProductStatus;
  created_at?: string;
  updated_at?: string;
}

// ------------------------------------------------------------------
// Order
// ------------------------------------------------------------------

export interface UnifiedLineItem {
  product_id?: string;
  sku: string;
  name?: string;
  quantity: number;
  unit_price_paise: number;
  tax_paise?: number;
  discount_paise?: number;
  line_total_paise: number;
  hsn_code?: string;
}

export interface OrderTotals {
  subtotal_paise: number;
  tax_paise?: number;
  shipping_paise?: number;
  discount_paise?: number;
  total_paise: number;
}

export interface Shipping {
  method?: string;
  carrier?: string;
  tracking_number?: string;
  tracking_url?: string;
  estimated_delivery?: string;
  shipped_at?: string;
}

export interface Payment {
  method?: PaymentMethod;
  status?: string;
  transaction_id?: string;
  paid_at?: string;
}

export interface UnifiedOrder {
  id?: string;
  channel: string;
  channel_order_id: string;
  order_number?: string;
  status?: OrderStatus;
  customer: ChannelCustomer;
  line_items: UnifiedLineItem[];
  shipping_address: Address;
  billing_address: Address;
  totals: OrderTotals;
  shipping?: Shipping;
  payment?: Payment;
  channel_metadata?: Record<string, any>;
  raw_payload?: Record<string, any>;
  created_at?: string;
  updated_at?: string;
}

// ------------------------------------------------------------------
// Sync Job
// ------------------------------------------------------------------

export interface SyncJob {
  id: string;
  sync_type: string;
  channel_code?: string;
  status: SyncStatus;
  progress_pct: number;
  progress_label?: string;
  total_entities: number;
  processed_entities: number;
  failed_entities: number;
  entity_ids?: string[];
  errors_json?: Record<string, any>;
  started_at?: string;
  completed_at?: string;
  created_at: string;
}

// ------------------------------------------------------------------
// Channel Config
// ------------------------------------------------------------------

export interface ChannelConfig {
  channel_code: ChannelCode;
  enabled?: boolean;
  inventory_buffer?: number;
  max_qty_push?: number;
  price_sync_enabled?: boolean;
  commission_rate_pct?: number;
  markup_pct?: number;
  min_price_paise?: number;
  webhook_endpoint?: string;
  custom_fields?: Record<string, any>;
}

// ------------------------------------------------------------------
// API Response Types
// ------------------------------------------------------------------

export interface ChannelConnection {
  id: string;
  channel_code: ChannelCode;
  connection_name: string;
  config?: Record<string, any>;
  webhook_secret?: string;
  webhook_endpoint_url?: string;
  status: ConnectionStatus;
  health_status?: Record<string, any>;
  health_summary?: {
    status: string;
    last_check?: string;
    latency_ms?: number;
  };
  last_webhook_at?: string;
  last_sync_at?: string;
  created_at: string;
  updated_at: string;
}

export interface ChannelSKUMapping {
  id: string;
  connection_id: string;
  nexus_variant_id: string;
  channel_sku: string;
  channel_variant_id?: string;
  channel_listing_id?: string;
  channel_warehouse_code?: string;
  is_active: boolean;
  last_inventory_pushed_qty?: number;
  last_inventory_pushed_at?: string;
}

export interface ChannelWebhookLog {
  id: string;
  connection_id: string;
  event_type: string;
  channel_event_id?: string;
  signature_valid: boolean;
  processing_result: WebhookResult;
  processing_error?: string;
  received_at: string;
  processed_at?: string;
}

export interface ChannelPushLog {
  id: string;
  connection_id: string;
  push_type: PushType;
  entity_id?: string;
  response_status?: number;
  success: boolean;
  attempt_count: number;
  error_message?: string;
  pushed_at: string;
}

export interface ChannelHealth {
  channel_code: ChannelCode;
  connection_id: string;
  connection_name: string;
  status: ConnectionStatus;
  healthy: boolean;
  last_check?: string;
  latency_ms?: number;
  error?: string;
}
