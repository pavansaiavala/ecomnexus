export type OrderStatus =
  | 'PENDING_PAYMENT'
  | 'CONFIRMED'
  | 'PROCESSING'
  | 'PACKED'
  | 'READY_FOR_PICKUP'
  | 'SHIPPED'
  | 'IN_LOGISTICS'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'ON_HOLD'
  | 'UNDER_REVIEW'
  | 'CANCELLED'
  | 'RTO_INITIATED'
  | 'RTO_IN_TRANSIT'
  | 'RTO_DELIVERED'
  | 'LOST_IN_TRANSIT';

export type UserRole =
  | 'OWNER'
  | 'SUPER_ADMIN'
  | 'OPS_MANAGER'
  | 'WAREHOUSE_OPERATOR'
  | 'CSR'
  | 'FINANCE_MANAGER'
  | 'MARKETING'
  | 'IT_ADMIN'
  | 'READ_ONLY';

export interface User {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  role: UserRole;
  is_active: boolean;
  avatar_url: string | null;
  phone: string | null;
  tenant: number;
  created_at: string;
  updated_at: string;
}

export interface Tenant {
  id: number;
  name: string;
  slug: string;
  domain: string | null;
  logo_url: string | null;
  currency: string;
  timezone: string;
  is_active: boolean;
}

export interface ProductCategory {
  id: number;
  name: string;
  slug: string;
  parent: number | null;
  description: string;
  image_url: string | null;
  is_active: boolean;
  children?: ProductCategory[];
  product_count?: number;
}

export interface ProductVariant {
  id: number;
  product: number;
  sku: string;
  name: string;
  price: number;
  compare_at_price: number | null;
  cost_price: number | null;
  weight: number | null;
  barcode: string | null;
  stock_quantity: number;
  low_stock_threshold: number;
  is_active: boolean;
  attributes: Record<string, string>;
  images: string[];
}

export interface Product {
  id: number;
  name: string;
  slug: string;
  description: string;
  category: ProductCategory | null;
  brand: string;
  hsn_code: string;
  tax_rate: number;
  is_active: boolean;
  featured_image: string | null;
  variants: ProductVariant[];
  created_at: string;
  updated_at: string;
}

export interface CustomerAddress {
  id: number;
  customer: number;
  label: string;
  name: string;
  phone: string;
  address_line_1: string;
  address_line_2: string;
  city: string;
  state: string;
  pincode: string;
  country: string;
  is_default: boolean;
}

export interface Customer {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  total_orders: number;
  total_spent: number;
  loyalty_points: number;
  tags: string[];
  addresses: CustomerAddress[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface OrderLineItem {
  id: number;
  order: number;
  variant: ProductVariant;
  product_name: string;
  variant_name: string;
  sku: string;
  quantity: number;
  unit_price: number;
  discount: number;
  tax: number;
  total: number;
}

export interface Order {
  id: number;
  order_number: string;
  channel: string;
  status: OrderStatus;
  customer: Customer;
  shipping_address: CustomerAddress;
  billing_address: CustomerAddress | null;
  line_items: OrderLineItem[];
  subtotal: number;
  discount_total: number;
  tax_total: number;
  shipping_charge: number;
  grand_total: number;
  payment_method: string;
  payment_status: string;
  notes: string;
  tags: string[];
  placed_at: string;
  confirmed_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
  // Additional fields for dashboard
  sla_ship_deadline?: string;
  sla_deliver_deadline?: string;
  is_cod?: boolean;
}

export interface Payment {
  id: number;
  order: number;
  order_number: string;
  method: string;
  gateway: string;
  transaction_id: string;
  amount: number;
  currency: string;
  status: string;
  paid_at: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface Refund {
  id: number;
  order: number;
  order_number: string;
  payment: number;
  amount: number;
  reason: string;
  status: string;
  refund_id: string;
  initiated_by: number;
  processed_at: string | null;
  created_at: string;
}

export interface Carrier {
  id: number;
  name: string;
  code: string;
  tracking_url_template: string;
  is_active: boolean;
  supported_services: string[];
}

export interface Shipment {
  id: number;
  order: number;
  order_number: string;
  carrier: Carrier;
  awb_number: string;
  status: string;
  weight: number;
  dimensions: { length: number; width: number; height: number } | null;
  shipping_label_url: string | null;
  estimated_delivery: string | null;
  delivered_at: string | null;
  tracking_events: { timestamp: string; status: string; location: string }[];
  created_at: string;
  updated_at: string;
}

export interface Manifest {
  id: number;
  manifest_number: string;
  carrier: Carrier;
  shipment_count: number;
  status: string;
  generated_at: string;
  pdf_url: string | null;
}

export interface Invoice {
  id: number;
  order: number;
  order_number: string;
  invoice_number: string;
  subtotal: number;
  tax_total: number;
  discount_total: number;
  grand_total: number;
  pdf_url: string | null;
  issued_at: string;
  created_at: string;
}

export interface Ticket {
  id: number;
  ticket_number: string;
  order: number | null;
  order_number: string | null;
  customer: Customer | null;
  category: string;
  subject: string;
  description: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  status: 'OPEN' | 'IN_PROGRESS' | 'AWAITING_CUSTOMER' | 'RESOLVED' | 'CLOSED';
  assigned_to: User | null;
  resolution: string | null;
  created_by: User;
  created_at: string;
  updated_at: string;
}

// Updated DashboardStats to match backend API response
export interface DashboardStats {
  today_order_count: number;
  today_revenue_rupees: number;
  ongoing_order_count: number;
  pending_dispatch_count: number;
  in_transit_count: number;
  high_risk_count: number;
  cod_pending_count: number;
}

export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface StockBucket {
  id: number;
  variant: number;
  sku: string;
  warehouse: string;
  available: number;
  reserved: number;
  damaged: number;
  in_transit: number;
  total: number;
}

export interface PlatformInventory {
  id: number;
  variant: number;
  sku: string;
  platform: string;
  synced_quantity: number;
  last_synced_at: string;
}

export interface InventoryTransaction {
  id: number;
  variant: number;
  sku: string;
  transaction_type: string;
  quantity: number;
  reference: string;
  notes: string;
  created_by: number;
  created_at: string;
}

export interface CODRemittance {
  id: number;
  carrier: string;
  amount: number;
  orders_count: number;
  status: string;
  remitted_at: string | null;
  created_at: string;
}

export interface NDR {
  id: number;
  shipment: number;
  awb_number: string;
  order_number: string;
  reason: string;
  attempts: number;
  status: string;
  action_taken: string | null;
  created_at: string;
  updated_at: string;
}

export interface TaxRule {
  id: number;
  name: string;
  hsn_code: string;
  rate: number;
  is_active: boolean;
}

export interface Reconciliation {
  id: number;
  platform: string;
  period_start: string;
  period_end: string;
  expected_amount: number;
  received_amount: number;
  difference: number;
  status: string;
  created_at: string;
}

export interface Settlement {
  id: number;
  platform: string;
  settlement_id: string;
  amount: number;
  orders_count: number;
  settled_at: string;
  created_at: string;
}

export interface Return {
  id: number;
  order: number;
  order_number: string;
  reason: string;
  status: string;
  items: { variant_sku: string; product_name: string; quantity: number }[];
  refund_amount: number;
  qc_status: string | null;
  created_at: string;
  updated_at: string;
}

export interface NotificationTemplate {
  id: number;
  name: string;
  channel: string;
  event: string;
  subject: string;
  body: string;
  is_active: boolean;
}

export interface NotificationLog {
  id: number;
  template: string;
  recipient: string;
  channel: string;
  status: string;
  sent_at: string;
}

export interface Campaign {
  id: number;
  name: string;
  type: string;
  status: string;
  audience_count: number;
  sent_count: number;
  opened_count: number;
  clicked_count: number;
  start_date: string;
  end_date: string | null;
  created_at: string;
}

export interface LoyaltyProgram {
  id: number;
  name: string;
  points_per_rupee: number;
  redemption_rate: number;
  is_active: boolean;
  members_count: number;
}

export interface AuditLog {
  id: number;
  user: number;
  user_email: string;
  action: string;
  resource_type: string;
  resource_id: number;
  changes: Record<string, unknown>;
  ip_address: string;
  timestamp: string;
}

export interface TenantSetting {
  id: number;
  key: string;
  value: string;
  category: string;
  description: string;
}

export interface ZeronTask {
  id: number;
  task_type: string;
  prompt: string;
  status: string;
  result: Record<string, unknown> | null;
  tokens_used: number;
  created_at: string;
  completed_at: string | null;
}

export interface ZeronUsage {
  total_tasks: number;
  total_tokens: number;
  tasks_today: number;
  tokens_today: number;
  monthly_limit: number;
  monthly_used: number;
}

// SLA Alert from backend
export interface SLAAlert {
  order_id: string;
  order_number: string;
  status: string;
  sla_ship_deadline: string;
  sla_deliver_deadline: string;
  time_remaining_minutes: number;
  breach_severity: 'CRITICAL' | 'HIGH' | 'MEDIUM';
}

export interface SLAAlertsResponse {
  alerts: SLAAlert[];
}

// Activity/Notification Item
export interface ActivityItem {
  id: string;
  text: string;
  highlight: string;
  time: string;
  color: string;
}

// Chart Data
export interface RevenueDataPoint {
  date: string;
  revenue: number;
  orders: number;
}

export interface ChannelBreakdown {
  channel: string;
  orders: number;
  revenue: number;
  percentage: number;
  color: string;
}

export interface Vendor {
  id: number;
  name: string;
  contact_name: string | null;
  email: string | null;
  phone: string | null;
  gstin: string | null;
  address: string | null;
  is_active: boolean;
  kyc_status: 'PENDING' | 'APPROVED' | 'REJECTED' | null;
  payment_terms: string | null;
  outstanding_payable: number;
  created_at: string;
  updated_at: string;
}

export interface PurchaseOrder {
  id: number;
  po_number: string;
  vendor: Vendor;
  status: 'DRAFT' | 'SENT' | 'PARTIAL' | 'RECEIVED' | 'CLOSED';
  total_amount: number;
  created_at: string;
  expected_delivery: string | null;
}

export interface VendorInvoice {
  id: number;
  vendor: Vendor;
  invoice_number: string;
  amount: number;
  status: 'PENDING' | 'MATCHED' | 'DISCREPANCY' | 'PAID';
  match_status: string | null;
  created_at: string;
}
export type OrderStatus =
  | 'PENDING_PAYMENT'
  | 'CONFIRMED'
  | 'PROCESSING'
  | 'PACKED'
  | 'READY_FOR_PICKUP'
  | 'SHIPPED'
  | 'IN_LOGISTICS'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'ON_HOLD'
  | 'UNDER_REVIEW'
  | 'CANCELLED'
  | 'RTO_INITIATED'
  | 'RTO_IN_TRANSIT'
  | 'RTO_DELIVERED'
  | 'LOST_IN_TRANSIT';

export type UserRole =
  | 'OWNER'
  | 'SUPER_ADMIN'
  | 'OPS_MANAGER'
  | 'WAREHOUSE_OPERATOR'
  | 'CSR'
  | 'FINANCE_MANAGER'
  | 'MARKETING'
  | 'IT_ADMIN'
  | 'READ_ONLY';

export interface User {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  role: UserRole;
  is_active: boolean;
  avatar_url: string | null;
  phone: string | null;
  tenant: number;
  created_at: string;
  updated_at: string;
}

export interface Tenant {
  id: number;
  name: string;
  slug: string;
  domain: string | null;
  logo_url: string | null;
  currency: string;
  timezone: string;
  is_active: boolean;
}

export interface ProductCategory {
  id: number;
  name: string;
  slug: string;
  parent: number | null;
  description: string;
  image_url: string | null;
  is_active: boolean;
  children?: ProductCategory[];
  product_count?: number;
}

export interface ProductVariant {
  id: number;
  product: number;
  sku: string;
  name: string;
  price: number;
  compare_at_price: number | null;
  cost_price: number | null;
  weight: number | null;
  barcode: string | null;
  stock_quantity: number;
  low_stock_threshold: number;
  is_active: boolean;
  attributes: Record<string, string>;
  images: string[];
}

export interface Product {
  id: number;
  name: string;
  slug: string;
  description: string;
  category: ProductCategory | null;
  brand: string;
  hsn_code: string;
  tax_rate: number;
  is_active: boolean;
  featured_image: string | null;
  variants: ProductVariant[];
  created_at: string;
  updated_at: string;
}

export interface CustomerAddress {
  id: number;
  customer: number;
  label: string;
  name: string;
  phone: string;
  address_line_1: string;
  address_line_2: string;
  city: string;
  state: string;
  pincode: string;
  country: string;
  is_default: boolean;
}

export interface Customer {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  total_orders: number;
  total_spent: number;
  loyalty_points: number;
  tags: string[];
  addresses: CustomerAddress[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface OrderLineItem {
  id: number;
  order: number;
  variant: ProductVariant;
  product_name: string;
  variant_name: string;
  sku: string;
  quantity: number;
  unit_price: number;
  discount: number;
  tax: number;
  total: number;
}

export interface Order {
  id: number;
  order_number: string;
  channel: string;
  status: OrderStatus;
  customer: Customer;
  shipping_address: CustomerAddress;
  billing_address: CustomerAddress | null;
  line_items: OrderLineItem[];
  subtotal: number;
  discount_total: number;
  tax_total: number;
  shipping_charge: number;
  grand_total: number;
  payment_method: string;
  payment_status: string;
  notes: string;
  tags: string[];
  placed_at: string;
  confirmed_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
  // Additional fields for dashboard
  sla_ship_deadline?: string;
  sla_deliver_deadline?: string;
  is_cod?: boolean;
}

export interface Payment {
  id: number;
  order: number;
  order_number: string;
  method: string;
  gateway: string;
  transaction_id: string;
  amount: number;
  currency: string;
  status: string;
  paid_at: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface Refund {
  id: number;
  order: number;
  order_number: string;
  payment: number;
  amount: number;
  reason: string;
  status: string;
  refund_id: string;
  initiated_by: number;
  processed_at: string | null;
  created_at: string;
}

export interface Carrier {
  id: number;
  name: string;
  code: string;
  tracking_url_template: string;
  is_active: boolean;
  supported_services: string[];
}

export interface Shipment {
  id: number;
  order: number;
  order_number: string;
  carrier: Carrier;
  awb_number: string;
  status: string;
  weight: number;
  dimensions: { length: number; width: number; height: number } | null;
  shipping_label_url: string | null;
  estimated_delivery: string | null;
  delivered_at: string | null;
  tracking_events: { timestamp: string; status: string; location: string }[];
  created_at: string;
  updated_at: string;
}

export interface Manifest {
  id: number;
  manifest_number: string;
  carrier: Carrier;
  shipment_count: number;
  status: string;
  generated_at: string;
  pdf_url: string | null;
}

export interface Invoice {
  id: number;
  order: number;
  order_number: string;
  invoice_number: string;
  subtotal: number;
  tax_total: number;
  discount_total: number;
  grand_total: number;
  pdf_url: string | null;
  issued_at: string;
  created_at: string;
}

export interface Ticket {
  id: number;
  ticket_number: string;
  order: number | null;
  order_number: string | null;
  customer: Customer | null;
  category: string;
  subject: string;
  description: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  status: 'OPEN' | 'IN_PROGRESS' | 'AWAITING_CUSTOMER' | 'RESOLVED' | 'CLOSED';
  assigned_to: User | null;
  resolution: string | null;
  created_by: User;
  created_at: string;
  updated_at: string;
}

// Updated DashboardStats to match backend API response
export interface DashboardStats {
  today_order_count: number;
  today_revenue_rupees: number;
  ongoing_order_count: number;
  pending_dispatch_count: number;
  in_transit_count: number;
  high_risk_count: number;
  cod_pending_count: number;
}

export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface StockBucket {
  id: number;
  variant: number;
  sku: string;
  warehouse: string;
  available: number;
  reserved: number;
  damaged: number;
  in_transit: number;
  total: number;
}

export interface PlatformInventory {
  id: number;
  variant: number;
  sku: string;
  platform: string;
  synced_quantity: number;
  last_synced_at: string;
}

export interface InventoryTransaction {
  id: number;
  variant: number;
  sku: string;
  transaction_type: string;
  quantity: number;
  reference: string;
  notes: string;
  created_by: number;
  created_at: string;
}

export interface CODRemittance {
  id: number;
  carrier: string;
  amount: number;
  orders_count: number;
  status: string;
  remitted_at: string | null;
  created_at: string;
}

export interface NDR {
  id: number;
  shipment: number;
  awb_number: string;
  order_number: string;
  reason: string;
  attempts: number;
  status: string;
  action_taken: string | null;
  created_at: string;
  updated_at: string;
}

export interface TaxRule {
  id: number;
  name: string;
  hsn_code: string;
  rate: number;
  is_active: boolean;
}

export interface Reconciliation {
  id: number;
  platform: string;
  period_start: string;
  period_end: string;
  expected_amount: number;
  received_amount: number;
  difference: number;
  status: string;
  created_at: string;
}

export interface Settlement {
  id: number;
  platform: string;
  settlement_id: string;
  amount: number;
  orders_count: number;
  settled_at: string;
  created_at: string;
}

export interface Return {
  id: number;
  order: number;
  order_number: string;
  reason: string;
  status: string;
  items: { variant_sku: string; product_name: string; quantity: number }[];
  refund_amount: number;
  qc_status: string | null;
  created_at: string;
  updated_at: string;
}

export interface NotificationTemplate {
  id: number;
  name: string;
  channel: string;
  event: string;
  subject: string;
  body: string;
  is_active: boolean;
}

export interface NotificationLog {
  id: number;
  template: string;
  recipient: string;
  channel: string;
  status: string;
  sent_at: string;
}

export interface Campaign {
  id: number;
  name: string;
  type: string;
  status: string;
  audience_count: number;
  sent_count: number;
  opened_count: number;
  clicked_count: number;
  start_date: string;
  end_date: string | null;
  created_at: string;
}

export interface LoyaltyProgram {
  id: number;
  name: string;
  points_per_rupee: number;
  redemption_rate: number;
  is_active: boolean;
  members_count: number;
}

export interface AuditLog {
  id: number;
  user: number;
  user_email: string;
  action: string;
  resource_type: string;
  resource_id: number;
  changes: Record<string, unknown>;
  ip_address: string;
  timestamp: string;
}

export interface TenantSetting {
  id: number;
  key: string;
  value: string;
  category: string;
  description: string;
}

export interface ZeronTask {
  id: number;
  task_type: string;
  prompt: string;
  status: string;
  result: Record<string, unknown> | null;
  tokens_used: number;
  created_at: string;
  completed_at: string | null;
}

export interface ZeronUsage {
  total_tasks: number;
  total_tokens: number;
  tasks_today: number;
  tokens_today: number;
  monthly_limit: number;
  monthly_used: number;
}

// SLA Alert from backend
export interface SLAAlert {
  order_id: string;
  order_number: string;
  status: string;
  sla_ship_deadline: string;
  sla_deliver_deadline: string;
  time_remaining_minutes: number;
  breach_severity: 'CRITICAL' | 'HIGH' | 'MEDIUM';
}

export interface SLAAlertsResponse {
  alerts: SLAAlert[];
}

// Activity/Notification Item
export interface ActivityItem {
  id: string;
  text: string;
  highlight: string;
  time: string;
  color: string;
}

// Chart Data
export interface RevenueDataPoint {
  date: string;
  revenue: number;
  orders: number;
}

export interface ChannelBreakdown {
  channel: string;
  orders: number;
  revenue: number;
  percentage: number;
  color: string;
}

// ═══════════════════════════════════════════════════════════════════════════════
// VENDOR TYPES
// ═══════════════════════════════════════════════════════════════════════════════

export type KycStatus = 'PENDING_KYC' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
export type PoStatus = 'DRAFT' | 'SENT' | 'CONFIRMED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CLOSED' | 'CANCELLED';
export type MatchStatus = 'PENDING' | 'PENDING_GRN' | 'MATCHED' | 'DISCREPANCY';

export interface Vendor {
  id: string;
  name: string;
  company_name: string;
  contact_name: string | null;
  email: string | null;
  phone: string | null;
  gstin: string | null;
  address: string | null;
  category: string | null;
  city: string | null;
  is_active: boolean;
  kyc_status: KycStatus;
  payment_terms: string | null;
  balance: number;
  outstanding_payable: number;
  created_at: string;
  updated_at: string;
}

export interface PurchaseOrder {
  id: string;
  po_number: string;
  vendor_id: string;
  vendor: Vendor;
  vendor_name: string;
  status: PoStatus;
  total_amount: number;
  total_amount_paise?: number;
  line_items: PurchaseOrderLineItem[];
  items_count?: number;
  expected_by: string | null;
  expected_delivery: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface PurchaseOrderLineItem {
  id: string;
  sku: string;
  product_name: string;
  quantity: number;
  ordered_qty?: number;
  unit_price: number;
  total: number;
}

export interface VendorInvoice {
  id: string;
  invoice_number: string;
  vendor_id: string;
  vendor: Vendor;
  vendor_name: string;
  po_id: string | null;
  po_number: string | null;
  amount: number;
  amount_paise?: number;
  total_amount: number;
  status: 'PENDING' | 'MATCHED' | 'DISCREPANCY' | 'PAID';
  match_status: MatchStatus;
  grn_id: string | null;
  notes: string | null;
  created_at: string;
}

export interface GRN {
  id: string;
  grn_number: string;
  po_id: string;
  po_number: string;
  vendor_id: string;
  vendor: Vendor;
  vendor_name: string;
  items: GRNItem[];
  total_items: number;
  status: 'PENDING' | 'COMPLETED' | 'QC_FAILED';
  notes: string | null;
  created_at: string;
}

export interface GRNItem {
  id: string;
  sku: string;
  product_name: string;
  ordered_qty: number;
  received_qty: number;
  rejected_qty: number;
  qc_status: 'PASS' | 'FAIL' | 'PENDING';
}

export interface InvoiceMatchResult {
  match_status: MatchStatus;
  po_amount: number;
  grn_amount: number;
  invoice_amount: number;
  discrepancy_amount: number;
  messages: string[];
}

// ═══════════════════════════════════════════════════════════════════════════════
// B2B TYPES
// ═══════════════════════════════════════════════════════════════════════════════

export type B2BQuoteStatus = 'DRAFT' | 'SENT' | 'ACCEPTED' | 'REJECTED' | 'CONVERTED' | 'EXPIRED';
export type ApprovalLevel = 'TIER_1' | 'TIER_2';
export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type B2BInvoiceStatus = 'DRAFT' | 'SENT' | 'OVERDUE' | 'PAID' | 'PARTIAL' | 'CANCELLED';

export interface B2BAccount {
  id: string;
  company_name: string;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  address: string | null;
  gstin: string | null;
  credit_limit: number;
  credit_limit_paise: number;
  outstanding_balance: number;
  outstanding_paise: number;
  payment_terms_days: number;
  auto_approve_limit: number;
  auto_approve_limit_paise: number;
  tier_2_threshold: number;
  tier_2_threshold_paise: number;
  price_tier: string | null;
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  created_at: string;
  updated_at: string;
}

export interface B2BQuote {
  id: string;
  quote_number: string;
  account_id: string;
  account: B2BAccount;
  account_name: string;
  line_items: B2BQuoteLineItem[];
  subtotal: number;
  subtotal_paise: number;
  tax_total: number;
  tax_paise: number;
  total_amount: number;
  total_paise: number;
  status: B2BQuoteStatus;
  valid_days: number;
  expires_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface B2BQuoteLineItem {
  id: string;
  sku: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  unit_price_paise: number;
  catalog_price: number;
  catalog_price_paise: number;
  total: number;
  total_paise: number;
}

export interface B2BApproval {
  id: string;
  quote_id: string | null;
  order_id: string | null;
  quote_number: string | null;
  order_number: string | null;
  account_id: string;
  account_name: string;
  company_name: string;
  approver_level: ApprovalLevel;
  status: ApprovalStatus;
  amount: number;
  total_amount: number;
  total_paise: number;
  requested_by: string;
  rejection_reason: string | null;
  created_at: string;
}

export interface B2BInvoice {
  id: string;
  invoice_number: string;
  account_id: string;
  account_name: string;
  company_name: string;
  order_ids: string[];
  total_amount: number;
  balance_due: number;
  status: B2BInvoiceStatus;
  due_date: string | null;
  is_consolidated: boolean;
  consolidated_from: string[] | null;
  created_at: string;
}

export interface B2BPayment {
  id: string;
  invoice_id: string;
  amount_paid: number;
  payment_date: string;
  notes: string | null;
  created_at: string;
}
