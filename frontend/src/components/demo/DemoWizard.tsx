import { useState, useEffect, useCallback } from 'react';
import { X, ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';

interface DemoStep {
  id: string;
  title: string;
  subtitle: string;
  emoji: string;
  description: string;
  features: string[];
  tips?: string;
  view?: string;
}

const STEPS: DemoStep[] = [
  {
    id: 'welcome',
    title: 'Welcome to Nexus OMS',
    subtitle: 'Your complete commerce operating system',
    emoji: '🚀',
    description: 'Nexus OMS is an all-in-one platform managing orders, inventory, fulfillment, and sales across every channel — from physical stores to global marketplaces.',
    features: [
      '25+ modules covering the full commerce stack',
      'Multi-tenant with role-based access control',
      'AI-powered insights via Zeron AI',
      'Real-time sync across all sales channels',
    ],
  },
  {
    id: 'dashboard',
    title: 'Dashboard',
    subtitle: 'Real-time operations at a glance',
    emoji: '📊',
    description: 'Your command center. See live order counts, revenue trends, inventory alerts, and fulfillment status in one unified view.',
    features: [
      'Live KPI cards — orders, revenue, low-stock alerts',
      'Recent orders feed with one-click status updates',
      'Channel health indicators for all marketplaces',
    ],
    tips: 'Click any KPI card to drill into the underlying module.',
    view: 'dashboard',
  },
  {
    id: 'orders',
    title: 'Orders',
    subtitle: 'End-to-end order lifecycle management',
    emoji: '📋',
    description: 'Manage every order from placement to delivery. Filter, search, bulk-update statuses, assign fulfilment teams, and trigger shipping labels.',
    features: [
      'Filter by status, channel, date range, or customer',
      'Bulk status updates and label printing',
      'Timeline view showing every event per order',
      'Returns and refund initiation from the order detail',
    ],
    tips: 'Use the Export button to pull order CSVs for accounting.',
    view: 'orders',
  },
  {
    id: 'pos',
    title: 'Point of Sale',
    subtitle: 'In-store sales and session management',
    emoji: '🖥️',
    description: 'Run physical store sales with session-based cash management. Open a session, ring up sales, and reconcile cash at close.',
    features: [
      'Open / close POS sessions per terminal',
      'Record sales with items, payment method, and totals',
      'Click & Collect: generate OTP and verify on pickup',
      'Per-session cash reconciliation with discrepancy tracking',
    ],
    tips: 'One session per terminal per shift — open it before the first sale.',
    view: 'pos',
  },
  {
    id: 'products',
    title: 'Products & Import',
    subtitle: 'Catalog management with bulk import and GTIN sync',
    emoji: '📦',
    description: 'Build and manage your full product catalog including variants, pricing in paise, images, categories, and HSN codes.',
    features: [
      'Products with unlimited variants (size, color, etc.)',
      'Bulk import via CSV/XLSX with WooCommerce-style field mapping',
      'GTIN/barcode live lookup via Open Food Facts & UPC Item DB',
      'Category tree with parent–child hierarchy',
      'Bulk price updates and status changes',
    ],
    tips: 'Use the Import tab → Download Template to get the correct CSV column names.',
    view: 'products',
  },
  {
    id: 'inventory',
    title: 'Inventory',
    subtitle: 'Stock levels and location management',
    emoji: '🏷️',
    description: 'Track stock quantities across warehouses and locations. Get low-stock alerts, adjust quantities, and view movement history.',
    features: [
      'Per-location stock levels with low-stock thresholds',
      'Stock adjustment history with reason codes',
      'Low-stock badge on Sidebar when items drop below threshold',
      'Bulk stock import via CSV',
    ],
    view: 'inventory',
  },
  {
    id: 'customers',
    title: 'Customers',
    subtitle: 'Customer directory and purchase history',
    emoji: '👤',
    description: 'View and manage your customer base. See purchase history, contact details, segment by behaviour, and export for CRM tools.',
    features: [
      'Full customer profiles with order history',
      'Search and filter by name, email, or phone',
      'Order count, total spend, and last purchase date',
      'Export customer data for email marketing',
    ],
    view: 'customers',
  },
  {
    id: 'fastCommerce',
    title: 'Fast Commerce',
    subtitle: 'Quick commerce and delivery slot management',
    emoji: '⚡',
    description: 'Optimised for hyper-local quick commerce. Configure delivery slots, service zones, and express fulfilment queues.',
    features: [
      'Delivery slot creation and capacity management',
      'Zone-based order routing to the nearest warehouse',
      'Express fulfilment queue separate from standard orders',
    ],
    view: 'fastCommerce',
  },
  {
    id: 'warehouse',
    title: 'Warehouse',
    subtitle: 'Pick, pack, and ship operations',
    emoji: '🏭',
    description: 'Manage the full warehouse operation: inbound receipts, putaway, pick-lists, packing, and dispatch — all guided by digital workflows.',
    features: [
      'Inbound receipts with GRN (Goods Received Notes)',
      'Pick-list generation per order or batch',
      'Pack station with box-size recommendations',
      'Dispatch and handover to carriers',
    ],
    view: 'warehouse',
  },
  {
    id: 'logistics',
    title: 'Logistics',
    subtitle: 'Shipping and carrier management',
    emoji: '🚚',
    description: 'Connect to shipping carriers, generate labels, and track shipments. Rules-based carrier selection auto-picks the best option per order.',
    features: [
      'Multi-carrier support (Delhivery, Shiprocket, Bluedart, etc.)',
      'Automated label generation on order confirmation',
      'Carrier rules engine: weight, zone, COD eligibility',
      'Shipment tracking pushed to customers',
    ],
    view: 'logistics',
  },
  {
    id: 'returns',
    title: 'Returns',
    subtitle: 'Return and refund processing',
    emoji: '↩️',
    description: 'Handle return requests end-to-end: customer initiates, ops verifies, quality check, then refund or credit note is issued.',
    features: [
      'Return request approval workflow',
      'Quality inspection with pass/fail/damage tagging',
      'Refund to original payment or store credit',
      'Re-stocking of returned items back to inventory',
    ],
    view: 'returns',
  },
  {
    id: 'warranty',
    title: 'Warranty',
    subtitle: 'Product warranty tracking and claims',
    emoji: '🛡️',
    description: 'Register and track product warranties at the serial-number level. Process warranty claims with repair, replace, or refund resolution paths.',
    features: [
      'Warranty registration linked to order and product',
      'Expiry tracking with automated alerts',
      'Claim intake with evidence upload',
      'Resolution workflow: repair / replace / refund',
    ],
    view: 'warranty',
  },
  {
    id: 'vendors',
    title: 'Vendors',
    subtitle: 'Supplier management and purchase orders',
    emoji: '🤝',
    description: 'Manage your supplier network, raise purchase orders, track deliveries, and handle vendor-submitted products through an approval flow.',
    features: [
      'Vendor profiles with contact and payment terms',
      'Purchase order creation with line items',
      'Delivery tracking and GRN reconciliation',
      'Vendor product submission with ops approval',
    ],
    view: 'vendors',
  },
  {
    id: 'marketplace',
    title: 'Marketplace',
    subtitle: 'Multi-channel sync, SKU mapping, and P&L',
    emoji: '🛒',
    description: 'Connect to Amazon, Flipkart, and Shopify. Two-way product sync keeps prices and stock aligned. Channel P&L shows true margin after fees.',
    features: [
      'Two-way product sync: push local → platform, pull platform → local',
      'SKU mapping to platform listing IDs (ASIN, Shopify product ID)',
      'Channel health monitor with real-time latency checks',
      'True P&L per SKU per channel including all platform fees',
      'Sync history log with per-run error details',
    ],
    tips: 'Go to the Sync tab to trigger manual push/pull per platform or sync all at once.',
    view: 'marketplace',
  },
  {
    id: 'b2b',
    title: 'B2B Portal',
    subtitle: 'Business accounts, quotes, and approvals',
    emoji: '🏢',
    description: 'Serve wholesale and enterprise buyers with dedicated pricing, credit limits, and quote-to-order workflows separate from retail.',
    features: [
      'B2B account management with credit limits',
      'Quote creation with custom line-item pricing',
      'Approval workflow for large orders',
      'Net-term invoicing and payment tracking',
    ],
    view: 'b2b',
  },
  {
    id: 'engagement',
    title: 'Engagement',
    subtitle: 'Loyalty programs and marketing campaigns',
    emoji: '💜',
    description: 'Reward repeat customers with points, tiers, and personalised campaigns. Run email and SMS campaigns triggered by order events.',
    features: [
      'Points-based loyalty with tier progression',
      'Referral programme with reward tracking',
      'Event-triggered email/SMS campaigns',
      'Campaign performance analytics',
    ],
    view: 'engagement',
  },
  {
    id: 'promotions',
    title: 'Promotions',
    subtitle: 'Coupons and discount codes',
    emoji: '🎁',
    description: 'Create percentage or flat-amount discount codes with usage limits, expiry dates, product or category restrictions, and minimum order values.',
    features: [
      'Coupon codes with percentage or fixed discounts',
      'Usage limits (total uses, per-customer cap)',
      'Product, category, or cart-level restrictions',
      'Active/expired/upcoming status tracking',
    ],
    view: 'promotions',
  },
  {
    id: 'finance',
    title: 'Finance',
    subtitle: 'Revenue, invoices, and GST filing',
    emoji: '💰',
    description: 'Full financial visibility: daily revenue, settlement reconciliation, GSTR-1 and GSTR-3B reports, and invoice management.',
    features: [
      'Daily/monthly revenue and refund summaries',
      'Settlement statements from payment gateways',
      'GSTR-1 and GSTR-3B export for CA filing',
      'Invoice generation with tax breakdowns',
    ],
    view: 'finance',
  },
  {
    id: 'zeron',
    title: 'Zeron AI',
    subtitle: 'AI-powered insights and predictions',
    emoji: '🤖',
    description: 'Your embedded AI analyst. Ask Zeron anything about your business — it analyses orders, inventory, and revenue to surface actionable insights.',
    features: [
      'Natural language questions about your business data',
      'Demand forecasting and restock suggestions',
      'Anomaly detection on orders and revenue',
      'Automated report summaries',
    ],
    view: 'zeron',
  },
  {
    id: 'reports',
    title: 'Reports & Analytics',
    subtitle: 'Sales, inventory, and operations insights',
    emoji: '📈',
    description: 'Pre-built and custom reports across all modules. Export to CSV or PDF for stakeholders. Schedule recurring reports by email.',
    features: [
      'Sales reports by channel, product, and time period',
      'Inventory ageing and turnover analysis',
      'Returns and warranty claim trend reports',
      'Export to CSV / PDF',
    ],
    view: 'reports',
  },
  {
    id: 'tickets',
    title: 'Ticket Intelligence',
    subtitle: 'Support tickets with AI resolution',
    emoji: '🎫',
    description: 'Customer support built into the OMS. Create tickets manually or auto-generate from orders. AI suggests resolutions based on issue history.',
    features: [
      'Create tickets manually or link to an order',
      'Priority levels: LOW → CRITICAL',
      'AI category detection and resolution suggestions',
      'Status tracking: open → in progress → resolved',
    ],
    tips: 'Click "+ New Ticket" in the top-right of the Tickets page to create one manually.',
    view: 'tickets',
  },
  {
    id: 'settings',
    title: 'Settings',
    subtitle: 'Platform configuration, integrations, and automation',
    emoji: '⚙️',
    description: 'Central hub for everything configuration. Includes integrations, webhook setup, workflow automation rules, and order flow designer.',
    features: [
      'Integrations: connect payment gateways, ERP, and third-party APIs',
      'Webhook management for external event delivery',
      'Workflow Rules: event-driven automation (e.g. auto-confirm on payment)',
      'Order Flows: visual drag-and-drop order lifecycle designer',
      'API keys for developer access',
    ],
    view: 'settings',
  },
  {
    id: 'users',
    title: 'Team & Roles',
    subtitle: 'User management and permissions',
    emoji: '👥',
    description: 'Invite team members and assign roles that control what they can see and do across every module in the platform.',
    features: [
      'Roles: Owner, Admin, Ops Manager, Finance, Viewer',
      'Invite team members by email',
      'Per-module visibility based on role',
      'Audit log tracks all actions with user attribution',
    ],
    view: 'users',
  },
  {
    id: 'erp',
    title: 'ERP Integration',
    subtitle: 'Sync with SAP, Tally, and custom ERPs',
    emoji: '🔗',
    description: 'Bridge Nexus OMS to your ERP system. Map fields, configure sync frequency, and monitor transfer logs to catch errors before they affect accounting.',
    features: [
      'Field mapping: OMS field → ERP field per entity type',
      'Scheduled and on-demand sync',
      'Sync log with success/error status per record',
      'Support for SAP, Tally, and REST-based ERPs',
    ],
    view: 'erp',
  },
];

interface Props {
  onClose: () => void;
  onNavigate: (view: string) => void;
  onStartTour?: (moduleId: string) => void;
}

export default function DemoWizard({ onClose, onNavigate, onStartTour }: Props) {
  const [step, setStep] = useState(0);

  const total = STEPS.length;
  const current = STEPS[step];

  const prev = useCallback(() => setStep(s => Math.max(0, s - 1)), []);
  const next = useCallback(() => setStep(s => Math.min(total - 1, s + 1)), [total]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') next();
      if (e.key === 'ArrowLeft') prev();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose, next, prev]);

  const handleGoToModule = () => {
    if (current.view) {
      onNavigate(current.view);
      onClose();
    }
  };

  const progressPct = total > 1 ? (step / (total - 1)) * 100 : 100;

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        style={{
          position: 'fixed', inset: 0,
          background: 'rgba(15,10,30,0.35)',
          backdropFilter: 'blur(3px)',
          zIndex: 9100,
        }}
      />

      {/* Panel */}
      <div
        style={{
          position: 'fixed',
          top: '50%', left: '50%',
          transform: 'translate(-50%, -50%)',
          width: 'min(480px, calc(100vw - 32px))',
          maxHeight: 'calc(100vh - 48px)',
          background: 'var(--bg)',
          borderRadius: 16,
          boxShadow: '0 24px 80px rgba(80,50,160,0.22), 0 4px 16px rgba(0,0,0,0.08)',
          zIndex: 9101,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '16px 20px 0',
            background: 'var(--bg)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div
              style={{
                width: 28, height: 28, borderRadius: 8,
                background: 'var(--purple)', display: 'flex',
                alignItems: 'center', justifyContent: 'center',
                fontSize: 13, color: '#fff', fontWeight: 700,
              }}
            >
              N
            </div>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', letterSpacing: '0.03em', textTransform: 'uppercase' }}>
              User Guide
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {step + 1} / {total}
            </span>
            <button
              onClick={onClose}
              style={{
                border: 'none', background: 'none', cursor: 'pointer',
                padding: 4, borderRadius: 6, color: 'var(--text-muted)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
              aria-label="Close guide"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Progress bar */}
        <div style={{ padding: '12px 20px 0' }}>
          <div style={{ height: 3, background: '#f0ecf8', borderRadius: 4, overflow: 'hidden' }}>
            <div
              style={{
                height: '100%',
                width: `${progressPct}%`,
                background: 'var(--purple)',
                borderRadius: 4,
                transition: 'width 0.3s ease',
              }}
            />
          </div>
        </div>

        {/* Content — scrollable */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px 8px' }}>
          {/* Emoji */}
          <div style={{ fontSize: 44, lineHeight: 1, marginBottom: 12 }}>
            {current.emoji}
          </div>

          {/* Title */}
          <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--text)', marginBottom: 4, lineHeight: 1.2 }}>
            {current.title}
          </div>
          <div style={{ fontSize: 13, color: 'var(--purple)', fontWeight: 500, marginBottom: 14 }}>
            {current.subtitle}
          </div>

          {/* Description */}
          <p style={{ fontSize: 14, color: 'var(--text2)', lineHeight: 1.6, margin: '0 0 16px' }}>
            {current.description}
          </p>

          {/* Features */}
          <div
            style={{
              background: '#f9f7ff',
              border: '1px solid #e8e0fa',
              borderRadius: 10,
              padding: '14px 16px',
              marginBottom: current.tips ? 12 : 0,
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--purple)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>
              Key Features
            </div>
            <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {current.features.map((f, i) => (
                <li key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                  <span style={{ color: 'var(--purple)', fontWeight: 700, flexShrink: 0, marginTop: 1 }}>✓</span>
                  <span style={{ fontSize: 13, color: 'var(--text)', lineHeight: 1.5 }}>{f}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Tip */}
          {current.tips && (
            <div
              style={{
                background: '#fffbea',
                border: '1px solid #f0e08a',
                borderRadius: 8,
                padding: '10px 14px',
                marginBottom: 0,
                display: 'flex',
                gap: 8,
                alignItems: 'flex-start',
              }}
            >
              <span style={{ fontSize: 15, flexShrink: 0 }}>💡</span>
              <span style={{ fontSize: 12.5, color: '#6b5500', lineHeight: 1.5 }}>{current.tips}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '14px 24px 18px',
            background: 'var(--bg)',
            borderTop: '1px solid #f0ecf8',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
        >
          {/* Prev */}
          <button
            onClick={prev}
            disabled={step === 0}
            style={{
              border: '1px solid #e0d8f4',
              background: step === 0 ? '#f7f5ff' : '#fff',
              borderRadius: 8,
              padding: '7px 12px',
              cursor: step === 0 ? 'default' : 'pointer',
              color: step === 0 ? '#c0b8d8' : 'var(--purple)',
              display: 'flex', alignItems: 'center', gap: 4,
              fontSize: 13, fontWeight: 500,
              flexShrink: 0,
            }}
          >
            <ChevronLeft size={15} /> Back
          </button>

          {/* Go to module — middle flex */}
          <div style={{ flex: 1, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            {current.view && (
              <button
                onClick={handleGoToModule}
                style={{
                  border: 'none',
                  background: 'none',
                  cursor: 'pointer',
                  color: 'var(--purple)',
                  fontSize: 12,
                  fontWeight: 500,
                  display: 'inline-flex', alignItems: 'center', gap: 4,
                  padding: '4px 8px',
                  borderRadius: 6,
                  textDecoration: 'underline',
                  textUnderlineOffset: 2,
                }}
              >
                Open {current.title} <ExternalLink size={11} />
              </button>
            )}
            {current.view && onStartTour && (
              <button
                onClick={() => { onStartTour(current.view!); }}
                style={{
                  border: '1px solid var(--purple)',
                  background: 'none',
                  cursor: 'pointer',
                  color: 'var(--purple)',
                  fontSize: 11,
                  fontWeight: 600,
                  display: 'inline-flex', alignItems: 'center', gap: 4,
                  padding: '3px 8px',
                  borderRadius: 6,
                }}
              >
                ▶ Start Live Tour
              </button>
            )}
          </div>

          {/* Next / Finish */}
          <button
            onClick={step === total - 1 ? onClose : next}
            style={{
              border: 'none',
              background: 'var(--purple)',
              borderRadius: 8,
              padding: '7px 16px',
              cursor: 'pointer',
              color: '#fff',
              display: 'flex', alignItems: 'center', gap: 4,
              fontSize: 13, fontWeight: 600,
              flexShrink: 0,
            }}
          >
            {step === total - 1 ? 'Finish' : 'Next'} {step < total - 1 && <ChevronRight size={15} />}
          </button>
        </div>
      </div>
    </>
  );
}
