import MockAdapter from 'axios-mock-adapter';
import { client } from './api';
import mockData, { paginate, findById } from './mockData';

// ─── Field-name normalizers ─────────────────────────────────────────────────
// The UI expects different field names than what mockData uses. These functions
// add the UI-expected aliases without mutating the source objects.

function normalizeOrder(o: any) {
  const nameParts = (o.customer_name || '').split(' ');
  const lineItemCount = o.items_count || 0;
  return {
    ...o,
    grand_total: o.grand_total ?? (o.grand_total_paise != null ? o.grand_total_paise / 100 : 0),
    customer: o.customer ?? {
      id: o.customer_id ?? o.id,
      first_name: nameParts[0] ?? '',
      last_name: nameParts.slice(1).join(' ') ?? '',
      email: o.customer_email ?? '',
      phone: o.customer_phone ?? '',
    },
    line_items: o.line_items ?? Array.from({ length: lineItemCount }, (_, i) => ({
      id: `li-${o.id}-${i + 1}`,
      product_name: 'Product ' + (i + 1),
      sku: `SKU-00${i + 1}`,
      quantity: 1,
      unit_price: o.grand_total_paise != null ? Math.round(o.grand_total_paise / Math.max(lineItemCount, 1)) : 0,
      total_price: o.grand_total_paise != null ? Math.round(o.grand_total_paise / Math.max(lineItemCount, 1)) : 0,
    })),
    payment_status: o.payment_status ?? (o.payment_method === 'COD' ? 'PENDING_COD' : 'PAID'),
    shipping_address: o.shipping_address ? {
      ...o.shipping_address,
      address_line_1: o.shipping_address.address_line_1 ?? o.shipping_address.line1 ?? '',
    } : null,
    risk_score: o.risk_score ?? (o.payment_method === 'COD' ? 42 : 12),
  };
}

function normalizeProduct(p: any) {
  const hasVariants = Array.isArray(p.variants) && p.variants.length > 0 && p.variants[0].price != null;
  return {
    ...p,
    featured_image: p.featured_image ?? p.images?.[0]?.url ?? null,
    variants: hasVariants ? p.variants : [{
      id: `${p.id}-default`,
      price: p.price_paise != null ? p.price_paise / 100 : 0,
      sku: p.sku,
      inventory_quantity: p.stock_quantity ?? 0,
      color: p.variants?.[0]?.color ?? null,
      size: p.variants?.[0]?.size ?? null,
    }],
  };
}

function normalizeInventoryItem(item: any) {
  return {
    ...item,
    available_quantity: item.available_quantity ?? item.available ?? 0,
    reserved_quantity: item.reserved_quantity ?? item.reserved ?? 0,
    in_transit_quantity: item.in_transit_quantity ?? item.in_transit ?? 0,
  };
}

function normalizeCustomer(c: any) {
  const nameParts = (c.name || `${c.first_name || ''} ${c.last_name || ''}`).trim().split(' ');
  return {
    ...c,
    first_name: c.first_name ?? nameParts[0] ?? '',
    last_name: c.last_name ?? nameParts.slice(1).join(' ') ?? '',
    lifetime_value: c.lifetime_value ?? (c.lifetime_value_paise != null ? c.lifetime_value_paise / 100 : 0),
    is_active: c.is_active ?? c.isActive ?? true,
  };
}

export function setupMocks() {
  const mock = new MockAdapter(client, { delayResponse: 150, onNoMatch: 'passthrough' });

  // ─── Auth ───────────────────────────────────────────────────────
  mock.onPost('/auth/login/').reply(200, {
    access: mockData.auth.tokens.access,
    refresh: mockData.auth.tokens.refresh,
    user: mockData.auth.user,
  });
  mock.onGet('/auth/me/').reply(200, { user: mockData.auth.user, tenant: mockData.auth.user.tenant });
  mock.onPost('/auth/logout/').reply(200, {});
  mock.onPost('/auth/refresh/').reply(200, { access: mockData.auth.tokens.access });
  mock.onGet('/auth/mfa/status/').reply(200, { enabled: false });

  // ─── Dashboard / Metrics ────────────────────────────────────────
  mock.onGet('/finance/dashboard-stats/').reply(200, mockData.financeStats);

  // ─── Users ──────────────────────────────────────────────────────
  mock.onGet('/users/').reply(() => [200, paginate(mockData.users, 1, 20)]);
  mock.onGet(/\/users\/\d+\//).reply(config => {
    const id = config.url?.split('/').filter(Boolean).pop();
    return [200, findById(mockData.users, id!) || mockData.users[0]];
  });
  mock.onPost('/users/').reply(201, mockData.users[0]);
  mock.onPatch(/\/users\//).reply(200, mockData.users[0]);
  mock.onDelete(/\/users\//).reply(204);
  mock.onGet('/users/roles/').reply(200, [
    { id: 'SUPERADMIN', name: 'Super Admin' },
    { id: 'ADMIN', name: 'Admin' },
    { id: 'MANAGER', name: 'Manager' },
    { id: 'AGENT', name: 'Agent' },
    { id: 'VIEWER', name: 'Viewer' },
  ]);

  // ─── Orders ─────────────────────────────────────────────────────
  const normalizedOrders = mockData.orders.map(normalizeOrder);
  mock.onGet('/orders/').reply(() => [200, paginate(normalizedOrders, 1, 20)]);
  mock.onGet(/\/orders\/[^/]+\/$/).reply(config => {
    const id = config.url?.split('/').filter(Boolean).pop();
    const found = normalizedOrders.find((o: any) => o.id === id) || normalizedOrders[0];
    return [200, found];
  });
  mock.onPost(/\/orders\/[^/]+\/transition\//).reply(200, mockData.orders[0]);
  mock.onPost(/\/orders\/[^/]+\/cancel\//).reply(200, mockData.orders[0]);
  mock.onPost(/\/orders\/[^/]+\/notes\//).reply(201, { id: '1', text: 'Note added', created_at: new Date().toISOString() });
  mock.onPost('/orders/bulk-transition/').reply(200, { updated: 5 });
  mock.onGet('/orders/sla-alerts/').reply(200,
    mockData.orders.filter((o: any) => o.priority === 'HIGH' || o.priority === 'URGENT').slice(0, 3),
  );
  mock.onGet(/\/orders\/[^/]+\/valid-transitions\//).reply(200, [
    { id: 't1', label: 'Mark Processing', target_status: 'PROCESSING' },
    { id: 't2', label: 'Mark Packed', target_status: 'PACKED' },
  ]);

  // ─── Products ───────────────────────────────────────────────────
  const normalizedProducts = mockData.products.map(normalizeProduct);
  mock.onGet('/products/').reply(() => [200, { ...paginate(normalizedProducts), totalCount: normalizedProducts.length }]);
  mock.onGet(/\/products\/[^/]+\/$/).reply(config => {
    const id = config.url?.split('/').filter(Boolean).pop();
    const found = normalizedProducts.find((p: any) => p.id === id) || normalizedProducts[0];
    return [200, found];
  });
  mock.onPost('/products/').reply(201, mockData.products[0]);
  mock.onPatch(/\/products\/[^/]+\/$/).reply(200, mockData.products[0]);
  mock.onGet('/products/categories/').reply(200, paginate(mockData.categories));
  mock.onPost('/products/categories/').reply(201, mockData.categories[0]);
  mock.onPatch(/\/products\/categories\//).reply(200, mockData.categories[0]);
  mock.onDelete(/\/products\/categories\//).reply(204);

  // ─── Inventory ──────────────────────────────────────────────────
  const normalizedInventory = mockData.inventory.map(normalizeInventoryItem);
  mock.onGet('/inventory/stock-balances/').reply(() => [200, paginate(normalizedInventory)]);
  mock.onGet('/inventory/inventory-transactions/').reply(200, paginate([]));
  mock.onPost('/inventory/adjustments/').reply(201, { id: 'adj-1', quantity: 10, reason: 'Manual adjustment' });
  mock.onGet('/inventory/transfer-orders/').reply(200, paginate([]));
  mock.onPost('/inventory/transfer-orders/').reply(201, { id: 'tr-1' });
  mock.onGet('/inventory/reorder-rules/').reply(200, paginate([]));
  mock.onPost('/inventory/reorder-rules/').reply(201, {});
  mock.onGet('/inventory/aging-report/').reply(200, { items: [] });
  mock.onPost('/inventory/sync/').reply(200, { synced: true });

  // ─── Customers ──────────────────────────────────────────────────
  const normalizedCustomers = mockData.customers.map(normalizeCustomer);
  mock.onGet('/customers/').reply(() => [200, paginate(normalizedCustomers)]);
  mock.onGet(/\/customers\/[^/]+\/$/).reply(config => {
    const id = config.url?.split('/').filter(Boolean).pop();
    const found = normalizedCustomers.find((c: any) => c.id === id) || normalizedCustomers[0];
    return [200, found];
  });
  mock.onGet('/customers/segments/').reply(200, paginate([
    { id: '1', name: 'High Value', member_count: 45, criteria: {} },
    { id: '2', name: 'At Risk', member_count: 23, criteria: {} },
    { id: '3', name: 'New Customers', member_count: 112, criteria: {} },
  ]));
  mock.onGet('/customers/lookup/').reply(200, mockData.customers[0]);
  mock.onGet(/\/customers\/[^/]+\/orders\//).reply(200, paginate(mockData.orders.slice(0, 5)));
  mock.onGet(/\/customers\/[^/]+\/addresses\//).reply(200, [
    { id: '1', line1: '123 MG Road', city: 'Bangalore', state: 'Karnataka', pincode: '560001', is_default: true },
  ]);
  mock.onGet(/\/customers\/[^/]+\/loyalty\//).reply(200, { points: 1250, tier: 'SILVER', next_tier_points: 2500 });
  mock.onGet(/\/customers\/[^/]+\/notes\//).reply(200, []);

  // ─── Logistics ──────────────────────────────────────────────────
  mock.onGet('/logistics/carriers/').reply(200, mockData.carriers);
  mock.onGet('/logistics/shipments/').reply(() => [200, paginate(mockData.shipments)]);
  mock.onPost('/logistics/shipments/').reply(201, mockData.shipments[0]);
  mock.onGet('/logistics/ndrs/').reply(200, paginate([]));
  mock.onGet('/logistics/manifests/').reply(200, []);
  mock.onPost('/logistics/manifests/').reply(201, { id: 'm1', manifest_number: 'MAN-001' });
  mock.onGet('/logistics/routing-rules/').reply(200, []);
  mock.onGet('/logistics/rate-cards/').reply(200, [
    { id: '1', name: 'Standard', carrier_id: '1', weight_slab: '0-500g', rate_paise: 3500 },
    { id: '2', name: 'Express', carrier_id: '2', weight_slab: '0-500g', rate_paise: 5500 },
  ]);
  mock.onGet('/logistics/stats/').reply(200, { total_shipments: 247, delivered: 198, in_transit: 32, exceptions: 8, ndr_pending: 9 });
  mock.onGet('/logistics/control-tower/').reply(200, { alerts: [], stats: {} });
  mock.onGet('/logistics/shipments/stats/').reply(200, { total: 247, delivered_rate: 0.82 });

  // ─── Returns ────────────────────────────────────────────────────
  mock.onGet('/returns/returns/').reply(() => [200, paginate(mockData.returns)]);
  mock.onGet(/\/returns\/returns\/[^/]+\//).reply(200, mockData.returns[0]);
  mock.onPatch(/\/returns\/returns\/[^/]+\//).reply(200, { ...mockData.returns[0], status: 'APPROVED' });
  mock.onPost(/\/returns\/returns\/[^/]+\/qc-grade\//).reply(200, {});
  mock.onPost(/\/returns\/returns\/[^/]+\/refund\//).reply(200, {});
  mock.onGet('/returns/policies/').reply(200, [
    { id: '1', name: 'Standard 7-day', return_window_days: 7, is_active: true },
    { id: '2', name: 'Extended 30-day', return_window_days: 30, is_active: false },
  ]);
  mock.onGet('/returns/analytics/').reply(200, { total_returns: 47, pending: 5, approved: 38, rejected: 4 });

  // ─── WMS ────────────────────────────────────────────────────────
  mock.onGet('/wms/warehouses/').reply(200, mockData.warehouses);
  mock.onGet('/wms/pick-tasks/').reply(() => [200, paginate(mockData.pickTasks)]);
  mock.onGet('/wms/cycle-counts/').reply(() => [200, mockData.cycleCounts]);
  mock.onPost('/wms/cycle-counts/').reply(201, mockData.cycleCounts[0]);
  mock.onGet('/wms/packing-stations/').reply(200, [
    { id: '1', name: 'Station A', warehouse_id: '1', is_active: true },
    { id: '2', name: 'Station B', warehouse_id: '1', is_active: true },
  ]);
  mock.onGet('/wms/putaway-tasks/').reply(200, paginate([]));
  mock.onGet('/wms/bins/').reply(200, paginate([]));
  mock.onGet('/wms/zones/').reply(200, paginate([]));
  mock.onGet('/wms/shifts/').reply(200, []);

  // ─── Vendors ────────────────────────────────────────────────────
  mock.onGet('/vendors/vendors/').reply(() => [200, paginate(mockData.vendors)]);
  mock.onGet(/\/vendors\/vendors\/[^/]+\//).reply(config => {
    const id = config.url?.split('/').filter(Boolean).pop();
    return [200, findById(mockData.vendors, id!) || mockData.vendors[0]];
  });
  mock.onGet('/vendors/purchase-orders/').reply(() => [200, paginate(mockData.purchaseOrders)]);
  mock.onPost('/vendors/purchase-orders/').reply(201, mockData.purchaseOrders[0]);
  mock.onPost(/\/vendors\/purchase-orders\/[^/]+\/approve\//).reply(200, {});
  mock.onPost(/\/vendors\/purchase-orders\/[^/]+\/cancel\//).reply(200, {});
  mock.onGet('/vendors/grns/').reply(200, paginate([]));
  mock.onGet('/vendors/invoices/').reply(200, paginate([]));
  mock.onGet(/\/vendors\/[^/]+\/scorecard\//).reply(200, { rating: 4.2, on_time_delivery: 0.87, quality_score: 0.91 });

  // ─── B2B ────────────────────────────────────────────────────────
  mock.onGet('/b2b/accounts/').reply(() => [200, paginate(mockData.b2bAccounts)]);
  mock.onGet('/b2b/quotes/').reply(() => [200, paginate(mockData.b2bQuotes)]);
  mock.onPost('/b2b/quotes/').reply(201, mockData.b2bQuotes[0]);
  mock.onGet('/b2b/invoices/').reply(200, paginate([]));
  mock.onGet('/b2b/approvals/').reply(200, paginate([]));
  mock.onGet('/b2b/price-tiers/').reply(200, []);

  // ─── Finance ────────────────────────────────────────────────────
  mock.onGet('/finance/invoices/').reply(() => [200, paginate(mockData.invoices)]);
  mock.onGet('/finance/tax-rules/').reply(200, mockData.taxRules);
  mock.onPost('/finance/tax-rules/').reply(201, mockData.taxRules[0]);
  mock.onGet('/finance/platform-settlements/').reply(() => [200, paginate(mockData.platformSettlements)]);
  mock.onGet('/finance/settlement-files/').reply(200, []);
  mock.onGet('/finance/carrier-reconciliations/').reply(200, paginate([]));
  mock.onGet('/finance/report-templates/').reply(200, paginate([
    { id: '1', name: 'Sales Summary', type: 'SALES', schedule: 'DAILY' },
    { id: '2', name: 'GST Report', type: 'GST', schedule: 'MONTHLY' },
    { id: '3', name: 'P&L Statement', type: 'FINANCE', schedule: 'MONTHLY' },
  ]));
  mock.onGet('/finance/report-runs/').reply(200, paginate([]));
  mock.onPost(/\/finance\/report-templates\/[^/]+\/run\//).reply(201, { id: 'run-1', status: 'COMPLETED', row_count: 247 });
  mock.onGet('/finance/gstn-config/').reply(200, { gstin: '29ABCDE1234F1Z5', username: 'nexusdemo', is_configured: true });
  mock.onGet('/finance/tds-entries/').reply(200, paginate([]));
  mock.onGet('/finance/gstr1/export/').reply(200, { invoices: [], total_taxable: 0 });
  mock.onGet('/finance/gstr3b/summary/').reply(200, { tax_payable: 0, itc_claimed: 0 });
  mock.onGet('/payments/cod-remittances/').reply(200, paginate([]));

  // ─── Marketplace ────────────────────────────────────────────────
  mock.onGet('/marketplace/channel-health/').reply(200, mockData.channelHealth);
  mock.onGet('/marketplace/sku-mappings/').reply(() => [200, paginate(mockData.skuMappings)]);
  mock.onPost('/marketplace/sku-mappings/').reply(201, mockData.skuMappings[0]);
  mock.onGet('/marketplace/pricing-rules/').reply(200, paginate([
    { id: '1', name: 'Amazon 5% markup', channel: 'AMAZON', rule_type: 'PERCENT', value: 5, is_active: true },
    { id: '2', name: 'Flipkart flat ₹50', channel: 'FLIPKART', rule_type: 'FLAT', value: 5000, is_active: true },
  ]));
  mock.onPost('/marketplace/pricing-rules/').reply(201, {});
  mock.onGet('/marketplace/channel-pnl/').reply(200, [
    { channel: 'AMAZON', revenue_paise: 4823000, orders: 156, margin_pct: 18.4 },
    { channel: 'FLIPKART', revenue_paise: 3124500, orders: 98, margin_pct: 15.2 },
    { channel: 'WEBSITE', revenue_paise: 2187300, orders: 67, margin_pct: 24.8 },
  ]);
  mock.onPost('/marketplace/sync-all/').reply(200, { started: true });
  mock.onGet('/marketplace/sync-logs/').reply(200, paginate([]));

  // ─── Engagement ─────────────────────────────────────────────────
  mock.onGet('/engagement/campaigns/').reply(() => [200, paginate(mockData.engagementCampaigns)]);
  mock.onGet('/engagement/loyalty-programs/').reply(200, mockData.loyaltyPrograms);
  mock.onGet('/engagement/customer-loyalty/').reply(200, paginate([]));
  mock.onGet('/engagement/templates/').reply(200, paginate([]));
  mock.onGet('/engagement/automation-flows/').reply(200, []);
  mock.onGet('/engagement/referral-codes/').reply(200, []);
  mock.onGet('/engagement/segments/').reply(200, paginate([]));

  // ─── Tickets ────────────────────────────────────────────────────
  mock.onGet('/tickets/').reply(() => [200, paginate(mockData.tickets)]);
  mock.onGet(/\/tickets\/[^/]+\/$/).reply(200, mockData.tickets[0]);
  mock.onPatch(/\/tickets\/[^/]+\//).reply(200, { ...mockData.tickets[0], status: 'IN_PROGRESS' });
  mock.onGet(/\/tickets\/[^/]+\/comments\//).reply(200, []);
  mock.onPost(/\/tickets\/[^/]+\/comments\//).reply(201, { id: '1', text: 'Comment added' });
  mock.onPost(/\/tickets\/[^/]+\/close\//).reply(200, {});
  mock.onPost(/\/tickets\/[^/]+\/escalate\//).reply(200, {});

  // ─── Zeron AI ───────────────────────────────────────────────────
  mock.onPost('/zeron/chat/').reply(200, {
    response: "I can help you with that! Based on your current inventory levels, I recommend restocking SKU-001 and SKU-007 as they're running low. Would you like me to create purchase orders automatically?",
    suggestions: ['Create PO for low stock', 'View inventory report', 'Check pending orders'],
  });
  mock.onGet('/zeron/tasks/usage/').reply(200, { tasks_used: 47, tasks_limit: 1000, reset_date: '2024-02-01' });
  mock.onGet('/zeron/growth-insights/').reply(200, {
    insights: [
      { title: 'Revenue up 23%', detail: 'January revenue exceeded target by ₹1.2L', category: 'REVENUE' },
      { title: '3 at-risk customers', detail: 'High-value customers showing reduced engagement', category: 'CUSTOMER' },
    ],
  });
  mock.onGet('/zeron/decisions/').reply(200, paginate([]));

  // ─── Flows ──────────────────────────────────────────────────────
  mock.onGet('/flow-definitions/').reply(() => [200, paginate(mockData.flowDefinitions)]);
  mock.onGet(/\/flow-definitions\/[^/]+\/$/).reply(200, mockData.flowDefinitions[0]);
  mock.onGet(/\/flow-definitions\/[^/]+\/statuses\//).reply(200, [
    { id: 's1', code: 'PENDING', label: 'Pending', color: '#f59e0b', is_initial: true },
    { id: 's2', code: 'PROCESSING', label: 'Processing', color: '#3b82f6', is_initial: false },
    { id: 's3', code: 'SHIPPED', label: 'Shipped', color: '#14b8a6', is_initial: false },
    { id: 's4', code: 'DELIVERED', label: 'Delivered', color: '#22c55e', is_initial: false },
  ]);
  mock.onGet(/\/flow-definitions\/[^/]+\/transitions\//).reply(200, [
    { id: 't1', from_status: 's1', to_status: 's2', label: 'Start Processing', requires_note: false },
    { id: 't2', from_status: 's2', to_status: 's3', label: 'Mark Shipped', requires_note: true },
  ]);
  mock.onGet(/\/flow-definitions\/[^/]+\/assignments\//).reply(200, []);

  // ─── Workflows ──────────────────────────────────────────────────
  mock.onGet('/workflow-rules/').reply(() => [200, paginate(mockData.workflowRules)]);
  mock.onGet(/\/workflow-rules\/[^/]+\//).reply(200, mockData.workflowRules[0]);
  mock.onGet('/workflow-executions/').reply(200, paginate([]));
  mock.onGet('/custom-triggers/').reply(200, []);
  mock.onGet('/workflow-rule-versions/').reply(200, paginate([]));

  // ─── Notifications ──────────────────────────────────────────────
  mock.onGet('/notification-templates/').reply(() => [200, paginate(mockData.notifications.templates)]);
  mock.onGet('/notifications/inbox/').reply(200, [
    { id: '1', title: 'Low stock alert', message: 'SKU-001 has only 3 units left', read: false, created_at: new Date().toISOString() },
    { id: '2', title: 'New B2B order', message: 'Sunrise Enterprises placed order ₹45,000', read: false, created_at: new Date().toISOString() },
  ]);
  mock.onGet('/notifications/').reply(200, paginate([]));
  mock.onPost('/notifications/inbox/mark-all-read/').reply(200, {});

  // ─── Settings ───────────────────────────────────────────────────
  mock.onGet('/settings/tenant/').reply(200, mockData.auth.user.tenant);
  mock.onPatch('/settings/tenant/').reply(200, mockData.auth.user.tenant);
  mock.onGet('/feature-flags/').reply(200, mockData.featureFlags);
  mock.onGet('/plugins/').reply(200, []);
  mock.onGet('/settings/').reply(200, {});
  mock.onPost('/settings/').reply(200, {});

  // ─── API Keys & Webhooks ────────────────────────────────────────
  mock.onGet('/api-keys/').reply(200, mockData.apiKeys);
  mock.onPost('/api-keys/').reply(201, {
    ...mockData.apiKeys[0],
    id: 'new-key',
    key: 'nxk_live_' + Math.random().toString(36).substr(2, 32),
  });
  mock.onDelete(/\/api-keys\//).reply(204);
  mock.onGet('/webhook-endpoints/').reply(200, mockData.webhooks);
  mock.onPost('/webhook-endpoints/').reply(201, mockData.webhooks[0]);
  mock.onPatch(/\/webhook-endpoints\//).reply(200, mockData.webhooks[0]);
  mock.onDelete(/\/webhook-endpoints\//).reply(204);
  mock.onPost(/\/webhook-endpoints\/[^/]+\/test\//).reply(200, { delivered: true });
  mock.onGet(/\/webhook-endpoints\/[^/]+\/delivery-logs\//).reply(200, []);

  // ─── Permissions ────────────────────────────────────────────────
  mock.onGet('/permissions/').reply(200, []);
  mock.onGet('/role-permissions/').reply(200, []);
  mock.onPost('/role-permissions/').reply(201, {});

  // ─── Security ───────────────────────────────────────────────────
  mock.onGet('/security-alerts/').reply(200, paginate([
    { id: '1', type: 'SUSPICIOUS_LOGIN', severity: 'MEDIUM', message: 'Login from new device', created_at: new Date().toISOString(), status: 'OPEN' },
  ]));
  mock.onGet('/security/ip-allowlist/').reply(200, []);

  // ─── Audit ──────────────────────────────────────────────────────
  mock.onGet('/audit-logs/').reply(200, paginate([
    { id: '1', action: 'ORDER_STATUS_CHANGED', user: 'admin@nexusoms.com', details: 'ORD-001 → PROCESSING', created_at: new Date().toISOString() },
    { id: '2', action: 'PRODUCT_UPDATED', user: 'admin@nexusoms.com', details: 'Product "Wireless Earbuds" price updated', created_at: new Date().toISOString() },
  ]));

  // ─── Search ─────────────────────────────────────────────────────
  mock.onGet('/search/').reply(config => {
    const q = (config.params?.q || '').toLowerCase();
    return [200, {
      orders: mockData.orders.filter((o: any) => o.order_number.toLowerCase().includes(q)).slice(0, 3),
      products: mockData.products.filter((p: any) => p.name.toLowerCase().includes(q)).slice(0, 3),
      customers: mockData.customers.filter((c: any) => c.name.toLowerCase().includes(q)).slice(0, 3),
    }];
  });

  // ─── POS ────────────────────────────────────────────────────────
  mock.onGet('/pos/sessions/').reply(() => [200, paginate(mockData.posSessions)]);
  mock.onPost('/pos/sessions/').reply(201, { ...mockData.posSessions[0], id: 'new-session' });
  mock.onPost(/\/pos\/sessions\/[^/]+\/close\//).reply(200, { ...mockData.posSessions[0], status: 'CLOSED' });
  mock.onPost(/\/pos\/sessions\/[^/]+\/cash-movement\//).reply(201, {});
  mock.onGet('/pos/sales/').reply(() => [200, paginate(mockData.posSales)]);
  mock.onPost('/pos/sales/').reply(201, mockData.posSales[0]);
  mock.onGet('/pos/click-collect/').reply(200, paginate([]));

  // ─── Promotions ─────────────────────────────────────────────────
  mock.onGet('/promotions/coupons/').reply(() => [200, paginate(mockData.promotionCoupons)]);
  mock.onPost('/promotions/coupons/').reply(201, mockData.promotionCoupons[0]);
  mock.onGet('/promotions/coupons/validate/').reply(200, { valid: true, discount_paise: 5000, coupon: mockData.promotionCoupons[0] });
  mock.onGet('/promotions/redemptions/').reply(200, paginate([]));

  // ─── Warranty ───────────────────────────────────────────────────
  mock.onGet('/warranty/records/').reply(() => [200, paginate(mockData.warrantyRecords)]);
  mock.onPost('/warranty/records/').reply(201, mockData.warrantyRecords[0]);
  mock.onGet('/warranty/claims/').reply(() => [200, paginate(mockData.warrantyClaims)]);
  mock.onPost('/warranty/claims/').reply(201, mockData.warrantyClaims[0]);
  mock.onGet('/warranty/expiry-batches/').reply(200, paginate([]));

  // ─── FastCommerce ───────────────────────────────────────────────
  mock.onGet('/fast-commerce/zones/').reply(() => [200, paginate(mockData.fastCommerceZones)]);
  mock.onPost('/fast-commerce/zones/').reply(201, mockData.fastCommerceZones[0]);
  mock.onGet('/fast-commerce/dark-stores/').reply(() => [200, paginate(mockData.darkStores)]);
  mock.onPost('/fast-commerce/dark-stores/').reply(201, mockData.darkStores[0]);
  mock.onGet('/fast-commerce/delivery-slots/').reply(200, paginate([]));
  mock.onGet('/fast-commerce/slot-availability/').reply(200, { available: true, slots: [] });
  mock.onGet('/fast-commerce/dark-store-inventory/').reply(200, paginate([]));

  // ─── ERP ────────────────────────────────────────────────────────
  mock.onGet('/erp/connections/').reply(200, mockData.erpConnections);
  mock.onGet('/erp/sync-logs/').reply(() => [200, paginate([])]);
  mock.onGet('/erp/mappings/').reply(() => [200, paginate([
    { id: '1', source_field: 'order.grand_total', target_field: 'voucher.amount', is_active: true },
    { id: '2', source_field: 'customer.name', target_field: 'party.name', is_active: true },
  ])]);
  mock.onPost('/erp/connections/').reply(201, mockData.erpConnections[0]);
  mock.onPost('/erp/connections/test/').reply(200, { connected: true, latency_ms: 45 });
  mock.onPost('/erp/sync/trigger/').reply(200, { job_id: 'job-1', status: 'STARTED' });

  // ─── External Integrations ──────────────────────────────────────
  mock.onGet('/integrations/tally/config/').reply(200, mockData.integrations.tally);
  mock.onPost('/integrations/tally/config/').reply(200, mockData.integrations.tally);
  mock.onPost('/integrations/tally/test/').reply(200, { connected: true, company: 'Nexus Demo Co' });
  mock.onGet('/integrations/tally/sync-logs/').reply(200, [
    { id: '1', status: 'SUCCESS', synced_at: '2024-01-15T10:30:00Z', records: 47 },
    { id: '2', status: 'SUCCESS', synced_at: '2024-01-14T10:30:00Z', records: 52 },
  ]);
  mock.onPost('/integrations/tally/trigger-sync/').reply(200, { started: true });
  mock.onGet('/integrations/payments/configs/').reply(200, mockData.integrations.payments);
  mock.onPost(/\/integrations\/payments\/[^/]+\/test\//).reply(200, { connected: true });
  mock.onGet('/integrations/whatsapp/config/').reply(200, mockData.integrations.whatsapp);
  mock.onPost('/integrations/whatsapp/test/').reply(200, { connected: true });
  mock.onPost('/integrations/whatsapp/sync-templates/').reply(200, { templates: 12, synced: true });
  mock.onGet('/integrations/whatsapp/templates/').reply(200, [
    { id: '1', name: 'order_confirmed', status: 'APPROVED' },
    { id: '2', name: 'shipment_update', status: 'APPROVED' },
    { id: '3', name: 'delivery_reminder', status: 'PENDING' },
  ]);
  mock.onGet('/integrations/ondc/config/').reply(200, mockData.integrations.ondc);
  mock.onGet('/integrations/ondc/catalog-stats/').reply(200, { total_products: 28, synced: 25, last_sync: '2024-01-15T08:00:00Z' });
  mock.onPost('/integrations/ondc/generate-keys/').reply(200, {
    public_key: 'MCowBQYDK2VuAyEA' + Math.random().toString(36).substr(2, 40),
    key_id: 'nexus-key-' + Date.now(),
  });
  mock.onGet('/integrations/').reply(200, []);

  // ─── Compliance & Bridges ───────────────────────────────────────
  mock.onPost('/compliance/dsar/export/').reply(200, { export_id: 'exp-1', status: 'QUEUED' });
  mock.onGet('/v1/bridges/woocommerce/status/').reply(200, { connected: false });

  // ─── Onboarding & Reports ───────────────────────────────────────
  mock.onGet('/settings/?namespace=onboarding_progress').reply(200, { value: { completed: true } });
  mock.onGet('/settings/?namespace=core').reply(200, { value: { onboarding_complete: true } });
  mock.onPost('/onboarding/sessions/').reply(201, { id: 'sess-1' });
  mock.onGet('/custom-reports/').reply(200, []);

  // ─── Catch-all: block passthrough to real backend ──────────────
  // Any unmatched request would hit the Vite proxy → Django with a fake token → 401 → logout loop.
  mock.onAny().reply((config) => {
    console.warn('[Mock API] Unmatched request intercepted:', config.method?.toUpperCase(), config.url);
    return [200, { results: [], count: 0, data: {}, items: [] }];
  });

  console.log('[Mock API] All routes registered. VITE_USE_MOCK=true');
}
