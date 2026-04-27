import { lazy } from 'react';

// Lazy load all page components for code splitting
export const LazyDashboard = lazy(() => import('../pages/Dashboard'));
export const LazyOrders = lazy(() => import('../pages/orders/Orders'));
export const LazyOrderDetailPanel = lazy(() => import('../pages/orders/OrderDetailPanel'));
export const LazyInventory = lazy(() => import('../pages/Inventory'));
export const LazyCustomers = lazy(() => import('../pages/customers/Customers'));
export const LazyProducts = lazy(() => import('../pages/products/Products'));
export const LazyWarehouse = lazy(() => import('../pages/warehouse/Warehouse'));
export const LazyLogistics = lazy(() => import('../pages/logistics/Logistics'));
export const LazyFinance = lazy(() => import('../pages/finance/Finance'));
export const LazyReturns = lazy(() => import('../pages/returns/Returns'));
export const LazyVendors = lazy(() => import('../pages/vendors/Vendors'));
export const LazyReports = lazy(() => import('../pages/reports/Reports'));
export const LazyZeron = lazy(() => import('../pages/zeron/Zeron'));
export const LazyMarketplace = lazy(() => import('../pages/marketplace/Marketplace'));
export const LazyB2B = lazy(() => import('../pages/b2b/B2B'));
export const LazyEngagement = lazy(() => import('../pages/engagement/Engagement'));
export const LazyTickets = lazy(() => import('../pages/tickets/Tickets'));
export const LazySettings = lazy(() => import('../pages/settings/Settings'));
export const LazyUsers = lazy(() => import('../pages/users/Users'));
export const LazyFlows = lazy(() => import('../pages/flows/Flows'));
export const LazyLogin = lazy(() => import('../pages/LoginScreen'));
export const LazyWorkflows = lazy(() => import('../pages/workflows/Workflows'));

// Missing modules - now added
export const LazyPromotions = lazy(() => import('../pages/promotions/Promotions'));
export const LazyPOS = lazy(() => import('../pages/pos/POS'));
export const LazyWarranty = lazy(() => import('../pages/warranty/Warranty'));
export const LazyFastCommerce = lazy(() => import('../pages/fastCommerce/FastCommerce'));
export const LazyERP = lazy(() => import('../pages/erp/ERP'));

// Sprint 15: Integration Hub - Lazy loaded integration components
export const LazyTallyIntegration = lazy(() => import('../integrations/TallyIntegration'));
export const LazyPaymentGateways = lazy(() => import('../integrations/PaymentGateways'));
export const LazyWhatsAppIntegration = lazy(() => import('../integrations/WhatsAppIntegration'));
export const LazyONDCIntegration = lazy(() => import('../integrations/ONDCIntegration'));

// RTO Management
export const LazyRTO = lazy(() => import('../pages/rto/RTO'));

// App Connections
export const LazyAppConnections = lazy(() => import('../pages/connections/AppConnections'));
