/**
 * Currency and Number Formatting Utilities
 * 
 * Backend stores all monetary values in paise (integer)
 * Display should be in rupees with ₹ symbol
 */

/**
 * Format currency from paise to rupees with ₹ symbol
 * @param paise - Amount in paise (1 rupee = 100 paise)
 * @returns Formatted string like "₹1,234.56"
 */
export const formatCurrency = (paise: number | null | undefined): string => {
  if (paise == null || isNaN(paise as number)) return '₹0.00';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
  }).format((paise as number) / 100);
};

/**
 * Format currency without symbol (for inputs)
 * @param paise - Amount in paise
 * @returns String like "1234.56"
 */
export const formatCurrencyInput = (paise: number | null | undefined): string => {
  if (paise === null || paise === undefined || isNaN(paise)) return '0.00';
  return (paise / 100).toFixed(2);
};

/**
 * Parse rupees input to paise for API
 * @param rupees - String or number in rupees
 * @returns Integer paise value
 */
export const parseCurrencyToPaise = (rupees: string | number): number => {
  const parsed = typeof rupees === 'string' ? parseFloat(rupees) : rupees;
  return isNaN(parsed) ? 0 : Math.round(parsed * 100);
};

/**
 * Format number with Indian number system (lakhs, crores)
 * @param num - Number to format
 * @returns Formatted string like "1,23,456"
 */
export const formatNumber = (num: number | null | undefined): string => {
  if (num === null || num === undefined || isNaN(num)) return '0';
  return num.toLocaleString('en-IN');
};

/**
 * Format quantity with unit
 * @param qty - Quantity value
 * @param unit - Unit suffix (optional)
 * @returns Formatted string
 */
export const formatQuantity = (qty: number | null | undefined, unit?: string): string => {
  if (qty === null || qty === undefined || isNaN(qty)) return unit ? `0 ${unit}` : '0';
  return unit ? `${qty.toLocaleString('en-IN')} ${unit}` : qty.toLocaleString('en-IN');
};

/**
 * Format percentage value
 * @param value - Percentage value (0-100)
 * @param decimals - Number of decimal places (default: 1)
 * @returns Formatted string like "12.5%"
 */
export const formatPercentage = (value: number | null | undefined, decimals = 1): string => {
  if (value === null || value === undefined || isNaN(value)) return '0%';
  return `${value.toFixed(decimals)}%`;
};

/**
 * Format date to Indian locale
 * @param date - Date string or Date object
 * @param options - Intl.DateTimeFormatOptions
 * @returns Formatted date string
 */
export const formatDate = (
  date: string | Date | null | undefined,
  options: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short', year: 'numeric' }
): string => {
  if (!date) return '—';
  const d = typeof date === 'string' ? new Date(date) : date;
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', options);
};

/**
 * Format date with time
 * @param date - Date string or Date object
 * @returns Formatted datetime string like "12 Jan 2024, 14:30"
 */
export const formatDateTime = (
  date: string | Date | null | undefined
): string => {
  return formatDate(date, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
};

/**
 * Format relative time (e.g., "2 hours ago")
 * @param date - Date string or Date object
 * @returns Relative time string
 */
export const formatRelativeTime = (date: string | Date | null | undefined): string => {
  if (!date) return '—';
  const d = typeof date === 'string' ? new Date(date) : date;
  if (isNaN(d.getTime())) return '—';
  
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffSecs = Math.floor(diffMs / 1000);
  const diffMins = Math.floor(diffSecs / 60);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);
  
  if (diffSecs < 60) return 'just now';
  if (diffMins < 60) return `${diffMins} minute${diffMins > 1 ? 's' : ''} ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
  if (diffDays < 7) return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;
  
  return formatDate(d);
};

/**
 * Format phone number to Indian format
 * @param phone - Phone number string
 * @returns Formatted like "+91 98765 43210"
 */
export const formatPhone = (phone: string | null | undefined): string => {
  if (!phone) return '—';
  const cleaned = phone.replace(/\D/g, '');
  if (cleaned.length === 10) {
    return `+91 ${cleaned.slice(0, 5)} ${cleaned.slice(5)}`;
  }
  if (cleaned.length === 12 && cleaned.startsWith('91')) {
    return `+${cleaned.slice(0, 2)} ${cleaned.slice(2, 7)} ${cleaned.slice(7)}`;
  }
  return phone;
};

/**
 * Truncate text with ellipsis
 * @param text - Text to truncate
 * @param maxLength - Maximum length
 * @returns Truncated string
 */
export const truncateText = (text: string | null | undefined, maxLength: number): string => {
  if (!text) return '';
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength)}...`;
};

/**
 * Format order number with prefix
 * @param orderNumber - Order number string
 * @returns Formatted order number
 */
export const formatOrderNumber = (orderNumber: string | null | undefined): string => {
  if (!orderNumber) return '—';
  return orderNumber;
};

/**
 * Format SKU for display
 * @param sku - SKU string
 * @returns Formatted SKU
 */
export const formatSKU = (sku: string | null | undefined): string => {
  if (!sku) return '—';
  return sku.toUpperCase();
};
