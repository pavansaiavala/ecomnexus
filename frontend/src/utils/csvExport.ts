import type { Order, Customer, Vendor, Product, Invoice, Payment } from '../types';
import { formatCurrency } from './formatters';
import { formatDate } from './dateUtils';

// Type for CSV data
type CSVValue = string | number | boolean | null | undefined;
type CSVRow = Record<string, CSVValue>;

// Convert data to CSV string
export const convertToCSV = (data: CSVRow[], headers?: string[]): string => {
  if (data.length === 0) return '';

  const columns = headers || Object.keys(data[0]);
  
  // Header row
  const headerRow = columns.join(',');
  
  // Data rows
  const rows = data.map(row => {
    return columns.map(col => {
      const value = row[col];
      
      // Handle null/undefined
      if (value === null || value === undefined) {
        return '';
      }
      
      // Convert to string and escape
      let str = String(value);
      
      // Escape quotes and wrap in quotes if contains comma, newline, or quote
      if (str.includes(',') || str.includes('\n') || str.includes('"')) {
        str = str.replace(/"/g, '""');
        str = `"${str}"`;
      }
      
      return str;
    }).join(',');
  });

  return [headerRow, ...rows].join('\n');
};

// Download CSV file
export const downloadCSV = (csvContent: string, filename: string): void => {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  
  // Handle IE/Edge
  if ((navigator as any).msSaveBlob) {
    (navigator as any).msSaveBlob(blob, filename);
  } else {
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = filename;
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
};

// Export orders to CSV
export const exportOrders = (orders: Order[]): void => {
  const data: CSVRow[] = orders.map(order => ({
    'Order ID': order.id,
    'Order Number': order.order_number,
    'Date': formatDate(order.placed_at, 'dd/MM/yyyy'),
    'Status': order.status,
    'Channel': order.channel,
    'Customer': `${order.customer?.first_name || ''} ${order.customer?.last_name || ''}`.trim() || 'N/A',
    'Email': order.customer?.email || 'N/A',
    'Items': order.line_items?.length || 0,
    'Subtotal': formatCurrency(order.subtotal).replace('₹', ''),
    'Tax': formatCurrency(order.tax_total).replace('₹', ''),
    'Shipping': formatCurrency(order.shipping_charge).replace('₹', ''),
    'Discount': formatCurrency(order.discount_total).replace('₹', ''),
    'Total': formatCurrency(order.grand_total).replace('₹', ''),
    'Payment Status': order.payment_status || 'N/A',
    'Payment Method': order.payment_method || 'N/A',
    'Shipping City': order.shipping_address?.city || 'N/A',
    'Placed At': formatDate(order.placed_at, 'dd/MM/yyyy HH:mm'),
  }));

  const csv = convertToCSV(data);
  const filename = `orders_${new Date().toISOString().split('T')[0]}.csv`;
  downloadCSV(csv, filename);
};

// Export customers to CSV
export const exportCustomers = (customers: Customer[]): void => {
  const data: CSVRow[] = customers.map(customer => ({
    'ID': customer.id,
    'Name': `${customer.first_name} ${customer.last_name}`.trim(),
    'Email': customer.email,
    'Phone': customer.phone || 'N/A',
    'Joined': formatDate(customer.created_at, 'dd/MM/yyyy'),
    'Total Orders': customer.total_orders || 0,
    'Lifetime Value': formatCurrency(customer.total_spent).replace('₹', ''),
    'Loyalty Points': customer.loyalty_points || 0,
    'Tags': customer.tags?.join('; ') || '',
    'Active': customer.is_active ? 'Yes' : 'No',
  }));

  const csv = convertToCSV(data);
  const filename = `customers_${new Date().toISOString().split('T')[0]}.csv`;
  downloadCSV(csv, filename);
};

// Export products to CSV
export const exportProducts = (products: Product[]): void => {
  const data: CSVRow[] = products.flatMap(product => {
    // Export each variant as a row
    return (product.variants || []).map(variant => ({
      'ID': product.id,
      'SKU': variant.sku,
      'Name': `${product.name} - ${variant.name}`,
      'Category': product.category?.name || 'Uncategorized',
      'Brand': product.brand || 'N/A',
      'Price': formatCurrency(variant.price).replace('₹', ''),
      'Compare At Price': variant.compare_at_price ? formatCurrency(variant.compare_at_price).replace('₹', '') : '',
      'Cost Price': variant.cost_price ? formatCurrency(variant.cost_price).replace('₹', '') : '',
      'Stock': variant.stock_quantity || 0,
      'Low Stock Threshold': variant.low_stock_threshold || 0,
      'Weight (g)': variant.weight || '',
      'Status': variant.is_active ? 'Active' : 'Inactive',
      'HSN': product.hsn_code || '',
      'GST %': product.tax_rate || 0,
      'Updated': formatDate(product.updated_at, 'dd/MM/yyyy'),
    }));
  });

  const csv = convertToCSV(data);
  const filename = `products_${new Date().toISOString().split('T')[0]}.csv`;
  downloadCSV(csv, filename);
};

// Export invoices to CSV
export const exportInvoices = (invoices: Invoice[]): void => {
  const data: CSVRow[] = invoices.map(invoice => ({
    'Invoice Number': invoice.invoice_number,
    'Order Number': invoice.order_number,
    'Date': formatDate(invoice.issued_at, 'dd/MM/yyyy'),
    'Subtotal': formatCurrency(invoice.subtotal).replace('₹', ''),
    'Tax': formatCurrency(invoice.tax_total).replace('₹', ''),
    'Discount': formatCurrency(invoice.discount_total).replace('₹', ''),
    'Total': formatCurrency(invoice.grand_total).replace('₹', ''),
    'PDF URL': invoice.pdf_url || '',
  }));

  const csv = convertToCSV(data);
  const filename = `invoices_${new Date().toISOString().split('T')[0]}.csv`;
  downloadCSV(csv, filename);
};

// Export payments to CSV
export const exportPayments = (payments: Payment[]): void => {
  const data: CSVRow[] = payments.map(payment => ({
    'ID': payment.id,
    'Date': formatDate(payment.created_at, 'dd/MM/yyyy'),
    'Order': payment.order_number || 'N/A',
    'Method': payment.method,
    'Gateway': payment.gateway || 'N/A',
    'Transaction ID': payment.transaction_id || '',
    'Amount': formatCurrency(payment.amount).replace('₹', ''),
    'Currency': payment.currency || 'INR',
    'Status': payment.status,
    'Paid At': payment.paid_at ? formatDate(payment.paid_at, 'dd/MM/yyyy HH:mm') : '',
  }));

  const csv = convertToCSV(data);
  const filename = `payments_${new Date().toISOString().split('T')[0]}.csv`;
  downloadCSV(csv, filename);
};

// Export vendors to CSV
export const exportVendors = (vendors: Vendor[]): void => {
  const data: CSVRow[] = vendors.map(vendor => ({
    'ID': vendor.id,
    'Name': vendor.name,
    'Contact': vendor.contact_name || 'N/A',
    'Email': vendor.email || 'N/A',
    'Phone': vendor.phone || 'N/A',
    'GSTIN': vendor.gstin || 'N/A',
    'Status': vendor.is_active ? 'Active' : 'Inactive',
    'KYC Status': vendor.kyc_status || 'Pending',
    'Outstanding': formatCurrency(vendor.outstanding_payable || 0).replace('₹', ''),
    'Payment Terms': vendor.payment_terms || 'N/A',
  }));

  const csv = convertToCSV(data);
  const filename = `vendors_${new Date().toISOString().split('T')[0]}.csv`;
  downloadCSV(csv, filename);
};

// Generic export function
export const exportToCSV = <T extends Record<string, any>>(
  items: T[],
  filename: string,
  fieldMapping: Record<string, (item: T) => CSVValue>
): void => {
  const data: CSVRow[] = items.map(item => {
    const row: CSVRow = {};
    Object.entries(fieldMapping).forEach(([key, getter]) => {
      row[key] = getter(item);
    });
    return row;
  });

  const csv = convertToCSV(data);
  downloadCSV(csv, filename);
};

export default {
  convertToCSV,
  downloadCSV,
  exportOrders,
  exportCustomers,
  exportProducts,
  exportInvoices,
  exportPayments,
  exportVendors,
  exportToCSV,
};
