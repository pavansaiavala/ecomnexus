import { useState, useEffect } from 'react';
import api from '../../services/api';
import type { Order } from '../../types';

function StatusBadge({ status }: { status: string }) {
  const statusStyles: Record<string, { bg: string; color: string; dot: string }> = {
    PENDING_PAYMENT: { bg: 'rgba(139,92,246,0.1)', color: '#6d28d9', dot: '#8b5cf6' },
    CONFIRMED: { bg: 'rgba(59,130,246,0.1)', color: '#1d4ed8', dot: '#3b82f6' },
    PROCESSING: { bg: 'rgba(245,158,11,0.1)', color: '#b45309', dot: '#f59e0b' },
    PACKED: { bg: 'rgba(139,92,246,0.1)', color: '#6d28d9', dot: '#8b5cf6' },
    SHIPPED: { bg: 'rgba(20,184,166,0.1)', color: '#0f766e', dot: '#14b8a6' },
    DELIVERED: { bg: 'rgba(34,197,94,0.1)', color: '#15803d', dot: '#22c55e' },
    CANCELLED: { bg: 'rgba(239,68,68,0.1)', color: '#b91c1c', dot: '#ef4444' },
  };
  
  const style = statusStyles[status] || statusStyles.PENDING_PAYMENT;
  const label = status.replace(/_/g, ' ');
  
  return (
    <span 
      className="inline-flex items-center gap-1 font-semibold"
      style={{
        padding: '4px 9px',
        borderRadius: '6px',
        fontSize: '11px',
        letterSpacing: '0.01em',
        background: style.bg,
        color: style.color
      }}
    >
      <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: style.dot }} />
      {label}
    </span>
  );
}

interface OrdersProps {
  initialSearch?: string;
}

export default function Orders({ initialSearch = '' }: OrdersProps) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState(initialSearch);

  useEffect(() => {
    fetchOrders();
    // Update search if initialSearch changes
    if (initialSearch) {
      setSearchQuery(initialSearch);
    }
  }, [initialSearch]);

  const fetchOrders = async () => {
    try {
      const response = await api.orders.getOrders({ page_size: 50 });
      setOrders(response.results);
    } catch (error) {
      console.error('Failed to fetch orders:', error);
    } finally {
      setLoading(false);
    }
  };

  const formatCurrency = (paise: number) => {
    return `₹${(paise / 100).toLocaleString('en-IN')}`;
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const filteredOrders = orders.filter(order => {
    const matchesStatus = statusFilter === 'all' || order.status.toLowerCase() === statusFilter.toLowerCase();
    const matchesSearch = !searchQuery || 
      order.order_number.toLowerCase().includes(searchQuery.toLowerCase()) ||
      order.customer?.first_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      order.customer?.last_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      order.customer?.phone?.includes(searchQuery);
    return matchesStatus && matchesSearch;
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-2 border-[var(--orange)] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="animate-fade-in" style={{ padding: '24px 28px 40px' }}>
      {/* Actions Bar */}
      <div className="flex items-center justify-between" style={{ marginBottom: '20px' }}>
        <div className="flex items-center gap-2">
          {['all', 'pending', 'confirmed', 'processing', 'shipped'].map((status) => (
            <button
              key={status}
              onClick={() => setStatusFilter(status)}
              className="cursor-pointer transition-all"
              style={{
                padding: '6px 14px',
                borderRadius: '20px',
                fontSize: '12px',
                fontWeight: 500,
                background: statusFilter === status ? 'var(--orange)' : '#fff',
                color: statusFilter === status ? '#fff' : 'var(--text-secondary)',
                border: '1px solid var(--cream3)'
              }}
            >
              {status.charAt(0).toUpperCase() + status.slice(1)}
            </button>
          ))}
          {/* Search Input */}
          <div className="flex items-center gap-2" style={{ marginLeft: '16px', position: 'relative' }}>
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '16px', height: '16px', position: 'absolute', left: '10px', color: 'var(--text-muted)' }}>
              <circle cx="9" cy="9" r="7"/><path d="M15 15l3 3"/>
            </svg>
            <input
              type="text"
              placeholder="Search orders..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                padding: '6px 12px 6px 32px',
                borderRadius: '20px',
                border: '1px solid var(--cream3)',
                fontSize: '12px',
                background: '#fff',
                color: 'var(--text-primary)',
                width: '200px'
              }}
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery('')}
                style={{ position: 'absolute', right: '8px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
              >
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '14px', height: '14px' }}>
                  <path d="M15 5L5 15M5 5l10 10"/>
                </svg>
              </button>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button 
            className="flex items-center gap-1.5 cursor-pointer transition-all"
            style={{
              padding: '8px 14px',
              borderRadius: '8px',
              fontSize: '12px',
              fontWeight: 600,
              background: '#fff',
              color: 'var(--text-secondary)',
              border: '1px solid var(--cream3)'
            }}
          >
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '14px', height: '14px' }}>
              <path d="M4 4h12v2L10 14 4 6V4z"/>
            </svg>
            Filter
          </button>
          <button 
            className="cursor-pointer transition-all"
            style={{
              padding: '8px 14px',
              borderRadius: '8px',
              fontSize: '12px',
              fontWeight: 600,
              background: '#fff',
              color: 'var(--text-secondary)',
              border: '1px solid var(--cream3)'
            }}
          >
            Export
          </button>
          <button 
            className="flex items-center gap-1.5 cursor-pointer transition-all"
            style={{
              padding: '8px 16px',
              borderRadius: '8px',
              fontSize: '12px',
              fontWeight: 600,
              background: 'var(--orange)',
              color: '#fff',
              border: 'none'
            }}
          >
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '14px', height: '14px' }}>
              <path d="M10 4v12M4 10h12"/>
            </svg>
            New Order
          </button>
        </div>
      </div>

      {/* Orders Table */}
      <div 
        style={{
          background: 'var(--card-bg)',
          border: '1px solid var(--card-border)',
          borderRadius: 'var(--radius)',
          boxShadow: 'var(--shadow)',
          overflow: 'hidden'
        }}
      >
        <div className="overflow-x-auto">
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'rgba(0,0,0,0.02)', borderBottom: '1px solid rgba(0,0,0,0.06)' }}>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Order</th>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Customer</th>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Channel</th>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Status</th>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Items</th>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Payment</th>
                <th style={{ padding: '10px 16px', textAlign: 'right', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Total</th>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Date</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '48px', height: '48px', margin: '0 auto 12px', opacity: 0.3 }}>
                      <rect x="3" y="5" width="14" height="12" rx="2"/>
                      <path d="M7 5V4a3 3 0 016 0v1"/>
                    </svg>
                    <p style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                      {searchQuery ? 'No orders match your search' : 'No orders found'}
                    </p>
                    <p style={{ fontSize: '12px' }}>
                      {searchQuery ? 'Try adjusting your filters or search terms' : 'Orders will appear here once they are created'}
                    </p>
                  </td>
                </tr>
              ) : (
                filteredOrders.map((order) => (
                  <tr 
                    key={order.id} 
                    className="cursor-pointer transition-colors"
                    style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(0,0,0,0.015)'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                  >
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ fontFamily: 'var(--mono)', fontSize: '12px', fontWeight: 700 }}>{order.order_number}</div>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ fontWeight: 500, fontSize: '13px' }}>
                        {order.customer?.first_name} {order.customer?.last_name}
                      </div>
                      <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '1px' }}>{order.customer?.phone}</div>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span 
                        className="inline-flex items-center gap-1 font-semibold"
                        style={{ 
                          padding: '4px 8px', 
                          borderRadius: '6px', 
                          fontSize: '11.5px',
                          background: 'var(--cream2)',
                          color: 'var(--text-secondary)'
                        }}
                      >
                        <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--purple)' }} />
                        {order.channel}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <StatusBadge status={order.status} />
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                        {order.line_items?.length || 0} items
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span 
                        className="font-semibold font-mono"
                        style={{ 
                          fontSize: '11px',
                          padding: '3px 7px',
                          borderRadius: '5px',
                          background: order.payment_status === 'PAID' ? 'rgba(34,197,94,0.1)' : 'rgba(245,158,11,0.12)',
                          color: order.payment_status === 'PAID' ? '#15803d' : '#b45309'
                        }}
                      >
                        {order.payment_method}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                      <span style={{ fontWeight: 700, fontSize: '13px', letterSpacing: '-0.2px' }}>{formatCurrency(order.grand_total)}</span>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{formatDate(order.created_at)}</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
