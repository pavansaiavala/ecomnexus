export interface TourStep {
  id: string;
  title: string;
  description: string;
  target?: string;
  position?: 'top' | 'bottom' | 'left' | 'right';
  highlightPadding?: number;
}

export interface TourDefinition {
  id: string;
  module: string;
  title: string;
  emoji: string;
  description: string;
  estimatedMinutes: number;
  steps: TourStep[];
}

export const TOURS: TourDefinition[] = [
  {
    id: 'tour-dashboard',
    module: 'dashboard',
    title: 'Dashboard Overview',
    emoji: '📊',
    description: 'Real-time KPIs, order velocity, and operational health at a glance.',
    estimatedMinutes: 2,
    steps: [
      { id: 's1', title: 'Your Command Center', description: 'The dashboard gives you a live view of orders, revenue, inventory alerts, and fulfillment status — all updating in real time.' },
      { id: 's2', title: 'KPI Cards', description: 'The top row shows today\'s orders, GMV, return rate, and pending actions. Click any card to drill into that report.', target: '.nx-content' },
      { id: 's3', title: 'AI Insights', description: 'The Zeron AI panel surfaces anomalies — spike in returns, slow-moving SKUs, SLA breaches — before they become problems.' },
    ],
  },
  {
    id: 'tour-orders',
    module: 'orders',
    title: 'Order Management',
    emoji: '📦',
    description: 'End-to-end order lifecycle — from placement to delivery.',
    estimatedMinutes: 3,
    steps: [
      { id: 's1', title: 'Order Pipeline', description: 'Every order flows through stages: New → Processing → Packed → Shipped → Delivered. The pipeline view shows counts at each stage so bottlenecks are instantly visible.' },
      { id: 's2', title: 'Bulk Actions', description: 'Select multiple orders and apply bulk actions: assign warehouse, print shipping labels, mark as packed, or cancel in one click.', target: '.nx-content' },
      { id: 's3', title: 'Order Detail', description: 'Click any order to see full details — line items, customer info, shipping address, payment status, and the complete activity log.' },
      { id: 's4', title: 'Smart Filters', description: 'Filter by channel, date range, carrier, status, or any custom tag. Save filters as presets for your team.' },
    ],
  },
  {
    id: 'tour-products',
    module: 'products',
    title: 'Product Catalog',
    emoji: '🏷️',
    description: 'Manage your full product catalog with variants, pricing, and channel mappings.',
    estimatedMinutes: 3,
    steps: [
      { id: 's1', title: 'Product Catalog', description: 'Your master product list with live inventory levels, pricing, and channel sync status. Products can have multiple variants (size, color, etc.).' },
      { id: 's2', title: 'Bulk Import', description: 'Use the Import tab to upload a CSV with your products. The importer auto-detects column names and maps them — no reformatting needed. GTIN/barcode lookup is built in.', target: '.nx-content' },
      { id: 's3', title: 'Channel Mapping', description: 'Each product can be mapped to your Shopify, Amazon, and Flipkart listings. Changes sync bidirectionally — update price here and it pushes to all channels.' },
      { id: 's4', title: 'Variants & Pricing', description: 'Add size/color/material variants with individual SKUs, pricing, and weight. Set channel-specific pricing overrides per variant.' },
    ],
  },
  {
    id: 'tour-inventory',
    module: 'inventory',
    title: 'Inventory Management',
    emoji: '🏭',
    description: 'Real-time stock across all warehouses with smart reorder alerts.',
    estimatedMinutes: 2,
    steps: [
      { id: 's1', title: 'Live Stock Levels', description: 'See available, reserved, and in-transit quantities for every SKU across all your warehouses, updated in real time as orders are processed.' },
      { id: 's2', title: 'Reorder Alerts', description: 'Set reorder points per SKU per location. When stock drops below the threshold, Zeron AI suggests a purchase quantity based on your sales velocity.' },
      { id: 's3', title: 'Stock Transfers', description: 'Move stock between warehouses with a transfer order. The system tracks in-transit quantities so overselling is prevented during the move.' },
    ],
  },
  {
    id: 'tour-marketplace',
    module: 'marketplace',
    title: 'Marketplace Sync',
    emoji: '🔄',
    description: 'Two-way sync with Amazon, Flipkart, and Shopify.',
    estimatedMinutes: 2,
    steps: [
      { id: 's1', title: 'Channel Health', description: 'See the sync status of each connected marketplace — last sync time, success/error counts, and active listing count per platform.' },
      { id: 's2', title: 'Two-Way Sync', description: 'Push product updates (price, stock, description) from EcomNexus to marketplaces, or pull listings from marketplaces to keep your catalog in sync.' },
      { id: 's3', title: 'SKU Mapping', description: 'Map your internal SKUs to marketplace ASINs/FSNs. One internal SKU can map to multiple platform listings.' },
      { id: 's4', title: 'Sync Logs', description: 'Every sync run is logged with item counts, errors, and duration. Click any log entry to see exactly which SKUs failed and why.' },
    ],
  },
  {
    id: 'tour-warehouse',
    module: 'warehouse',
    title: 'Warehouse Operations',
    emoji: '🏪',
    description: 'Pick, pack, and ship with guided workflows.',
    estimatedMinutes: 2,
    steps: [
      { id: 's1', title: 'Pick Lists', description: 'Generate optimized pick lists that group orders by warehouse zone, minimizing walking distance. Print or use on mobile.' },
      { id: 's2', title: 'Packing Station', description: 'Scan items as they are packed to verify contents. The system flags mismatches before the box is sealed.' },
      { id: 's3', title: 'Shipping Manifest', description: 'Generate carrier-ready manifests and print shipping labels in bulk. Integrated with Delhivery, BlueDart, Shiprocket, and more.' },
    ],
  },
  {
    id: 'tour-customers',
    module: 'customers',
    title: 'Customer Management',
    emoji: '👥',
    description: 'Full customer profiles with order history, LTV, and segments.',
    estimatedMinutes: 2,
    steps: [
      { id: 's1', title: 'Customer Directory', description: 'Every customer who has placed an order is automatically added. See their lifetime value, order count, last order date, and tags.' },
      { id: 's2', title: 'Customer Profile', description: 'Click a customer to see their full profile: all orders, returns, support tickets, and communication history in one timeline.' },
      { id: 's3', title: 'Segments', description: 'Create dynamic segments (e.g. "High-value customers who haven\'t ordered in 60 days") and use them for targeted campaigns in Engagement.' },
    ],
  },
  {
    id: 'tour-returns',
    module: 'returns',
    title: 'Returns & Refunds',
    emoji: '↩️',
    description: 'Streamlined reverse logistics with QC grading.',
    estimatedMinutes: 2,
    steps: [
      { id: 's1', title: 'Return Requests', description: 'All return requests appear here — from your website, marketplace, or manual creation. Each is linked to the original order.' },
      { id: 's2', title: 'QC Grading', description: 'After receiving a return, grade the condition: Good (restock), Damaged (write-off), or Vendor Fault (claim). This drives credit notes and restock actions automatically.' },
      { id: 's3', title: 'Refund Processing', description: 'Issue refunds to the original payment method or as store credit. Refund status syncs with Razorpay/PayU/Cashfree automatically.' },
    ],
  },
  {
    id: 'tour-finance',
    module: 'finance',
    title: 'Finance & Reconciliation',
    emoji: '💰',
    description: 'Revenue, settlements, and automated reconciliation.',
    estimatedMinutes: 2,
    steps: [
      { id: 's1', title: 'Revenue Dashboard', description: 'See gross revenue, returns, net revenue, and margins by day/week/month/quarter. Break down by channel, category, or SKU.' },
      { id: 's2', title: 'Settlement Reconciliation', description: 'Import marketplace settlement reports and EcomNexus automatically matches them to your orders, flagging discrepancies.' },
      { id: 's3', title: 'GST Invoicing', description: 'Generate GST-compliant invoices with HSN codes, tax breakdowns, and e-invoice (IRN) integration for high-value orders.' },
    ],
  },
  {
    id: 'tour-zeron',
    module: 'zeron',
    title: 'Zeron AI',
    emoji: '🤖',
    description: 'Your AI operations co-pilot.',
    estimatedMinutes: 2,
    steps: [
      { id: 's1', title: 'Ask Zeron Anything', description: 'Type any business question in plain English: "Which SKUs had the most returns last month?" or "What\'s my best-performing channel this week?" Zeron queries your data and answers instantly.' },
      { id: 's2', title: 'Proactive Insights', description: 'Zeron continuously monitors your operations and surfaces anomalies: unusual return spikes, inventory running low before a sale, SLA breaches, etc.' },
      { id: 's3', title: 'Automation Suggestions', description: 'Zeron suggests workflow automations based on patterns it sees in your data. One click to activate.' },
    ],
  },
  {
    id: 'tour-reports',
    module: 'reports',
    title: 'Reports & Analytics',
    emoji: '📈',
    description: 'Deep analytics with custom report builder.',
    estimatedMinutes: 2,
    steps: [
      { id: 's1', title: 'Pre-built Reports', description: 'Sales by channel, inventory turnover, return rate by category, carrier performance, and 20+ more pre-built reports ready to use.' },
      { id: 's2', title: 'Custom Reports', description: 'Build custom reports by picking dimensions and metrics. Save and schedule them to run daily/weekly and email to your team.' },
      { id: 's3', title: 'Export & Share', description: 'Export any report as CSV or PDF. Share a live link with stakeholders — no login needed for read-only report views.' },
    ],
  },
  {
    id: 'tour-settings',
    module: 'settings',
    title: 'Platform Settings',
    emoji: '⚙️',
    description: 'Configure EcomNexus for your exact workflow.',
    estimatedMinutes: 2,
    steps: [
      { id: 's1', title: 'General Settings', description: 'Set your store name, timezone, currency, GST number, and default tax rates used across invoices and reports.' },
      { id: 's2', title: 'Integrations', description: 'Connect and manage all your integrations: payment gateways, logistics providers, marketplaces, and accounting software.' },
      { id: 's3', title: 'Notifications', description: 'Configure which events trigger email/SMS/WhatsApp alerts for your team. Set different notification rules per role.' },
    ],
  },
];

export const getTourByModule = (module: string): TourDefinition | undefined =>
  TOURS.find(t => t.module === module);

export const getTourById = (id: string): TourDefinition | undefined =>
  TOURS.find(t => t.id === id);
