import axios, { type AxiosInstance, type AxiosRequestConfig } from 'axios';
import type {
  User,
  Order,
  Product,
  ProductCategory,
  Customer,
  Payment,
  Refund,
  Shipment,
  Carrier,
  Manifest,
  Invoice,
  Ticket,
  DashboardStats,
  PaginatedResponse,
  StockBucket,
  PlatformInventory,
  InventoryTransaction,
  CODRemittance,
  NDR,
  TaxRule,
  Reconciliation,
  Settlement,
  Return,
  NotificationTemplate,
  NotificationLog,
  Campaign,
  LoyaltyProgram,
  AuditLog,
  TenantSetting,
  ZeronTask,
  ZeronUsage,
  OrderStatus,
  SLAAlertsResponse,
} from '../types';

const TOKEN_KEY = 'nexus_access_token';
const REFRESH_KEY = 'nexus_refresh_token';

function getAccessToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}
function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_KEY);
}
function setTokens(access: string, refresh: string) {
  localStorage.setItem(TOKEN_KEY, access);
  localStorage.setItem(REFRESH_KEY, refresh);
}
function clearTokens() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

const client: AxiosInstance = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
});

client.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let isRefreshing = false;
let failedQueue: { resolve: (token: string) => void; reject: (err: unknown) => void }[] = [];

function processQueue(error: unknown, token: string | null) {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token!);
    }
  });
  failedQueue = [];
}

client.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config as AxiosRequestConfig & { _retry?: boolean };

    if (error.response?.status === 401 && !originalRequest._retry) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({
            resolve: (token: string) => {
              originalRequest.headers = { ...originalRequest.headers, Authorization: `Bearer ${token}` };
              resolve(client(originalRequest));
            },
            reject,
          });
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      const refresh = getRefreshToken();
      if (!refresh) {
        clearTokens();
        window.location.href = '/';
        return Promise.reject(error);
      }

      try {
        const { data } = await axios.post('/api/auth/refresh/', { refresh });
        setTokens(data.access, refresh);
        processQueue(null, data.access);
        originalRequest.headers = { ...originalRequest.headers, Authorization: `Bearer ${data.access}` };
        return client(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        clearTokens();
        window.location.href = '/';
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

// --- Helpers ---
type Params = Record<string, unknown>;

async function get<T>(url: string, params?: Params): Promise<T> {
  const { data } = await client.get<T>(url, { params });
  return data;
}

async function post<T>(url: string, body?: unknown): Promise<T> {
  const { data } = await client.post<T>(url, body);
  return data;
}

export async function put<T>(url: string, body?: unknown): Promise<T> {
  const { data } = await client.put<T>(url, body);
  return data;
}

async function patch<T>(url: string, body?: unknown): Promise<T> {
  const { data } = await client.patch<T>(url, body);
  return data;
}

async function del<T>(url: string): Promise<T> {
  const { data } = await client.delete<T>(url);
  return data;
}

// --- Auth ---
export const auth = {
  login: (email: string, password: string) =>
    post<{ access: string; refresh: string }>('/auth/login/', { email, password }).then((tokens) => {
      setTokens(tokens.access, tokens.refresh);
      return tokens;
    }),
  logout: () => {
    clearTokens();
  },
  refreshToken: async () => {
    const refresh = getRefreshToken();
    if (!refresh) throw new Error('No refresh token');
    const data = await post<{ access: string }>('/auth/refresh/', { refresh });
    setTokens(data.access, refresh);
    return data.access;
  },
  getMe: () => get<{ user: User; tenant: unknown }>('/auth/me/'),
};

// --- Orders ---
export const orders = {
  getOrders: (params?: Params) => get<PaginatedResponse<Order>>('/orders/', params),
  getOrder: (id: number) => get<Order>(`/orders/${id}/`),
  createOrder: (data: Partial<Order>) => post<Order>('/orders/', data),
  transitionOrder: (id: number, status: OrderStatus) => post<Order>(`/orders/${id}/transition/`, { status }),
  cancelOrder: (id: number, reason?: string) => post<Order>(`/orders/${id}/cancel/`, { reason }),
  getOrderStats: () => get<DashboardStats>('/orders/stats/'),
  getSLAAlerts: () => get<SLAAlertsResponse>('/orders/sla-alerts/'),
};

// --- Products ---
export const products = {
  getProducts: (params?: Params) => get<PaginatedResponse<Product>>('/products/', params),
  getProduct: (id: number) => get<Product>(`/products/${id}/`),
  createProduct: (data: Partial<Product>) => post<Product>('/products/', data),
  updateProduct: (id: number, data: Partial<Product>) => patch<Product>(`/products/${id}/`, data),
  deleteProduct: (id: number) => del<void>(`/products/${id}/`),
};

// --- Categories ---
export const categories = {
  getCategories: (params?: Params) => get<PaginatedResponse<ProductCategory>>('/categories/', params),
  getCategoryTree: () => get<ProductCategory[]>('/categories/tree/'),
  createCategory: (data: Partial<ProductCategory>) => post<ProductCategory>('/categories/', data),
};

// --- Inventory ---
export const inventory = {
  getStockBuckets: (params?: Params) => get<PaginatedResponse<StockBucket>>('/inventory/stock-buckets/', params),
  getPlatformInventory: (params?: Params) => get<PaginatedResponse<PlatformInventory>>('/inventory/platform/', params),
  getTransactions: (params?: Params) => get<PaginatedResponse<InventoryTransaction>>('/inventory/transactions/', params),
};

// --- Customers ---
export const customers = {
  getCustomers: (params?: Params) => get<PaginatedResponse<Customer>>('/customers/', params),
  getCustomer: (id: number) => get<Customer>(`/customers/${id}/`),
  lookupByPhone: (phone: string) => get<Customer[]>('/customers/lookup/', { phone }),
};

// --- Payments ---
export const payments = {
  getPayments: (params?: Params) => get<PaginatedResponse<Payment>>('/payments/', params),
  getRefunds: (params?: Params) => get<PaginatedResponse<Refund>>('/payments/refunds/', params),
  getCODRemittances: (params?: Params) => get<PaginatedResponse<CODRemittance>>('/payments/cod-remittances/', params),
};

// --- Logistics ---
export const logistics = {
  getShipments: (params?: Params) => get<PaginatedResponse<Shipment>>('/logistics/shipments/', params),
  getCarriers: (params?: Params) => get<PaginatedResponse<Carrier>>('/logistics/carriers/', params),
  getManifests: (params?: Params) => get<PaginatedResponse<Manifest>>('/logistics/manifests/', params),
  getNdrs: (params?: Params) => get<PaginatedResponse<NDR>>('/logistics/ndrs/', params),
  updateNdr: (id: string, data: { action?: string }) => patch(`/logistics/ndrs/${id}/`, data),
};

// --- Finance ---
export const finance = {
  getInvoices: (params?: Params) => get<PaginatedResponse<Invoice>>('/finance/invoices/', params),
  getInvoice: (id: string) => get<Invoice>(`/finance/invoices/${id}/`),
  getInvoiceStats: () => get<{ totalInvoiced: number; totalGst: number; issued: number; paid: number }>('/finance/stats/'),
  markInvoicePaid: (id: string) => post(`/finance/invoices/${id}/mark-paid/`, {}),
  downloadInvoicePdf: (id: string) => `/api/finance/invoices/${id}/pdf/`,
  getPayments: (params?: Params) => get<PaginatedResponse<Payment>>('/payments/', params),
  getReconciliation: (params?: Params) => get<PaginatedResponse<Reconciliation>>('/finance/reconciliations/', params),
  getTaxRules: (params?: Params) => get<PaginatedResponse<TaxRule>>('/finance/tax-rules/', params),
  getSettlements: (params?: Params) => get<PaginatedResponse<Settlement>>('/finance/settlements/', params),
};

// --- Tickets ---
export const tickets = {
  getTickets: (params?: Params) => get<PaginatedResponse<Ticket>>('/tickets/', params),
  createTicket: (data: Partial<Ticket>) => post<Ticket>('/tickets/', data),
  confirmTicket: (id: number) => post<Ticket>(`/tickets/${id}/confirm/`),
  overrideTicket: (id: number, data: { resolution: string }) => post<Ticket>(`/tickets/${id}/override/`, data),
};

// --- Notifications ---
export const notifications = {
  getTemplates: (params?: Params) => get<PaginatedResponse<NotificationTemplate>>('/notifications/templates/', params),
  getLogs: (params?: Params) => get<PaginatedResponse<NotificationLog>>('/notifications/logs/', params),
};

// --- Returns ---
export const returns = {
  getReturns: (params?: Params) => get<PaginatedResponse<Return>>('/returns/', params),
  getReturn: (id: string) => get<Return>(`/returns/${id}/`),
  createReturn: (data: Partial<Return>) => post<Return>('/returns/', data),
  updateReturn: (id: string, data: Partial<Return>) => patch<Return>(`/returns/${id}/`, data),
  approveReturn: (id: number) => post<Return>(`/returns/${id}/approve/`),
  submitQC: (id: string, data: { condition?: string; notes?: string; decision?: string }) => post(`/returns/${id}/qc/`, data),
  processRefund: (id: string) => post(`/returns/${id}/refund/`, {}),
  qcPass: (id: number) => post<Return>(`/returns/${id}/qc-pass/`),
};

// --- Engagement ---
export const engagement = {
  getCampaigns: (params?: Params) => get<PaginatedResponse<Campaign>>('/engagement/campaigns/', params),
  getLoyaltyPrograms: (params?: Params) => get<PaginatedResponse<LoyaltyProgram>>('/engagement/loyalty/', params),
};

// --- Zeron AI ---
export const zeron = {
  submitTask: (data: { task_type: string; prompt: string }) => post<ZeronTask>('/zeron/tasks/', data),
  getUsage: () => get<ZeronUsage>('/zeron/usage/'),
};

// --- Settings ---
export const settings = {
  get: (key: string) => get(`/settings/${key}/`),
  getTenantSettings: (params?: Params) => get<PaginatedResponse<TenantSetting>>('/settings/', params),
  save: (key: string, data: unknown) => post(`/settings/${key}/`, data),
  updateSetting: (id: number, data: { value: string }) => patch<TenantSetting>(`/settings/${id}/`, data),
};

// --- Users ---
export const users = {
  getUsers: (params?: Params) => get<PaginatedResponse<User>>('/users/', params),
  getUser: (id: string) => get<User>(`/users/${id}/`),
  createUser: (data: Partial<User> & { password: string }) => post<User>('/users/', data),
  updateUser: (id: string, data: Partial<User>) => patch<User>(`/users/${id}/`, data),
  deleteUser: (id: string) => del<void>(`/users/${id}/`),
  deactivateUser: (id: string) => post<User>(`/users/${id}/deactivate/`, {}),
  activateUser: (id: string) => post<User>(`/users/${id}/activate/`, {}),
  resetPassword: (id: string, newPassword: string) => post<void>(`/users/${id}/reset-password/`, { newPassword }),
  changeRole: (id: number, role: string) => patch<User>(`/users/${id}/`, { role }),
};

// --- Audit Logs ---
export const audit = {
  getLogs: (params?: Params) => get<PaginatedResponse<AuditLog>>('/audit-logs/', params),
};

// --- Vendors ---
export const vendors = {
  getVendors: (params?: Params) => get<PaginatedResponse<any>>('/vendors/', params),
  createVendor: (data: unknown) => post('/vendors/', data),
};

// --- Workflows ---
export const workflows = {
  getRules: (params?: Params) => get<PaginatedResponse<any>>('/workflows/rules/', params),
  toggleRule: (id: string, isActive: boolean) => patch(`/workflows/rules/${id}/`, { isActive }),
};

// --- Developers ---
export const developers = {
  getApiKeys: () => get<any[]>('/developers/api-keys/'),
  getWebhooks: () => get<any[]>('/developers/webhooks/'),
};

const api = {
  auth,
  orders,
  products,
  categories,
  inventory,
  customers,
  payments,
  logistics,
  finance,
  tickets,
  notifications,
  returns,
  engagement,
  zeron,
  settings,
  users,
  audit,
  vendors,
  workflows,
  developers,
};

export default api;
