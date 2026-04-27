import axios from 'axios';
import type { AxiosInstance, AxiosError, AxiosRequestConfig } from 'axios';

// ─── Configuration ──────────────────────────────────────────────

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';
const TOKEN_KEY    = 'nexus_access_token';
const REFRESH_KEY  = 'nexus_refresh_token';

// ─── HTTP Client ────────────────────────────────────────────────

const client: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 30000,
  withCredentials: true,  // send httpOnly cookies on every request
});

// Request interceptor — attach JWT
client.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Response interceptor — auto-refresh token, unwrap data
let refreshPromise: Promise<string> | null = null;

client.interceptors.response.use(
  (response) => response.data,  // Unwrap: so api.foo.bar() returns data directly
  async (error: AxiosError) => {
    const original = error.config as AxiosRequestConfig & { _retry?: boolean };

    // 401: attempt refresh once
    if (error.response?.status === 401 && !original._retry && !original.url?.includes('/auth/')) {
      original._retry = true;
      try {
        if (!refreshPromise) {
          refreshPromise = axios
            .post(`${API_BASE_URL}/auth/cookie/refresh/`, {}, { withCredentials: true })
            .then((res) => {
              const access = res.data.access;
              if (access) localStorage.setItem(TOKEN_KEY, access);
              refreshPromise = null;
              return access;
            })
            .catch((err) => {
              refreshPromise = null;
              localStorage.removeItem(TOKEN_KEY);
              localStorage.removeItem(REFRESH_KEY);
              window.dispatchEvent(new CustomEvent('auth:logout'));
              throw err;
            });
        }
        const newToken = await refreshPromise;
        if (original.headers) original.headers.Authorization = `Bearer ${newToken}`;
        return client(original);
      } catch {
        return Promise.reject(error);
      }
    }

    return Promise.reject(error);
  }
);

// ─── Type Helpers ───────────────────────────────────────────────

interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

// Convenience: unwrapped client.get returns data, so these are typed as-is
const get  = <T = any>(url: string, config?: AxiosRequestConfig): Promise<T> => client.get(url, config) as any;
const post = <T = any>(url: string, data?: any, config?: AxiosRequestConfig): Promise<T> => client.post(url, data, config) as any;
const patch = <T = any>(url: string, data?: any): Promise<T> => client.patch(url, data) as any;
const put  = <T = any>(url: string, data?: any): Promise<T> => client.put(url, data) as any;
const del  = <T = any>(url: string): Promise<T> => client.delete(url) as any;

// ─── Auth ───────────────────────────────────────────────────────

export const auth = {
  login: (email: string, password: string) =>
    // Use cookie endpoint: sets httpOnly cookies + returns tokens in body for non-browser clients
    post('/auth/cookie/login/', { email, password }).then((r: any) => {
      if (r.access) {
        // Also write to localStorage as fallback for non-cookie flows (mobile, Postman)
        localStorage.setItem(TOKEN_KEY, r.access);
        if (r.refresh) {
          localStorage.setItem(REFRESH_KEY, r.refresh);
          sessionStorage.setItem(REFRESH_KEY, r.refresh);
        }
      }
      return r;  // May also return { challenge_token } if MFA required
    }),

  logout: () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_KEY);
    sessionStorage.removeItem(REFRESH_KEY);
    // Cookie logout clears httpOnly cookies server-side
    return post('/auth/cookie/logout/').catch(() => { /* ignore */ });
  },

  refreshToken: () =>
    // Cookie refresh: sends refresh cookie automatically (withCredentials), gets new access cookie
    post('/auth/cookie/refresh/', {}).then((r: any) => {
      if (r.access) localStorage.setItem(TOKEN_KEY, r.access);
      return r;
    }),

  getMe: () => get('/auth/me/'),

  // Password
  changePassword: (current_password: string, new_password: string) =>
    post('/auth/change-password/', { current_password, new_password }),
  requestPasswordReset: (email: string) =>
    post('/auth/password-reset-request/', { email }),
  confirmPasswordReset: (token: string, new_password: string) =>
    post('/auth/password-reset-confirm/', { token, new_password }),

  // MFA
  getMfaStatus: () => get('/auth/mfa/status/'),
  setupMfa: () => post('/auth/mfa/setup/'),                         // → { qr_code_data_url, secret }
  enrollMfa: (otp: string) => post('/auth/mfa/enroll/', { otp }),   // → { backup_codes: [] }
  disableMfa: (password: string) => post('/auth/mfa/disable/', { password }),
  regenerateBackupCodes: () => post('/auth/mfa/regenerate-backup/'),
  verifyMfaChallenge: (challenge_token: string, otp: string) =>
    post('/auth/mfa/verify/', { challenge_token, otp }),
};

// ─── Users ──────────────────────────────────────────────────────

export const users = {
  list: (params?: any) => get('/users/', { params }),
  get: (id: string) => get(`/users/${id}/`),
  create: (data: any) => post('/users/', data),
  update: (id: string, data: any) => patch(`/users/${id}/`, data),
  delete: (id: string) => del(`/users/${id}/`),

  invite: (email: string, role: string, first_name: string = '') =>
    post('/users/invite/', { email, role, first_name }),
  resendInvite: (id: string) => post(`/users/${id}/resend-invite/`),
  revokeInvite: (id: string) => post(`/users/${id}/revoke-invite/`),

  listRoles: () => get('/users/roles/'),
  updateRole: (id: string, role: string) => patch(`/users/${id}/`, { role }),

  // Session management (from current user)
  listSessions: () => get('/users/me/sessions/'),
  revokeSession: (id: string) => del(`/users/me/sessions/${id}/`),
  revokeAllOtherSessions: () => del('/users/me/sessions/revoke-all/'),

  // Legacy aliases used by Users.tsx
  getUsers: (params?: any) => get('/users/', { params }),
  createUser: (data: any) => post('/users/', data),
  updateUser: (id: string, data: any) => patch(`/users/${id}/`, data),
  deleteUser: (id: string) => del(`/users/${id}/`),
  activateUser: (id: string) => patch(`/users/${id}/`, { is_active: true }),
  deactivateUser: (id: string) => patch(`/users/${id}/`, { is_active: false }),
  resetPassword: (id: string, newPassword: string) =>
    post(`/users/${id}/reset-password/`, { new_password: newPassword }),
};

// ─── Orders ─────────────────────────────────────────────────────

export const orders = {
  list: (params?: any) => get('/orders/', { params }),
  get: (id: string) => get(`/orders/${id}/`),
  create: (data: any) => post('/orders/', data),
  update: (id: string, data: any) => patch(`/orders/${id}/`, data),

  // Transitions (Sprint 2)
  transition: (id: string, status: string, note?: string) =>
    post(`/orders/${id}/transition/`, { status, note }),

  cancel: (id: string, reason: string, note?: string) =>
    post(`/orders/${id}/cancel/`, { reason, note }),

  approveCancel: (id: string) => post(`/orders/${id}/approve-cancel/`),
  rejectCancel: (id: string, reason: string) =>
    post(`/orders/${id}/reject-cancel/`, { reason }),

  // Notes and priority
  addNote: (id: string, text: string, pinned = false) =>
    post(`/orders/${id}/notes/`, { text, pinned }),

  setPriority: (id: string, priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT') =>
    patch(`/orders/${id}/`, { priority }),

  addTag: (id: string, tag: string) => post(`/orders/${id}/tags/`, { tag }),
  removeTag: (id: string, tag: string) => del(`/orders/${id}/tags/${tag}/`),

  // Bulk operations
  bulkTransition: (order_ids: string[], status: string) =>
    post('/orders/bulk-transition/', { order_ids, status }),
  bulkCancel: (order_ids: string[], reason: string) =>
    post('/orders/bulk-cancel/', { order_ids, reason }),
  bulkAssignCarrier: (order_ids: string[], carrier_id: string) =>
    post('/orders/bulk-assign-carrier/', { order_ids, carrier_id }),

  // Search / filters
  searchByCustomer: (phone_or_email: string) =>
    get('/orders/', { params: { customer_search: phone_or_email } }),

  // B2B
  listB2B: (params?: any) => get('/orders/', { params: { ...params, is_b2b: true } }),

  // SLA
  getSLAAlerts: () => get('/orders/sla-alerts/'),

  // Custom flow status (Sprint 10)
  transitionFlow: (id: string, flow_status_code: string, note?: string) =>
    post(`/orders/${id}/transition-flow/`, { flow_status_code, note }),

  export: async (params?: Record<string, unknown>): Promise<Blob> => {
    const query = params ? '?' + new URLSearchParams(params as any).toString() : '';
    const token = localStorage.getItem(TOKEN_KEY) || '';
    const r = await fetch(`${API_BASE_URL}/orders/${query}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'text/csv' },
    });
    if (!r.ok) throw new Error('Export failed');
    return r.blob();
  },
};

// ─── RTO Management ─────────────────────────────────────────────

export const rto = {
  list: (params?: any) => get('/rto/', { params }),
  get: (id: string) => get(`/rto/${id}/`),
  create: (data: any) => post('/rto/', data),
  updateStatus: (id: string, data: { status: string; notes?: string }) =>
    post(`/rto/${id}/update_status/`, data),
  summary: () => get('/rto/summary/'),
};

// ─── Products ───────────────────────────────────────────────────

export const products = {
  list: (params?: any) => get('/products/', { params }),
  // Alias for legacy call sites
  getProducts: (params?: any) => get('/products/', { params }),
  get: (id: string) => get(`/products/${id}/`),
  create: (data: any) => post('/products/', data),
  update: (id: string, data: any) => patch(`/products/${id}/`, data),
  delete: (id: string) => del(`/products/${id}/`),
  archive: (id: string) => patch(`/products/${id}/`, { is_active: false }),

  // Variants
  listVariants: (productId: string) => get(`/products/${productId}/variants/`),
  createVariant: (productId: string, data: any) =>
    post(`/products/${productId}/variants/`, data),
  updateVariant: (productId: string, variantId: string, data: any) =>
    patch(`/products/${productId}/variants/${variantId}/`, data),
  deleteVariant: (productId: string, variantId: string) =>
    del(`/products/${productId}/variants/${variantId}/`),

  // Images
  uploadImage: (productId: string, file: File) => {
    const form = new FormData();
    form.append('image', file);
    return post(`/products/${productId}/images/`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  deleteImage: (productId: string, imageId: string) =>
    del(`/products/${productId}/images/${imageId}/`),

  // Categories
  listCategories: (params?: any) => get('/products/categories/', { params }),
  createCategory: (data: any) => post('/products/categories/', data),
  updateCategory: (id: string, data: any) => patch(`/products/categories/${id}/`, data),
  deleteCategory: (id: string) => del(`/products/categories/${id}/`),

  // Bulk operations
  bulkPriceUpdate: (data: any) => post('/products/bulk-price-update/', data),
  bulkStatus: (data: any) => post('/products/bulk-status/', data),
};

// ─── Inventory ──────────────────────────────────────────────────

export const inventory = {
  list: (params?: any) => get('/inventory/stock-balances/', { params }),
  get: (id: string) => get(`/inventory/stock-balances/${id}/`),

  // ✅ Fixed from Sprint 1
  getPlatform: (params?: any) => get('/inventory/platform-inventory/', { params }),
  getTransactions: (params?: any) => get('/inventory/inventory-transactions/', { params }),

  // Ledger (history)
  getLedger: (sku: string, params?: any) => get(`/inventory/stock-ledger/`, { params: { ...params, sku } }),

  // Adjustments
  adjust: (data: { sku: string; warehouse_id: string; quantity: number; reason: string; notes?: string; adjustment_type?: string }) =>
    post('/inventory/adjustments/', data),

  // Transfers
  listTransfers: (params?: any) => get('/inventory/transfer-orders/', { params }),
  createTransfer: (data: any) => post('/inventory/transfer-orders/', data),
  approveTransfer: (id: string) => post(`/inventory/transfer-orders/${id}/approve/`),
  cancelTransfer: (id: string) => post(`/inventory/transfer-orders/${id}/cancel/`),

  // Reorder rules
  listReorderRules: (params?: any) => get('/inventory/reorder-rules/', { params }),
  createReorderRule: (data: any) => post('/inventory/reorder-rules/', data),
  updateReorderRule: (id: string, data: any) => patch(`/inventory/reorder-rules/${id}/`, data),
  deleteReorderRule: (id: string) => del(`/inventory/reorder-rules/${id}/`),

  // Platform thresholds
  listPlatformThresholds: () => get('/inventory/platform-thresholds/'),
  setPlatformThreshold: (data: any) => post('/inventory/platform-thresholds/', data),

  // Stock balance update (threshold / reorder_point)
  updateStockBalance: (id: string, data: any) => patch('/inventory/stock-balances/' + id + '/', data),

  // Sync
  syncPlatform: (platform: string) => post('/inventory/sync/', { platform }),

  // Aging report (P19-B)
  getAgingReport: () => get('/inventory/aging-report/'),
};

// ─── Customers ──────────────────────────────────────────────────

export const customers = {
  list: (params?: any) => get('/customers/', { params }),
  get: (id: string) => get(`/customers/${id}/`),
  create: (data: any) => post('/customers/', data),
  update: (id: string, data: any) => patch(`/customers/${id}/`, data),

  // Lookup by phone/email
  lookup: (query: string) => get('/customers/lookup/', { params: { q: query } }),

  // Addresses
  listAddresses: (customerId: string) => get(`/customers/${customerId}/addresses/`),
  addAddress: (customerId: string, data: any) => post(`/customers/${customerId}/addresses/`, data),
  updateAddress: (customerId: string, addressId: string, data: any) =>
    patch(`/customers/${customerId}/addresses/${addressId}/`, data),
  deleteAddress: (customerId: string, addressId: string) =>
    del(`/customers/${customerId}/addresses/${addressId}/`),
  setDefaultAddress: (customerId: string, addressId: string) =>
    post(`/customers/${customerId}/addresses/${addressId}/set-default/`),

  // Order history
  getOrders: (customerId: string, params?: any) =>
    get(`/customers/${customerId}/orders/`, { params }),

  // Loyalty
  getLoyaltyBalance: (customerId: string) =>
    get(`/customers/${customerId}/loyalty/`),
  // Preserved from prior phase: loyalty tier management
  getLoyaltyTiers: (programId: string) => get(`/engagement/loyalty-programs/${programId}/tiers/`),
  updateLoyaltyTier: (programId: string, tierId: string, data: any) =>
    patch(`/engagement/loyalty-programs/${programId}/tiers/${tierId}/`, data),
  listCustomerLoyalty: (params?: any) => get('/engagement/customer-loyalty/', { params }),

  // Notes
  getNotes: (customerId: string) => get(`/customers/${customerId}/notes/`),
  addNote: (customerId: string, data: { text: string }) => post(`/customers/${customerId}/notes/`, data),
  deleteNote: (noteId: string) => del(`/customers/notes/${noteId}/`),

  // Segments
  listSegments: (params?: any) => get('/customers/segments/', { params }),
  createSegment: (data: any) => post('/customers/segments/', data),
  previewSegment: (data: any) => post('/customers/segments/preview/', data),
};

// ─── Payments ───────────────────────────────────────────────────

export const payments = {
  list: (params?: any) => get('/payments/', { params }),
  get: (id: string) => get(`/payments/${id}/`),
  capture: (data: any) => post('/payments/capture/', data),
  refund: (id: string, amount_paise?: number, reason?: string) =>
    post(`/payments/${id}/refund/`, { amount_paise, reason }),
  // Alias + COD remittances
  getPayments: (params?: any) => get('/payments/', { params }),
  getCODRemittances: (params?: any) => get('/payments/cod-remittances/', { params }),
};

// ─── Logistics ──────────────────────────────────────────────────

export const logistics = {
  listCarriers: () => get('/logistics/carriers/'),
  getCarrier: (id: string) => get(`/logistics/carriers/${id}/`),
  createCarrier: (data: any) => post('/logistics/carriers/', data),
  updateCarrier: (id: string, data: any) => patch(`/logistics/carriers/${id}/`, data),

  listShipments: (params?: any) => get('/logistics/shipments/', { params }),
  getShipment: (id: string) => get(`/logistics/shipments/${id}/`),
  createShipment: (data: any) => post('/logistics/shipments/', data),

  // NDR management
  listNDRs: (params?: any) => get('/logistics/ndrs/', { params }),
  reattemptNDR: (id: string, notes?: string) =>
    post(`/logistics/ndrs/${id}/reattempt/`, { notes }),
  convertToRTO: (id: string, reason: string) =>
    post(`/logistics/ndrs/${id}/rto/`, { reason }),

  // Manifests
  listManifests: () => get('/logistics/manifests/'),
  createManifest: (data: any) => post('/logistics/manifests/', data),
  closeManifest: (id: string) => post(`/logistics/manifests/${id}/close/`),

  // Routing rules
  listRoutingRules: () => get('/logistics/routing-rules/'),
  createRoutingRule: (data: any) => post('/logistics/routing-rules/', data),

  // Carrier API test
  testCarrier: (id: string) => post(`/logistics/carriers/${id}/test/`),

  // Preserved from prior phase: control tower, tracking, NDR update, rate cards, routing rule CRUD
  getStats: () => get('/logistics/stats/'),
  getControlTower: () => get('/logistics/control-tower/'),
  getShipmentTracking: (awb: string) => get(`/logistics/shipments/${awb}/tracking/`),
  updateNdr: (id: string, data: any) => patch(`/logistics/ndrs/${id}/`, data),
  listRateCards: (params?: any) => get('/logistics/rate-cards/', { params }),
  createRateCard: (data: any) => post('/logistics/rate-cards/', data),
  getRoutingRule: (id: string) => get(`/logistics/routing-rules/${id}/`),
  updateRoutingRule: (id: string, data: any) => patch(`/logistics/routing-rules/${id}/`, data),
  deleteRoutingRule: (id: string) => del(`/logistics/routing-rules/${id}/`),

  // Rate Card CRUD
  updateRateCard: (id: string, data: any) => patch(`/logistics/rate-cards/${id}/`, data),
  deleteRateCard: (id: string) => del(`/logistics/rate-cards/${id}/`),

  // Manifest PDF
  getManifestPdf: (id: string) => get(`/logistics/manifests/${id}/pdf/`),

  // P13 additions
  configureCarrier: (id: string, data: any) => patch(`/logistics/carriers/${id}/config/`, data),
  getShipmentLabel: (id: string) => get(`/logistics/shipments/${id}/label/`),

  // Shipment stats (P19-C)
  getShipmentStats: (params?: any) => get('/logistics/shipments/stats/', { params }),
};

// ─── Returns ────────────────────────────────────────────────────

export const returns = {
  list: (params?: any) => get('/returns/returns/', { params }),
  get: (id: string) => get(`/returns/returns/${id}/`),
  create: (data: any) => post('/returns/returns/', data),

  // ✅ Fixed from Sprint 1 (was wrong endpoint + wrong status case)
  approve: (id: string, notes?: string) =>
    patch(`/returns/returns/${id}/`, { status: 'APPROVED', notes }),
  reject: (id: string, reason: string) =>
    patch(`/returns/returns/${id}/`, { status: 'REJECTED', rejection_reason: reason }),

  submitQc: (id: string, grade: 'A' | 'B' | 'C', notes?: string) =>
    post(`/returns/returns/${id}/qc-grade/`, { grade, notes }),

  generateLabel: (id: string) => post(`/returns/${id}/generate-label/`),
  markReceived: (id: string) => post(`/returns/returns/${id}/mark-received/`),
  issueRefund: (id: string, amount_paise?: number) =>
    post(`/returns/returns/${id}/refund/`, { amount_paise }),

  // Policies
  listPolicies: () => get('/returns/policies/'),
  createPolicy: (data: any) => post('/returns/policies/', data),
  updatePolicy: (id: string, data: any) => patch(`/returns/policies/${id}/`, data),

  // ─── Compatibility aliases used by Returns.tsx UI ───
  getReturns: (params?: any) => get('/returns/returns/', { params }),
  getReturn: (id: string) => get(`/returns/returns/${id}/`),
  updateReturn: (id: string, data: any) => patch(`/returns/returns/${id}/`, data),
  qcGrade: (id: string, data: { grade: 'A' | 'B' | 'C'; notes?: string }) =>
    post(`/returns/returns/${id}/qc-grade/`, data),
  // P9-A: QC grading with full condition/can_relist/notes payload
  qcGradeFull: (id: string, data: { condition: string; can_relist: boolean; notes: string }) =>
    patch(`/returns/${id}/qc-grade/`, data),
  // P9-B: Process refund with method/amount/reason
  refund: (id: string, data: { refund_method: string; amount_paise: number; reason?: string }) =>
    post(`/returns/${id}/refund/`, data),
  processRefund: (id: string, amount_paise?: number) =>
    post(`/returns/returns/${id}/refund/`, amount_paise ? { amount_paise } : {}),
  getReturnPolicies: () => get('/returns/policies/'),
  getAnalytics: () => get('/returns/analytics/'),
};

// ─── WMS (Warehouse) ────────────────────────────────────────────

export const wms = {
  // Warehouses
  listWarehouses: () => get('/wms/warehouses/'),
  createWarehouse: (data: any) => post('/wms/warehouses/', data),

  // Zones & Bins
  listZones: (warehouseId: string) => get(`/wms/warehouses/${warehouseId}/zones/`),
  listBins: (params?: any) => get('/wms/bins/', { params }),

  // Pick tasks
  listPickTasks: (params?: any) => get('/wms/pick-tasks/', { params }),
  scanPickItem: (taskId: string, scanned_barcode: string) =>
    post(`/wms/pick-tasks/${taskId}/scan/`, { scanned_barcode }),
  completePickTask: (taskId: string) =>
    post(`/wms/pick-tasks/${taskId}/complete/`),

  // Cycle counts
  listCycleCounts: () => get('/wms/cycle-counts/'),
  createCycleCount: (data: any) => post('/wms/cycle-counts/', data),
  submitCount: (id: string, counts: any[]) =>
    post(`/wms/cycle-counts/${id}/submit/`, { counts }),

  // Packing stations
  listPackingStations: () => get('/wms/packing-stations/'),

  // Putaway
  listPutawayTasks: (params?: any) => get('/wms/putaway-tasks/', { params }),

  // Operator shifts
  listShifts: () => get('/wms/shifts/'),
  startShift: (data: any) => post('/wms/shifts/start/', data),
  endShift: (id: string) => post(`/wms/shifts/${id}/end/`),

  // ─── Compatibility aliases used by Warehouse.tsx UI ───
  getWarehouses: () => get('/wms/warehouses/'),
  getZones: (params?: any) => get('/wms/zones/', { params }),
  getBins: (params?: any) => get('/wms/bins/', { params }),
  getPickTasks: (params?: any) => get('/wms/pick-tasks/', { params }),
  getPackingStations: () => get('/wms/packing-stations/'),
  getCycleCounts: (params?: any) => get('/wms/cycle-counts/', { params }),
  getPutawayTasks: (params?: any) => get('/wms/putaway-tasks/', { params }),
  scanPickTask: (id: string, data: { barcode: string }) =>
    post(`/wms/pick-tasks/${id}/scan/`, { scanned_barcode: data.barcode }),
  printLabel: (id: string) => post(`/wms/pick-tasks/${id}/print-label/`),
};

// ─── Vendors ────────────────────────────────────────────────────

export const vendors = {
  list: (params?: any) => get('/vendors/vendors/', { params }),
  get: (id: string) => get(`/vendors/vendors/${id}/`),
  create: (data: any) => post('/vendors/vendors/', data),
  update: (id: string, data: any) => patch(`/vendors/vendors/${id}/`, data),

  approveKyc: (id: string) => post(`/vendors/vendors/${id}/approve-kyc/`),
  rejectKyc: (id: string, reason: string) => post(`/vendors/vendors/${id}/reject-kyc/`, { reason }),
  suspendKyc: (id: string, reason: string) => post(`/vendors/vendors/${id}/suspend-kyc/`, { reason }),

  // Documents
  listDocuments: (vendorId: string) => get(`/vendors/vendors/${vendorId}/documents/`),
  uploadDocument: (vendorId: string, doc_type: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    form.append('doc_type', doc_type);
    return post(`/vendors/vendors/${vendorId}/documents/`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },

  // Purchase Orders
  listPOs: (params?: any) => get('/vendors/purchase-orders/', { params }),
  getPO: (id: string) => get(`/vendors/purchase-orders/${id}/`),
  // Preserved aliases from prior phase
  getPurchaseOrders: (params?: any) => get('/vendors/purchase-orders/', { params }),
  createPO: (data: any) => post('/vendors/purchase-orders/', data),
  createPurchaseOrder: (data: any) => post('/vendors/purchase-orders/', data),
  approvePO: (id: string) => post(`/vendors/purchase-orders/${id}/approve/`),
  rejectPO: (id: string, data: { reason: string }) => post(`/vendors/purchase-orders/${id}/reject/`, data),
  cancelPO: (id: string, reason: string) => post(`/vendors/purchase-orders/${id}/cancel/`, { reason }),
  getScorecard: (id: string) => get(`/vendors/${id}/scorecard/`),

  // GRNs
  listGRNs: (params?: any) => get('/vendors/grns/', { params }),
  // Preserved aliases from prior phase
  getGrns: (params?: any) => get('/vendors/grns/', { params }),
  createGRN: (data: any) => post('/vendors/grns/', data),
  createGrn: (poId: string, data: any) => post(`/vendors/purchase-orders/${poId}/grn/`, data),

  // Vendor Invoices
  listInvoices: (params?: any) => get('/vendors/invoices/', { params }),
  // Preserved aliases from prior phase
  getVendorInvoices: (params?: any) => get('/vendors/invoices/', { params }),
  matchInvoice: (id: string) => post(`/vendors/invoices/${id}/match/`),
  runInvoiceMatch: (id: string) => post(`/vendors/invoices/${id}/match/`),
  approveInvoice: (id: string) => post(`/vendors/invoices/${id}/approve/`),

  // Vendor-uploaded products (approval flow)
  listVendorProducts: (params?: any) => get('/vendors/vendor-products/', { params }),
  approveVendorProduct: (id: string) => post(`/vendors/vendor-products/${id}/approve/`),
  rejectVendorProduct: (id: string, reason: string) =>
    post(`/vendors/vendor-products/${id}/reject/`, { reason }),

  // Financial ledger
  getLedger: (vendorId: string) => get(`/vendors/vendors/${vendorId}/ledger/`),
  recordPayment: (vendorId: string, data: any) =>
    post(`/vendors/vendors/${vendorId}/payments/`, data),
};

// ─── B2B ────────────────────────────────────────────────────────

export const b2b = {
  listAccounts: (params?: any) => get('/b2b/accounts/', { params }),
  // Preserved aliases from prior phase
  getAccounts: (params?: any) => get('/b2b/accounts/', { params }),
  getAccount: (id: string) => get(`/b2b/accounts/${id}/`),
  createAccount: (data: any) => post('/b2b/accounts/', data),
  updateAccount: (id: string, data: any) => patch(`/b2b/accounts/${id}/`, data),
  deleteAccount: (id: string) => del(`/b2b/accounts/${id}/`),
  updateCreditLimit: (id: string, credit_limit_paise: number) =>
    patch(`/b2b/accounts/${id}/`, { credit_limit_paise }),

  listQuotes: (params?: any) => get('/b2b/quotes/', { params }),
  // Preserved aliases from prior phase
  getQuotes: (params?: any) => get('/b2b/quotes/', { params }),
  createQuote: (data: any) => post('/b2b/quotes/', data),
  updateQuote: (id: string, data: any) => patch(`/b2b/quotes/${id}/`, data),
  deleteQuote: (id: string) => del(`/b2b/quotes/${id}/`),
  sendQuote: (id: string) => post(`/b2b/quotes/${id}/send/`),
  acceptQuote: (id: string) => post(`/b2b/quotes/${id}/accept/`),
  convertQuoteToOrder: (id: string) => post(`/b2b/quotes/${id}/convert/`),
  convertToOrder: (id: string) => post(`/b2b/quotes/${id}/convert-to-order/`),

  listInvoices: (params?: any) => get('/b2b/invoices/', { params }),
  // Preserved aliases from prior phase
  getInvoices: (params?: any) => get('/b2b/invoices/', { params }),
  recordPayment: (id: string, data: { amount_paid: number; payment_date?: string; notes?: string }) =>
    post(`/b2b/invoices/${id}/record-payment/`, data),
  consolidateInvoices: (data: { invoice_ids: string[] }) => post('/b2b/invoices/consolidate/', data),

  listApprovals: (params?: any) => get('/b2b/approvals/', { params }),
  // Preserved aliases from prior phase
  getApprovals: (params?: any) => get('/b2b/approvals/', { params }),
  approve: (id: string, notes?: string) => post(`/b2b/approvals/${id}/approve/`, { notes }),
  reject: (id: string, reason: string) => post(`/b2b/approvals/${id}/reject/`, { reason }),
  approveRequest: (id: string) => post(`/b2b/approvals/${id}/approve/`),
  rejectRequest: (id: string, reason: string) => post(`/b2b/approvals/${id}/reject/`, { reason }),

  listPriceTiers: (accountId?: string) =>
    get('/b2b/price-tiers/', { params: accountId ? { b2b_account: accountId } : undefined }),
  createPriceTier: (data: any) => post('/b2b/price-tiers/', data),
  updatePriceTier: (id: string, data: any) => patch(`/b2b/price-tiers/${id}/`, data),

  createApproval: (data: any) => post('/b2b/approvals/', data),
};

// ─── Finance ────────────────────────────────────────────────────

export const finance = {
  // ✅ Fixed from Sprint 1
  getStats: () => get('/finance/dashboard-stats/'),
  getDashboardStats: () => get('/finance/dashboard-stats/'),

  // Invoices
  listInvoices: (params?: any) => get('/finance/invoices/', { params }),
  getInvoice: (id: string) => get(`/finance/invoices/${id}/`),
  createInvoice: (data: any) => post('/finance/invoices/', data),
  generatePdf: (id: string) => post(`/finance/invoices/${id}/pdf/`),
  emailInvoice: (id: string, email: string) =>
    post(`/finance/invoices/${id}/email/`, { email }),
  cancelInvoice: (id: string, reason: string) =>
    post(`/finance/invoices/${id}/cancel/`, { reason }),
  markInvoicePaid: (id: string, amount_paise?: number) =>
    post(`/finance/invoices/${id}/mark-paid/`, amount_paise ? { amount_paise } : {}),

  // ✅ Fixed from Sprint 1
  getReconciliations: (params?: any) => get('/finance/carrier-reconciliations/', { params }),
  createReconciliationClaim: (id: string) =>
    post(`/finance/carrier-reconciliations/${id}/claim/`),
  settleReconciliation: (id: string, amount_paise: number) =>
    post(`/finance/carrier-reconciliations/${id}/settle/`, { amount_paise }),

  // Platform Settlements
  listPlatformSettlements: (params?: any) => get('/finance/platform-settlements/', { params }),

  // Settlement Files
  listSettlementFiles: () => get('/finance/settlement-files/'),
  uploadSettlementFile: (file: File, source: 'CARRIER' | 'PLATFORM', carrier_or_platform: string) => {
    const form = new FormData();
    form.append('file', file);
    form.append('source', source);
    form.append('carrier_or_platform', carrier_or_platform);
    return post('/finance/settlement-files/', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  processSettlementFile: (id: string) => post(`/finance/settlement-files/${id}/process/`),

  // Tax Rules
  listTaxRules: () => get('/finance/tax-rules/'),
  createTaxRule: (data: any) => post('/finance/tax-rules/', data),
  updateTaxRule: (id: string, data: any) => patch(`/finance/tax-rules/${id}/`, data),

  // Reports
  listReportTemplates: () => get('/finance/report-templates/'),
  getReportTemplate: (id: string) => get(`/finance/report-templates/${id}/`),
  createReportTemplate: (data: any) => post('/finance/report-templates/', data),
  updateReportTemplate: (id: string, data: any) => patch(`/finance/report-templates/${id}/`, data),
  deleteReportTemplate: (id: string) => del(`/finance/report-templates/${id}/`),
  runReport: (id: string, params?: any) =>
    post(`/finance/report-templates/${id}/run/`, params),

  listReportRuns: (templateId?: string) =>
    get('/finance/report-runs/', { params: templateId ? { template: templateId } : undefined }),
  getReportRun: (id: string) => get(`/finance/report-runs/${id}/`),

  // ─── Compatibility aliases used by the current Finance.tsx UI ───
  getInvoices: (params?: any) => get('/finance/invoices/', { params }),
  getCarrierReconciliations: (params?: any) =>
    get('/finance/carrier-reconciliations/', { params }),
  getPlatformSettlements: (params?: any) =>
    get('/finance/platform-settlements/', { params }),
  getTaxRules: () => get('/finance/tax-rules/'),
  getSettlementFiles: () => get('/finance/settlement-files/'),
  getCodReconciliation: () => get('/finance/cod-reconciliation/'),
  downloadInvoicePdf: (id: string) => `/api/finance/invoices/${id}/pdf/`,

  // ─── GSTR preview + export (Phase 2.5) ──────────────────────────
  previewGSTR1: (year: number, month: number) =>
    get('/finance/gstr1/export/', { params: { year, month, format: 'json' } }),
  previewGSTR3B: (year: number, month: number) =>
    get('/finance/gstr3b/summary/', { params: { year, month } }),
  previewGSTR9: (fy: string) =>
    get('/finance/gstr9/annual/', { params: { fy } }),

  exportGSTR1: (year: number, month: number) => {
    // Returns a ZIP — use the raw client so the browser can download it
    const url = `${API_BASE_URL}/finance/gstr1/export/?year=${year}&month=${month}`;
    const token = localStorage.getItem(TOKEN_KEY);
    return fetch(url, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => {
        if (!r.ok) throw new Error(`GSTR-1 export failed: ${r.status}`);
        const blob = await r.blob();
        const dlurl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = dlurl;
        a.download = `GSTR1_${year}-${String(month).padStart(2, '0')}.zip`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(dlurl);
      });
  },

  exportGSTR3B: (year: number, month: number) => {
    const url = `${API_BASE_URL}/finance/gstr3b/summary/?year=${year}&month=${month}&format=pdf`;
    const token = localStorage.getItem(TOKEN_KEY);
    return fetch(url, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => {
        if (!r.ok) throw new Error(`GSTR-3B export failed: ${r.status}`);
        const blob = await r.blob();
        const dlurl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = dlurl;
        a.download = `GSTR3B_${year}-${String(month).padStart(2, '0')}.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(dlurl);
      });
  },

  validateGSTR1: (year: number, month: number) =>
    get('/finance/gstr1/export/', { params: { year, month, format: 'json' } }),

  // ─── ITC reconciliation (Phase 2.5) ─────────────────────────────
  ingestGSTR2A: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return post('/finance/itc/ingest-2a/', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  matchITC: (year: number, month: number) =>
    post('/finance/itc/match/', { year, month }),

  // ─── E-Invoice Queue (Phase 2.7) ────────────────────────────────
  listEInvoiceQueue: (params?: any) =>
    get('/finance/invoices/', {
      params: { ...(params || {}), irn_status__in: 'PENDING_IRN,FAILED' },
    }),
  retryIRN: (invoiceId: string) =>
    post(`/finance/invoices/${invoiceId}/retry-irn/`),
  cancelIRN: (invoiceId: string, reason: string = '1') =>
    post(`/finance/invoices/${invoiceId}/cancel-irn/`, { reason }),

  // ─── GSTN Config (Phase 12) ─────────────────────────────────────
  getGSTNConfig: () => get('/finance/gstn-config/'),
  updateGSTNConfig: (data: any) => put('/finance/gstn-config/', data),

  // ─── TDS Entries (Phase 12) ─────────────────────────────────────
  listTDSEntries: (params?: any) => get('/finance/tds-entries/', { params }),

  // ─── TCS Reconciliation ─────────────────────────────────────────
  listTCSRecords: (params?: any) => get('/finance/tcs/', { params }),
  createTCSRecord: (data: any) => post('/finance/tcs/', data),
  getTCSSummary: () => get('/finance/tcs/summary/'),
  claimTCSRecord: (id: string, notes?: string) => post(`/finance/tcs/${id}/claim/`, notes ? { notes } : {}),
};

// ─── Marketplace ────────────────────────────────────────────────

export const marketplace = {
  getChannelHealth: () => get('/marketplace/channel-health/'),
  getSKUMappings: (params?: any) => get('/marketplace/sku-mappings/', { params }),
  createSKUMapping: (data: any) => post('/marketplace/sku-mappings/', data),
  updateSKUMapping: (id: string, data: any) => patch(`/marketplace/sku-mappings/${id}/`, data),
  deleteSKUMapping: (id: string) => del(`/marketplace/sku-mappings/${id}/`),
  syncSKU: (id: string) => post(`/marketplace/sku-mappings/${id}/sync/`),
  bulkMap: (data: any) => post('/marketplace/sku-mappings/bulk-map/', data),

  getChannelPnL: (params?: any) => get('/marketplace/channel-pnl/', { params }),
  // Alias
  getPnl: (params?: any) => get('/marketplace/channel-pnl/', { params }),
  // Sync all bridges / marketplaces at once
  syncAll: () => post('/marketplace/sync-all/', {}),
  syncChannel: (channel: string) => post(`/marketplace/sync/${channel}/`, {}),

  // P14-A: Per-channel sync config
  getSyncConfig: (channel: string) => get(`/marketplace/health/${channel}/sync-config/`),
  updateSyncConfig: (channel: string, data: any) => patch(`/marketplace/health/${channel}/sync-config/`, data),

  // P14-B: Pricing rules
  listPricingRules: (params?: any) => get('/marketplace/pricing-rules/', { params }),
  createPricingRule: (data: any) => post('/marketplace/pricing-rules/', data),
  updatePricingRule: (id: string, data: any) => patch(`/marketplace/pricing-rules/${id}/`, data),
  deletePricingRule: (id: string) => del(`/marketplace/pricing-rules/${id}/`),

  // Sync dashboard
  syncPlatform: (platform: string, direction: 'PUSH' | 'PULL' | 'BOTH' = 'BOTH') =>
    post(`/marketplace/sync/${platform}/`, { direction }),
  getSyncLogs: (params?: any) => get('/marketplace/sync-logs/', { params }),
  getSyncStatus: (logId: string) => get(`/marketplace/sync-logs/${logId}/sync-status/`),
};

// ─── Engagement ─────────────────────────────────────────────────

export const engagement = {
  // ✅ Fixed from Sprint 1
  listLoyaltyPrograms: () => get('/engagement/loyalty-programs/'),
  getLoyaltyProgram: (id: string) => get(`/engagement/loyalty-programs/${id}/`),
  updateLoyaltyProgram: (id: string, data: any) =>
    patch(`/engagement/loyalty-programs/${id}/`, data),

  getCustomerLoyalty: (customerId: string | { page_size?: number; customer?: string }) =>
    typeof customerId === 'string' 
      ? get(`/engagement/customer-loyalty/`, { params: { customer: customerId } })
      : get(`/engagement/customer-loyalty/`, { params: customerId }),
  addLoyaltyPoints: (customerId: string, points: number, reason: string) =>
    post('/engagement/loyalty-transactions/', { customer: customerId, points, reason, type: 'EARN' }),

  // Campaigns
  listCampaigns: (params?: any) => get('/engagement/campaigns/', { params }),
  createCampaign: (data: any) => post('/engagement/campaigns/', data),
  scheduleCampaign: (id: string, scheduled_at: string) =>
    post(`/engagement/campaigns/${id}/schedule/`, { scheduled_at }),
  pauseCampaign: (id: string) => post(`/engagement/campaigns/${id}/pause/`),
  sendCampaign: (id: string) => post(`/engagement/campaigns/${id}/send-now/`),

  // Campaign Analytics
  getCampaignAnalytics: (id: string) => get(`/engagement/campaigns/${id}/analytics/`),

  // Templates
  listTemplates: (params?: any) => get('/engagement/templates/', { params }),
  createTemplate: (data: any) => post('/engagement/templates/', data),
  updateTemplate: (id: string, data: any) => patch(`/engagement/templates/${id}/`, data),
  deleteTemplate: (id: string) => del(`/engagement/templates/${id}/`),

  // Automation flows (engagement-level, separate from WorkflowRule)
  listAutomationFlows: () => get('/engagement/automation-flows/'),
  toggleAutomationFlow: (id: string, active: boolean) =>
    patch(`/engagement/automation-flows/${id}/`, { is_active: active }),
  // Preserved from prior phase
  createAutomationFlow: (data: any) => post('/engagement/automation-flows/', data),

  // Segments (engagement-level, preserved from prior phase)
  listSegments: (params?: any) => get('/engagement/segments/', { params }),

  // Referrals
  listReferralCodes: () => get('/engagement/referral-codes/'),
  createReferralCode: (data: any) => post('/engagement/referral-codes/', data),
};

// ─── Tickets ────────────────────────────────────────────────────

export const tickets = {
  list: (params?: any) => get('/tickets/', { params }),
  get: (id: string) => get(`/tickets/${id}/`),
  create: (data: any) => post('/tickets/', data),
  update: (id: string, data: any) => patch(`/tickets/${id}/`, data),

  confirmVerdict: (id: string) => post(`/tickets/${id}/confirm-verdict/`),
  overrideVerdict: (id: string, choice: string, notes?: string) =>
    post(`/tickets/${id}/override/`, { choice, notes }),

  escalate: (id: string) => post(`/tickets/${id}/escalate/`),
  close: (id: string, resolution: string) => post(`/tickets/${id}/close/`, { resolution }),

  addComment: (id: string, text: string) => post(`/tickets/${id}/comments/`, { text }),
  listComments: (id: string) => get(`/tickets/${id}/comments/`),

  // Preserved from prior phase: AI verdict
  getAIVerdict: (id: string) => get(`/tickets/${id}/ai-verdict/`),
  applyAIVerdict: (id: string, action: 'confirm' | 'override', category?: string) =>
    post(`/tickets/${id}/apply-ai-verdict/`, { action, category }),
};

// ─── Zeron AI ───────────────────────────────────────────────────

export const zeron = {
  chat: (message: string, context?: any) =>
    post('/zeron/chat/', { message, context }),

  submitTask: (data: { task_type: string; input_json: any }) =>
    post('/zeron/tasks/', data),
  getTask: (id: string) => get(`/zeron/tasks/${id}/`),
  listTasks: (params?: any) => get('/zeron/tasks/', { params }),

  // ✅ Fixed from Sprint 1
  getUsage: () => get('/zeron/tasks/usage/'),

  getGrowthInsights: () => get('/zeron/growth-insights/'),

  // Demand forecast (Sprint 12)
  getDemandForecast: (sku: string) => get('/zeron/demand-forecast/', { params: { sku } }),

  // Decision log (Sprint 12)
  logDecision: (data: any) => post('/zeron/decisions/', data),
  listDecisions: (params?: any) => get('/zeron/decisions/', { params }),
};

// ─── Flows (Sprint 10) ──────────────────────────────────────────

export const flows = {
  list: (params?: any) => get('/flow-definitions/', { params }),
  get: (id: string) => get(`/flow-definitions/${id}/`),
  create: (data: any) => post('/flow-definitions/', data),
  update: (id: string, data: any) => patch(`/flow-definitions/${id}/`, data),
  delete: (id: string) => del(`/flow-definitions/${id}/`),
  publish: (id: string) => post(`/flow-definitions/${id}/publish/`),
  test: (id: string, payload: any) => post(`/flow-definitions/${id}/test/`, payload),

  // Statuses (nested)
  listStatuses: (flowId: string) => get(`/flow-definitions/${flowId}/statuses/`),
  createStatus: (flowId: string, data: any) =>
    post(`/flow-definitions/${flowId}/statuses/`, data),
  updateStatus: (flowId: string, statusId: string, data: any) =>
    patch(`/flow-definitions/${flowId}/statuses/${statusId}/`, data),
  deleteStatus: (flowId: string, statusId: string) =>
    del(`/flow-definitions/${flowId}/statuses/${statusId}/`),

  // Transitions (nested)
  listTransitions: (flowId: string) => get(`/flow-definitions/${flowId}/transitions/`),
  createTransition: (flowId: string, data: any) =>
    post(`/flow-definitions/${flowId}/transitions/`, data),
  updateTransition: (flowId: string, tId: string, data: any) =>
    patch(`/flow-definitions/${flowId}/transitions/${tId}/`, data),
  deleteTransition: (flowId: string, tId: string) =>
    del(`/flow-definitions/${flowId}/transitions/${tId}/`),

  // Assignments (nested)
  listAssignments: (flowId: string) => get(`/flow-definitions/${flowId}/assignments/`),
  setAssignment: (flowId: string, data: any) =>
    post(`/flow-definitions/${flowId}/assignments/`, data),
  deleteAssignment: (flowId: string, assignmentId: string) =>
    del(`/flow-definitions/${flowId}/assignments/${assignmentId}/`),

  // Helpers for Order detail panel (Sprint 11)
  getValidTransitionsForOrder: (orderId: string) =>
    get(`/orders/${orderId}/valid-transitions/`),
};

// ─── Workflows (Sprint 9) ───────────────────────────────────────

export const workflows = {
  // ✅ Fixed from Sprint 1 (was /workflows/rules/)
  list: (params?: any) => get('/workflow-rules/', { params }),
  get: (id: string) => get(`/workflow-rules/${id}/`),
  create: (data: any) => post('/workflow-rules/', data),
  update: (id: string, data: any) => patch(`/workflow-rules/${id}/`, data),
  delete: (id: string) => del(`/workflow-rules/${id}/`),

  test: (id: string, payload: any) => post(`/workflow-rules/${id}/test/`, payload),

  listExecutions: (params?: any) => get('/workflow-executions/', { params }),
  getExecution: (id: string) => get(`/workflow-executions/${id}/`),

  listVersions: (ruleId: string) =>
    get('/workflow-rule-versions/', { params: { rule: ruleId } }),

  // Custom triggers (Sprint 9 / 11)
  listCustomTriggers: () => get('/custom-triggers/'),
  createCustomTrigger: (data: any) => post('/custom-triggers/', data),
  publishCustomTrigger: (data: any) => post('/custom-triggers/publish/', data),
};

// ─── Notifications ──────────────────────────────────────────────

export const notifications = {
  listTemplates: (params?: any) => get('/notification-templates/', { params }),
  getTemplate: (id: string) => get(`/notification-templates/${id}/`),
  createTemplate: (data: any) => post('/notification-templates/', data),
  updateTemplate: (id: string, data: any) => patch(`/notification-templates/${id}/`, data),

  previewTemplate: (id: string, sample_data: any) =>
    post(`/notification-templates/${id}/preview/`, { sample_data }),
  testSend: (id: string, recipient: string) =>
    post(`/notification-templates/${id}/test-send/`, { recipient }),

  listLogs: (params?: any) => get('/notification-logs/', { params }),
  // Preserved from prior phase
  getDeliveryLogs: (params?: any) => get('/notifications/delivery-logs/', { params }),

  // Inbox (in-app notifications)
  listInbox: () => get('/notifications/inbox/'),
  markRead: (id: string) => post(`/notifications/inbox/${id}/read/`),
  markAllRead: () => post('/notifications/inbox/mark-all-read/'),

  // In-app bell notifications
  list: (params?: any) => get('/notifications/', { params }),
};

// ─── Global Search ──────────────────────────────────────────────

export const search = {
  query: (q: string, limit = 20) => get('/search/', { params: { q, limit } }),
};

// ─── Security ───────────────────────────────────────────────────

export const security = {
  getAlerts: (params?: any) => get('/security-alerts/', { params }),
  acknowledgeAlert: (id: string) => patch(`/security-alerts/${id}/`, { status: 'ACKNOWLEDGED' }),
  dismissAlert: (id: string) => post(`/security-alerts/${id}/dismiss/`),
  resolveAlert: (id: string, notes: string) => post(`/security-alerts/${id}/resolve/`, { notes }),

  // IP Allowlist (ENTERPRISE)
  getAllowlist: () => get('/security/ip-allowlist/'),
  addAllowlist: (data: { ip_cidr: string; label: string }) =>
    post('/security/ip-allowlist/', data),
  removeAllowlist: (id: string) => del(`/security/ip-allowlist/${id}/`),
  toggleAllowlist: (enabled: boolean) =>
    patch('/security/ip-allowlist/config/', { enabled }),
};

// ─── Audit ──────────────────────────────────────────────────────

export const audit = {
  list: (params?: any) => get('/audit-logs/', { params }),
  export: (params: any) => post('/audit-logs/export/', params),
};

// ─── Settings ───────────────────────────────────────────────────

export const settings = {
  list: () => get('/settings/'),
  get: (key: string) => get(`/settings/${key}/`),
  set: (key: string, value: any) =>
    patch(`/settings/${key}/`, { value }),

  getTenant: () => get('/settings/tenant/'),
  updateTenant: (data: any) => patch('/settings/tenant/', data),

  // Namespace-based settings (P17)
  saveSettings: (data: any) => post('/settings/', data),
  getSettings: (namespace: string) => get(`/settings/?namespace=${namespace}`),
  testEmail: (data: any) => post('/settings/test-email/', data),

  // Feature flags
  listFeatureFlags: () => get('/feature-flags/'),
  toggleFeatureFlag: (key: string, enabled: boolean) =>
    patch(`/feature-flags/${key}/`, { enabled }),
  // Preserved from prior phase
  createFeatureFlag: (data: any) => post('/feature-flags/', data),
  updateFeatureFlag: (key: string, data: any) => patch(`/feature-flags/${key}/`, data),
  deleteFeatureFlag: (key: string) => del(`/feature-flags/${key}/`),

  // Plugins
  listPlugins: () => get('/plugins/'),
  togglePlugin: (key: string, enabled: boolean) =>
    patch(`/plugins/${key}/`, { is_active: enabled }),

  getOnboardingProgress: () => get('/settings/?namespace=onboarding_progress'),
  updateOnboardingProgress: (data: { stepId: string; completed: boolean }) =>
    post('/settings/', { namespace: 'onboarding_progress', value: data }),
};

// ─── Bridges / WooCommerce ──────────────────────────────────────

export const bridges = {
  testWooCommerce: () => get('/v1/bridges/woocommerce/test/'),
  connectWooCommerce: (data: any) => post('/v1/bridges/woocommerce/connect/', data),
  getWooCommerceStatus: () => get('/v1/bridges/woocommerce/status/'),
};

// ─── Channel Integrations (Unified Hub) ──────────────────────────

export const channels = {
  listConnections: () => get('/channels/connections/'),
  createConnection: (data: any) => post('/channels/connections/', data),
  updateConnection: (id: string, data: any) => patch(`/channels/connections/${id}/`, data),
  deleteConnection: (id: string) => del(`/channels/connections/${id}/`),
  healthCheck: (id: string) => post(`/channels/connections/${id}/health_check/`),
  syncInventory: (id: string) => post(`/channels/connections/${id}/sync_inventory/`),
  registerWebhooks: (id: string) => post(`/channels/connections/${id}/register_webhooks/`),
  listSkuMappings: () => get('/channels/sku-mappings/'),
  createSkuMapping: (data: any) => post('/channels/sku-mappings/', data),
  listSyncJobs: () => get('/channels/sync-jobs/'),
  triggerSyncJob: (id: string) => post(`/channels/sync-jobs/${id}/trigger/`),
  getHealth: () => get('/channels/health/'),
};

// ─── External Integrations (P17-B) ─────────────────────────────

export const externalIntegrations = {
  connectZohoBooks: (data: any) => post('/integrations/zoho-books/connect/', data),
  getZohoBooksStatus: () => get('/integrations/zoho-books/status/'),
  disconnectZohoBooks: () => post('/integrations/zoho-books/disconnect/'),
  // Tally integration
  tally: {
    connect: (data: any) => post('/integrations/tally/connect/', data),
    getStatus: () => get('/integrations/tally/status/'),
    disconnect: () => post('/integrations/tally/disconnect/'),
    syncVouchers: () => post('/integrations/tally/sync/'),
    getLedgers: () => get('/integrations/tally/ledgers/'),
    getReport: () => get('/integrations/tally/report/'),
    getConfig: () => get('/integrations/tally/config/'),
    getSyncLogs: () => get('/integrations/tally/sync-logs/'),
    saveConfig: (data: any) => post('/integrations/tally/config/', data),
    testConnection: (data?: any) => post('/integrations/tally/test/', data),
    exportDayBook: (params?: any) => get('/integrations/tally/daybook/', { params }),
    triggerSync: () => post('/integrations/tally/trigger-sync/'),
  },
  // Payment gateway integrations
  payments: {
    connect: (provider: string, data: any) => post(`/integrations/payments/${provider}/connect/`, data),
    disconnect: (provider: string) => post(`/integrations/payments/${provider}/disconnect/`),
    getStatus: (provider: string) => get(`/integrations/payments/${provider}/status/`),
    getConfigs: () => get('/integrations/payments/configs/'),
    saveConfig: (provider: string, data: any) => post(`/integrations/payments/${provider}/config/`, data),
    testConnection: (provider: string, data?: any) => post(`/integrations/payments/${provider}/test/`, data),
    test: (provider: string, data: any) => post(`/integrations/payments/${provider}/test/`, data),
  },
  // WhatsApp integration
  whatsapp: {
    connect: (data: any) => post('/integrations/whatsapp/connect/', data),
    disconnect: () => post('/integrations/whatsapp/disconnect/'),
    getStatus: () => get('/integrations/whatsapp/status/'),
    sendMessage: (data: any) => post('/integrations/whatsapp/send/', data),
    sendTestMessage: (data: any) => post('/integrations/whatsapp/test-send/', data),
    getTemplates: () => get('/integrations/whatsapp/templates/'),
    syncTemplates: () => post('/integrations/whatsapp/sync-templates/'),
    getConfig: () => get('/integrations/whatsapp/config/'),
    saveConfig: (data: any) => post('/integrations/whatsapp/config/', data),
    testConnection: (data?: any) => post('/integrations/whatsapp/test/', data),
  },
  // ONDC integration
  ondc: {
    connect: (data: any) => post('/integrations/ondc/connect/', data),
    disconnect: () => post('/integrations/ondc/disconnect/'),
    getStatus: () => get('/integrations/ondc/status/'),
    getOrders: (params?: any) => get('/integrations/ondc/orders/', { params }),
    syncCatalog: () => post('/integrations/ondc/sync-catalog/'),
    getConfig: () => get('/integrations/ondc/config/'),
    getCatalogStats: () => get('/integrations/ondc/catalog-stats/'),
    generateKeys: () => post('/integrations/ondc/generate-keys/'),
    saveConfig: (data: any) => post('/integrations/ondc/config/', data),
  },
  // Generic list/save for custom integrations
  list: () => get('/integrations/'),
  save: (namespace: string, data: any) => post('/integrations/', { namespace, ...data }),
};

// ─── API Keys ───────────────────────────────────────────────────

export const apiKeys = {
  // ✅ Fixed from Sprint 1 (was /developers/api-keys/)
  list: () => get('/api-keys/'),
  get: (id: string) => get(`/api-keys/${id}/`),
  create: (data: { name: string; scopes: string[] }) =>
    post('/api-keys/', data),  // Response includes plaintext key ONCE
  revoke: (id: string) => del(`/api-keys/${id}/`),
  regenerate: (id: string) => post(`/api-keys/${id}/regenerate/`),
};

// ─── Webhooks ───────────────────────────────────────────────────

export const webhooks = {
  // ✅ Fixed from Sprint 1 (was /developers/webhooks/)
  list: () => get('/webhook-endpoints/'),
  get: (id: string) => get(`/webhook-endpoints/${id}/`),
  create: (data: { url: string; events: string[]; description?: string }) =>
    post('/webhook-endpoints/', data),
  update: (id: string, data: any) => patch(`/webhook-endpoints/${id}/`, data),
  delete: (id: string) => del(`/webhook-endpoints/${id}/`),

  test: (id: string) => post(`/webhook-endpoints/${id}/test/`),
  listDeliveryLogs: (id: string) => get(`/webhook-endpoints/${id}/delivery-logs/`),
  retry: (logId: string) => post(`/webhook-delivery-logs/${logId}/retry/`),
  // Preserved from prior phase
  getWebhookLogs: (webhookId: string, params?: any) =>
    get(`/webhook-endpoints/${webhookId}/logs/`, { params }),
};

// ─── Permissions ────────────────────────────────────────────────

export const permissions = {
  list: () => get('/permissions/'),

  listRolePermissions: (role: string) =>
    get('/role-permissions/', { params: { role } }),
  setRolePermission: (role: string, permission_key: string, granted: boolean) =>
    post('/role-permissions/', { role, permission_key, granted }),
};

// ─── Metrics (Dashboard) ───────────────────────────────────────

export const metrics = {
  // Prometheus scrape endpoint — text/plain, not for UI use
  scrape: () => get('/metrics/'),
};

// ─── Reports (preserved from prior phase) ───────────────────────

export const reports = {
  listTemplates: (params?: any) => get('/finance/report-templates/', { params }),
  getTemplate: (id: string) => get(`/finance/report-templates/${id}/`),
  createTemplate: (data: any) => post('/finance/report-templates/', data),
  updateTemplate: (id: string, data: any) => patch(`/finance/report-templates/${id}/`, data),
  deleteTemplate: (id: string) => del(`/finance/report-templates/${id}/`),
  run: (id: string, params?: any) => post(`/finance/report-templates/${id}/run/`, params),

  listRuns: (templateId?: string) =>
    get('/finance/report-runs/', { params: templateId ? { template: templateId } : undefined }),
  getRun: (id: string) => get(`/finance/report-runs/${id}/`),
  createRun: (templateId: string) => post('/finance/report-runs/', { template_id: templateId }),
  downloadRun: (id: string) => get(`/finance/report-runs/${id}/download/`, { responseType: 'blob' }),
  downloadReportRun: (id: string): Promise<{ blob: Blob; filename: string }> => {
    const token = localStorage.getItem(TOKEN_KEY) || '';
    return fetch(`${API_BASE_URL}/finance/report-runs/${id}/download/`, {
      headers: { Authorization: `Bearer ${token}`, Accept: '*/*' },
    }).then(async r => ({
      blob: await r.blob(),
      filename: r.headers.get('content-disposition')?.match(/filename="(.+)"/)?.[1] || `report_${id}.csv`,
    }));
  },

  // Export a template as Excel — posts filters, receives xlsx blob,
  // triggers a browser download and returns the filename used.
  exportExcel: async (id: string, params: Record<string, any> = {}, filename?: string) => {
    const res: Blob = await post(
      `/finance/report-templates/${id}/export/`,
      { format: 'xlsx', ...params },
      { responseType: 'blob' }
    );
    const name = filename || `report-${id}-${new Date().toISOString().slice(0, 10)}.xlsx`;
    const url = URL.createObjectURL(res);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return name;
  },

  // Bulk: export a selection of templates as a single multi-sheet xlsx.
  exportBulkExcel: async (templateIds: string[], params: Record<string, any> = {}) => {
    const res: Blob = await post(
      '/finance/report-templates/bulk-export/',
      { template_ids: templateIds, format: 'xlsx', ...params },
      { responseType: 'blob' }
    );
    const name = `reports-bundle-${new Date().toISOString().slice(0, 10)}.xlsx`;
    const url = URL.createObjectURL(res);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return name;
  },

  // Custom reports
  listCustomReports: () => get('/custom-reports/'),
  createCustomReport: (data: any) => post('/custom-reports/', data),
  updateCustomReport: (id: string, data: any) => patch(`/custom-reports/${id}/`, data),
  deleteCustomReport: (id: string) => del(`/custom-reports/${id}/`),
  runCustomReport: (id: string, params?: any) => post(`/custom-reports/${id}/run/`, params),
};

// ─── Developers (preserved from prior phase — convenience wrapper) ─

export const developers = {
  // API Keys
  getApiKeys: () => get('/api-keys/'),
  createApiKey: (data: { name: string; scopes?: string[] }) => post('/api-keys/', data),
  deleteApiKey: (id: string) => del(`/api-keys/${id}/`),

  // Webhooks
  getWebhooks: () => get('/webhook-endpoints/'),
  createWebhook: (data: { url: string; events: string[]; name?: string }) => post('/webhook-endpoints/', data),
  deleteWebhook: (id: string) => del(`/webhook-endpoints/${id}/`),
  getWebhookLogs: (webhookId: string, params?: any) => get(`/webhook-endpoints/${webhookId}/logs/`, { params }),
  getWebhookSecret: (id: string) => get(`/webhook-endpoints/${id}/secret/`),
  regenerateWebhookSecret: (id: string) => post(`/webhook-endpoints/${id}/regenerate-secret/`),
};

// ─── Compliance (DSAR / Consent / ToS) ──────────────────────────

export const compliance = {
  // Data Subject Access Requests
  exportCustomer: (customer_id: string) =>
    post('/compliance/dsar/export/', { customer_id }),
  eraseCustomer: (customer_id: string, reason: string) =>
    post('/compliance/dsar/erase/', { customer_id, reason }),

  // Consent tracking
  recordConsent: (data: {
    subject_type: string;
    subject_id: string;
    purpose: string;
    action: 'GRANTED' | 'REVOKED';
    version?: string;
    metadata?: Record<string, unknown>;
  }) => post('/compliance/consent/', data),

  getConsent: (params: {
    subject_type: string;
    subject_id: string;
    purpose: string;
  }) => get('/compliance/consent/', { params }),

  listConsentRecords: (params?: { subject_id?: string; purpose?: string; page_size?: number }) =>
    get('/compliance/consent/', { params }),

  // Terms of Service / Privacy Policy
  acceptTos: (document_type: string, version: string) =>
    post('/compliance/tos/accept/', { document_type, version }),
  getTosStatus: (document_type: string) =>
    get('/compliance/tos/status/', { params: { document_type } }),
};

// ─── Promotions (Coupons) ───────────────────────────────────────

export const promotions = {
  listCoupons: (params?: any) => get('/promotions/coupons/', { params }),
  getCoupon: (id: string) => get(`/promotions/coupons/${id}/`),
  createCoupon: (data: any) => post('/promotions/coupons/', data),
  updateCoupon: (id: string, data: any) => patch(`/promotions/coupons/${id}/`, data),
  deleteCoupon: (id: string) => del(`/promotions/coupons/${id}/`),
  validateCoupon: (code: string) => get('/promotions/coupons/validate/', { params: { code } }),
  
  listRedemptions: (params?: any) => get('/promotions/redemptions/', { params }),
  getRedemption: (id: string) => get(`/promotions/redemptions/${id}/`),
};

// ─── POS (Point of Sale) ────────────────────────────────────────

export const pos = {
  listSessions: (params?: any) => get('/pos/sessions/', { params }),
  getSession: (id: string) => get(`/pos/sessions/${id}/`),
  createSession: (data: any) => post('/pos/sessions/', data),
  closeSession: (id: string, data?: any) => post(`/pos/sessions/${id}/close/`, data),
  
  listSales: (params?: any) => get('/pos/sales/', { params }),
  getSale: (id: string) => get(`/pos/sales/${id}/`),
  createSale: (data: any) => post('/pos/sales/', data),
  
  cashMovement: (id: string, data: any) => post(`/pos/sessions/${id}/cash-movement/`, data),

  listClickCollect: (params?: any) => get('/pos/click-collect/', { params }),
  getClickCollect: (id: string) => get(`/pos/click-collect/${id}/`),
  updateClickCollect: (id: string, data: any) => patch(`/pos/click-collect/${id}/`, data),
  markPickedUp: (id: string) => post(`/pos/click-collect/${id}/pickup/`),
};

// ─── Warranty Management ────────────────────────────────────────

export const warranty = {
  listRecords: (params?: any) => get('/warranty/records/', { params }),
  getRecord: (id: string) => get(`/warranty/records/${id}/`),
  createRecord: (data: any) => post('/warranty/records/', data),
  updateRecord: (id: string, data: any) => patch(`/warranty/records/${id}/`, data),
  deleteRecord: (id: string) => del(`/warranty/records/${id}/`),
  
  listClaims: (params?: any) => get('/warranty/claims/', { params }),
  getClaim: (id: string) => get(`/warranty/claims/${id}/`),
  createClaim: (data: any) => post('/warranty/claims/', data),
  updateClaim: (id: string, data: any) => patch(`/warranty/claims/${id}/`, data),
  
  listExpiryBatches: (params?: any) => get('/warranty/expiry-batches/', { params }),
  notifyBatch: (id: string) => post(`/warranty/expiry-batches/${id}/notify/`),
};

// ─── Fast Commerce (Q-commerce) ─────────────────────────────────

export const fastCommerce = {
  listZones: (params?: any) => get('/fast-commerce/zones/', { params }),
  getZone: (id: string) => get(`/fast-commerce/zones/${id}/`),
  createZone: (data: any) => post('/fast-commerce/zones/', data),
  updateZone: (id: string, data: any) => patch(`/fast-commerce/zones/${id}/`, data),
  deleteZone: (id: string) => del(`/fast-commerce/zones/${id}/`),
  
  listDeliverySlots: (params?: any) => get('/fast-commerce/delivery-slots/', { params }),
  getSlotAvailability: (params?: any) => get('/fast-commerce/slot-availability/', { params }),
  
  listDarkStores: (params?: any) => get('/fast-commerce/dark-stores/', { params }),
  getDarkStore: (id: string) => get(`/fast-commerce/dark-stores/${id}/`),
  createDarkStore: (data: any) => post('/fast-commerce/dark-stores/', data),
  updateDarkStore: (id: string, data: any) => patch(`/fast-commerce/dark-stores/${id}/`, data),
  
  listDarkStoreInventory: (params?: any) => get('/fast-commerce/dark-store-inventory/', { params }),
  updateDSInventory: (id: string, data: any) => patch(`/fast-commerce/dark-store-inventory/${id}/`, data),
  createSlot: (data: any) => post('/fast-commerce/delivery-slots/', data),
  checkAvailability: (params: any) => get('/fast-commerce/slot-availability/', { params }),
};

// ─── ERP Integration ────────────────────────────────────────────

export const erp = {
  listSyncLogs: (params?: any) => get('/erp/sync-logs/', { params }),
  getSyncLog: (id: string) => get(`/erp/sync-logs/${id}/`),
  retrySync: (id: string) => post(`/erp/sync-logs/${id}/retry/`),

  listConnections: () => get('/erp/connections/'),
  testConnection: (data: any) => post('/erp/connections/test/', data),
  createConnection: (data: any) => post('/erp/connections/', data),

  triggerSync: (data: any) => post('/erp/sync/trigger/', data),
  getSyncJob: (jobId: string) => get(`/erp/sync/jobs/${jobId}/`),

  listMappings: (params?: any) => get('/erp/mappings/', { params }),
  getMapping: (id: string) => get(`/erp/mappings/${id}/`),
  createMapping: (data: any) => post('/erp/mappings/', data),
  updateMapping: (id: string, data: any) => patch(`/erp/mappings/${id}/`, data),
  deleteMapping: (id: string) => del(`/erp/mappings/${id}/`),
};

// ─── Product Import ─────────────────────────────────────────────

export const productImport = {
  upload: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return post('/import/upload/', form, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  start: (jobId: string, fieldMapping: Record<string, string>) =>
    post(`/import/${jobId}/start/`, { field_mapping: fieldMapping }),
  status: (jobId: string) => get(`/import/${jobId}/status/`),
  template: () => get('/import/template/', { responseType: 'blob' }),
  gtinLookup: (gtin: string) => post('/import/gtin-lookup/', { gtin }),
  gtinBulk: (gtins: string[]) => post('/import/gtin-bulk/', { gtins }),
};

// ─── Onboarding ─────────────────────────────────────────────────

export const onboarding = {
  createSession: () => post('/onboarding/sessions/'),
  getSession: (id: string) => get(`/onboarding/sessions/${id}/`),
  submitAnswer: (sessionId: string, data: { question_id: string; answer_value: unknown }) =>
    post(`/onboarding/sessions/${sessionId}/answers/`, data),
  classify: (sessionId: string) =>
    post(`/onboarding/sessions/${sessionId}/classify/`),
  generatePlan: (sessionId: string) =>
    post(`/onboarding/sessions/${sessionId}/generate-plan/`),
  executeStep: (sessionId: string, data: { step_id: string; credential_inputs?: Record<string, string> }) =>
    post(`/onboarding/sessions/${sessionId}/execute-step/`, data),
  completeSession: (sessionId: string) =>
    post(`/onboarding/sessions/${sessionId}/complete/`),
  getQuestion: (sessionId: string, questionId: string) =>
    get(`/onboarding/sessions/${sessionId}/questions/${questionId}/`),
  verifyChannel: (data: { platform: string; credentials: Record<string, string> }) =>
    post('/onboarding/channel-verify/', data),
};

export function streamOnboardingAiChat(
  data: { session_id?: string; question_id: string; answer_value: unknown; archetype?: string; answers_so_far?: Record<string, unknown> },
  onToken: (token: string) => void,
  onDone: () => void,
): AbortController {
  const ctrl = new AbortController();
  const token = localStorage.getItem(TOKEN_KEY) || '';
  fetch('/api/onboarding/ai-chat/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify(data),
    signal: ctrl.signal,
  }).then(async res => {
    if (!res.body) { onDone(); return; }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) { onDone(); break; }
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (line.startsWith('data: ')) {
          try {
            const parsed = JSON.parse(line.slice(6));
            if (parsed.type === 'token' && parsed.content) onToken(parsed.content);
            if (parsed.type === 'done') { onDone(); return; }
          } catch {}
        }
      }
    }
  }).catch(() => onDone());
  return ctrl;
}

// ─── Default Export ─────────────────────────────────────────────

// Raw HTTP helpers (exposed for pages that need to hit ad-hoc endpoints)
export { get, post, patch, put, del };

// Axios client instance (used by MockAdapter in test/dev mode)
export { client };

const api = {
  get,
  post,
  patch,
  put,
  del,
  auth,
  users,
  orders,
  rto,
  products,
  inventory,
  customers,
  payments,
  logistics,
  returns,
  wms,
  vendors,
  b2b,
  finance,
  marketplace,
  engagement,
  tickets,
  zeron,
  flows,
  workflows,
  notifications,
  search,
  security,
  audit,
  settings,
  apiKeys,
  webhooks,
  permissions,
  reports,
  developers,
  compliance,
  metrics,
  promotions,
  pos,
  warranty,
  fastCommerce,
  erp,
  bridges,
  channels,
  externalIntegrations,
  integrations: externalIntegrations,
  onboarding,
  productImport,
};

export default api;

// ─── Type Exports ───────────────────────────────────────────────

export type { PaginatedResponse };
