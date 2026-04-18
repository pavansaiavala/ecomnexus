import { useState, useEffect, useCallback } from 'react';
import { Loader2, Search, Package, AlertCircle } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';
import type { Order, SLAAlert } from '../../types';
import OrderDetailPanel from './OrderDetailPanel';
import { formatCurrency } from '../../utils/formatters';
import { OrderRiskBadge } from '../../components/ui/AIBadge';
import SLABadge from '../../components/ui/SLABadge';
import { computeSlaBadge } from '../../lib/slaUtils';

interface OrdersProps {
  initialSearch?: string;
}

const TABS = [
  { value: 'all',           label: 'All' },
  { value: 'confirmed',     label: 'New' },
  { value: 'processing',    label: 'Processing' },
  { value: 'packed',        label: 'Ready' },
  { value: 'shipped',       label: 'Shipped' },
  { value: 'delivered',     label: 'Delivered' },
  { value: 'rto_initiated', label: 'Returns' },
  { value: 'cancelled',     label: 'Cancelled' },
];

const STATUS_COLORS: Record<string, { bg: string; color: string }> = {
  PENDING_PAYMENT:    { bg: 'rgba(245,158,11,0.1)',  color: 'var(--amber)' },
  CONFIRMED:          { bg: 'rgba(59,130,246,0.1)',  color: 'var(--blue)' },
  PROCESSING:         { bg: 'rgba(255,107,53,0.1)',  color: 'var(--orange)' },
  PACKED:             { bg: 'rgba(20,184,166,0.1)',  color: 'var(--teal)' },
  READY_FOR_PICKUP:   { bg: 'rgba(20,184,166,0.1)',  color: 'var(--teal)' },
  SHIPPED:            { bg: 'rgba(59,130,246,0.1)',  color: 'var(--blue)' },
  IN_LOGISTICS:       { bg: 'rgba(59,130,246,0.1)',  color: 'var(--blue)' },
  OUT_FOR_DELIVERY:   { bg: 'rgba(139,92,246,0.1)',  color: 'var(--purple)' },
  DELIVERED:          { bg: 'rgba(34,197,94,0.1)',   color: 'var(--green)' },
  CANCELLED:          { bg: 'rgba(239,68,68,0.1)',   color: 'var(--red)' },
  RTO_INITIATED:      { bg: 'rgba(239,68,68,0.1)',   color: 'var(--red)' },
  RTO_DELIVERED:      { bg: 'rgba(239,68,68,0.1)',   color: 'var(--red)' },
  UNDER_REVIEW:       { bg: 'rgba(245,158,11,0.1)',  color: 'var(--amber)' },
  ON_HOLD:            { bg: 'var(--cream2)',           color: 'var(--text-muted)' },
};

const PRIORITY_COLORS: Record<string, { bg: string; color: string }> = {
  LOW:    { bg: 'rgba(148,163,184,0.1)',  color: 'var(--text-muted)' },
  NORMAL: { bg: 'rgba(59,130,246,0.1)',   color: 'var(--blue)' },
  HIGH:   { bg: 'rgba(245,158,11,0.1)',   color: 'var(--amber)' },
  URGENT: { bg: 'rgba(239,68,68,0.1)',    color: 'var(--red)' },
};

function StatusBadge({ status, priority }: { status: string; priority?: string }) {
  const cfg = STATUS_COLORS[status] || { bg: 'var(--cream2)', color: 'var(--text-muted)' };
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
      <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 9px', borderRadius: '20px', background: cfg.bg, color: cfg.color, whiteSpace: 'nowrap' }}>
        {status.replace(/_/g, ' ')}
      </span>
      {priority && priority !== 'NORMAL' && (
        <span style={{ 
          fontSize: '9px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', 
          background: PRIORITY_COLORS[priority]?.bg || PRIORITY_COLORS.NORMAL.bg, 
          color: PRIORITY_COLORS[priority]?.color || PRIORITY_COLORS.NORMAL.color,
          whiteSpace: 'nowrap' 
        }}>
          {priority}
        </span>
      )}
    </div>
  );
}

const cardStyle = { background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)' };

export default function Orders({ initialSearch = '' }: OrdersProps) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [slaAlerts, setSlaAlerts] = useState<SLAAlert[]>([]);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [showBulkCancelModal, setShowBulkCancelModal] = useState(false);
  const [bulkCancelReason, setBulkCancelReason] = useState('');
  const { success, error: toastError } = useToast();
  const pageSize = 20;

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { page, page_size: pageSize };
      if (statusFilter !== 'all') params.status = statusFilter.toUpperCase();
      if (searchQuery.trim()) params.search = searchQuery.trim();
      const res = await api.orders.list({ params });
      setOrders(res.results || []);
      setTotalCount(res.count || 0);
    } catch (err) {
      console.error('Failed to fetch orders:', err);
    } finally { 
      setLoading(false); 
    }
  }, [page, statusFilter, searchQuery]);

  useEffect(() => { fetchOrders(); }, [fetchOrders]);
  useEffect(() => { 
    api.orders.getSLAAlerts().then(r => setSlaAlerts(r.alerts || [])).catch(() => {}); 
  }, []);
  useEffect(() => { setPage(1); }, [statusFilter, searchQuery]);

  const handleBulkConfirm = async () => {
    if (selectedIds.size === 0) return;
    setBulkLoading(true);
    try {
      await api.orders.bulkTransition([...selectedIds], 'CONFIRMED');
      success(`${selectedIds.size} orders confirmed`);
      setSelectedIds(new Set());
      fetchOrders();
    } catch { 
      toastError('Bulk confirm failed'); 
    } finally { 
      setBulkLoading(false); 
    }
  };

  const handleBulkCancel = async () => {
    if (selectedIds.size === 0 || !bulkCancelReason) return;
    setBulkLoading(true);
    try {
      await api.orders.bulkCancel([...selectedIds], bulkCancelReason);
      success(`${selectedIds.size} orders cancelled`);
      setSelectedIds(new Set());
      setShowBulkCancelModal(false);
      setBulkCancelReason('');
      fetchOrders();
    } catch { 
      toastError('Bulk cancel failed'); 
    } finally { 
      setBulkLoading(false); 
    }
  };

  const toggleAll = (checked: boolean) => {
    const selectable = orders.filter(o => !['DELIVERED', 'CANCELLED', 'RTO_DELIVERED'].includes(o.status));
    setSelectedIds(checked ? new Set(selectable.map(o => String(o.id))) : new Set());
  };
  
  const toggleOne = (id: string, checked: boolean) => {
    const next = new Set(selectedIds);
    checked ? next.add(id) : next.delete(id);
    setSelectedIds(next);
  };

  const totalPages = Math.ceil(totalCount / pageSize);

  // CANCEL_REASONS for bulk cancel modal
  const CANCEL_REASONS = [
    { value: 'CUSTOMER_REQUEST', label: 'Customer Request' },
    { value: 'OUT_OF_STOCK',     label: 'Out of Stock' },
    { value: 'FRAUD',            label: 'Fraud' },
    { value: 'DUPLICATE',        label: 'Duplicate Order' },
    { value: 'OTHER',            label: 'Other' },
  ];

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* SLA Alert Banner */}
      {slaAlerts.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 16px', background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 'var(--radius-sm)' }}>
          <AlertCircle size={16} style={{ color: 'var(--red)', flexShrink: 0 }} />
          <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--red)' }}>
            {slaAlerts.length} order{slaAlerts.length > 1 ? 's' : ''} with SLA breach risk
          </span>
          <div style={{ display: 'flex', gap: '6px', marginLeft: '8px', flexWrap: 'wrap' }}>
            {slaAlerts.slice(0, 3).map(a => (
              <span key={a.order_id} onClick={() => { const o = orders.find(x => String(x.id) === a.order_id); if (o) setSelectedOrder(o); }}
                style={{ fontFamily: 'var(--mono)', fontSize: '11px', padding: '2px 8px', borderRadius: '4px', cursor: 'pointer',
                  background: a.breach_severity === 'CRITICAL' ? 'rgba(239,68,68,0.12)' : 'rgba(245,158,11,0.12)',
                  color: a.breach_severity === 'CRITICAL' ? 'var(--red)' : 'var(--amber)' }}>
                {a.order_number} · {a.time_remaining_minutes < 60 ? `${a.time_remaining_minutes}m` : `${Math.floor(a.time_remaining_minutes / 60)}h`}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Bulk Action Bar */}
      {selectedIds.size > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 16px', background: '#fff', border: '1px solid var(--orange)', borderRadius: 'var(--radius-sm)', boxShadow: 'var(--shadow)' }}>
          <Package size={16} style={{ color: 'var(--orange)' }} />
          <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--orange)' }}>{selectedIds.size} selected</span>
          <button 
            onClick={handleBulkConfirm} 
            disabled={bulkLoading} 
            style={{ padding: '6px 14px', background: 'var(--blue)', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
          >
            Confirm All
          </button>
          <button 
            onClick={() => setShowBulkCancelModal(true)} 
            disabled={bulkLoading} 
            style={{ padding: '6px 14px', background: 'var(--red)', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
          >
            Cancel All
          </button>
          <button 
            onClick={() => setSelectedIds(new Set())} 
            style={{ padding: '6px 14px', background: 'var(--cream2)', border: '1px solid var(--cream3)', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
          >
            Clear ✕
          </button>
        </div>
      )}

      {/* Bulk Cancel Modal */}
      {showBulkCancelModal && (
        <>
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 60 }} onClick={() => setShowBulkCancelModal(false)} />
          <div style={{ position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', background: '#fff', padding: '24px', borderRadius: '12px', zIndex: 61, minWidth: '320px', maxWidth: '400px' }}>
            <h3 style={{ margin: '0 0 8px 0', fontSize: '16px', fontWeight: 700 }}>Cancel {selectedIds.size} Orders</h3>
            <p style={{ margin: '0 0 16px 0', fontSize: '13px', color: 'var(--text-muted)' }}>Please select a reason for cancellation.</p>
            <select
              value={bulkCancelReason}
              onChange={e => setBulkCancelReason(e.target.value)}
              style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px', marginBottom: '16px' }}
            >
              <option value="">— Select a reason —</option>
              {CANCEL_REASONS.map(r => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </select>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                onClick={handleBulkCancel}
                disabled={!bulkCancelReason || bulkLoading}
                style={{ flex: 1, padding: '10px', background: 'var(--red)', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 600, fontSize: '13px', cursor: bulkCancelReason ? 'pointer' : 'not-allowed', opacity: bulkCancelReason ? 1 : 0.5 }}
              >
                {bulkLoading ? 'Cancelling…' : 'Confirm Cancel'}
              </button>
              <button
                onClick={() => { setShowBulkCancelModal(false); setBulkCancelReason(''); }}
                style={{ flex: 1, padding: '10px', background: 'var(--cream2)', border: '1px solid var(--cream3)', borderRadius: '8px', fontWeight: 600, fontSize: '13px', cursor: 'pointer' }}
              >
                Cancel
              </button>
            </div>
          </div>
        </>
      )}

      {/* Filter Tabs + Search Row */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: '4px', background: 'var(--card-bg)', borderRadius: '10px', padding: '4px', boxShadow: 'var(--shadow)' }}>
          {TABS.map(tab => (
            <button key={tab.value} onClick={() => setStatusFilter(tab.value)} style={{
              padding: '8px 14px', borderRadius: '8px', border: 'none', fontSize: '12.5px', fontWeight: 600, cursor: 'pointer',
              background: statusFilter === tab.value ? 'var(--orange)' : 'transparent',
              color: statusFilter === tab.value ? '#fff' : 'var(--text-secondary)'
            }}>{tab.label}</button>
          ))}
        </div>
        <div style={{ position: 'relative', width: '280px' }}>
          <Search size={14} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input
            value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search order #, customer..."
            style={{ width: '100%', padding: '9px 12px 9px 34px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px', background: '#fff', boxSizing: 'border-box' }}
          />
        </div>
      </div>

      {/* Orders Table */}
      <div style={{ ...cardStyle, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
          <thead>
            <tr style={{ background: 'var(--cream2)', borderBottom: '1px solid var(--card-border)' }}>
              <th style={{ width: '40px', padding: '10px 8px 10px 16px' }}>
                <input 
                  type="checkbox" 
                  checked={selectedIds.size > 0 && selectedIds.size === orders.filter(o => !['DELIVERED', 'CANCELLED', 'RTO_DELIVERED'].includes(o.status)).length}
                  onChange={e => toggleAll(e.target.checked)} 
                />
              </th>
              {['Order #', 'Customer', 'Channel', 'Status', 'SLA', 'Items', 'Payment', 'Total', 'Risk', 'Date', ''].map(h => (
                <th key={h} style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr><td colSpan={11} style={{ textAlign: 'center', padding: '64px' }}>
                <Loader2 size={24} className="animate-spin" style={{ color: 'var(--orange)' }} />
              </td></tr>
            )}
            {!loading && orders.length === 0 && (
              <tr><td colSpan={11} style={{ textAlign: 'center', padding: '64px', color: 'var(--text-muted)' }}>No orders found</td></tr>
            )}
            {!loading && orders.map(order => {
              const isSelected = selectedIds.has(String(order.id));
              const isDisabled = ['DELIVERED', 'CANCELLED', 'RTO_DELIVERED'].includes(order.status);
              return (
                <tr key={order.id}
                  onClick={() => setSelectedOrder(order)}
                  style={{ borderBottom: '1px solid rgba(0,0,0,0.04)', cursor: 'pointer', background: isSelected ? 'rgba(255,107,53,0.03)' : 'transparent' }}
                  onMouseEnter={e => { if (!isSelected) e.currentTarget.style.background = 'rgba(0,0,0,0.015)'; }}
                  onMouseLeave={e => { if (!isSelected) e.currentTarget.style.background = 'transparent'; }}
                >
                  <td style={{ padding: '12px 8px 12px 16px' }} onClick={e => e.stopPropagation()}>
                    <input 
                      type="checkbox" 
                      checked={isSelected} 
                      disabled={isDisabled}
                      onChange={e => toggleOne(String(order.id), e.target.checked)} 
                    />
                  </td>
                  <td style={{ padding: '12px 16px', fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--orange)', fontSize: '12px' }}>{order.order_number}</td>
                  <td style={{ padding: '12px 16px' }}>
                    <div style={{ fontWeight: 600 }}>{(order.customer as any)?.first_name} {(order.customer as any)?.last_name}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{(order.customer as any)?.phone}</div>
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <span style={{ fontSize: '11px', fontWeight: 600, padding: '2px 8px', borderRadius: '4px', background: 'var(--cream2)', color: 'var(--text-secondary)' }}>
                      {(order as any).channel || 'Direct'}
                    </span>
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <StatusBadge status={order.status} priority={(order as any).priority} />
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    {(() => {
                      const o = order as any;
                      // Flow-based SLA badge (Sprint 11)
                      if (o.flow_definition_id && o.flow_entered_at) {
                        const sla = computeSlaBadge(o.flow_entered_at, o.sla_hours, o.sla_warning_hours);
                        if (sla) {
                          return (
                            <div style={{ minWidth: '90px' }}>
                              <div style={{ fontSize: '10px', fontWeight: 700, color: sla.color, marginBottom: '3px', whiteSpace: 'nowrap' }}>
                                {sla.status === 'BREACHED' ? 'SLA BREACH' : sla.status === 'WARNING' ? 'SLA AT RISK' : ''}
                                {sla.status !== 'ON_TRACK' && ' · '}{sla.label}
                              </div>
                              <div style={{ height: '3px', background: 'var(--cream2)', borderRadius: '2px', overflow: 'hidden' }}>
                                <div style={{ height: '100%', width: `${sla.progress}%`, background: sla.color, borderRadius: '2px' }} />
                              </div>
                            </div>
                          );
                        }
                      }
                      // Legacy SLA badge
                      return (
                        <SLABadge
                          deadline={order.sla_ship_deadline}
                          type="ship"
                          size="sm"
                          showProgress={true}
                        />
                      );
                    })()}
                  </td>
                  <td style={{ padding: '12px 16px', color: 'var(--text-secondary)' }}>{order.line_items?.length || 0} items</td>
                  <td style={{ padding: '12px 16px' }}>
                    <span style={{ fontSize: '11px', fontWeight: 600, padding: '2px 8px', borderRadius: '4px',
                      background: order.payment_status === 'PAID' ? 'rgba(34,197,94,0.1)' : 'rgba(245,158,11,0.1)',
                      color: order.payment_status === 'PAID' ? 'var(--green)' : 'var(--amber)' }}>
                      {order.payment_method || 'Online'}
                    </span>
                  </td>
                  <td style={{ padding: '12px 16px', fontWeight: 700 }}>{formatCurrency(order.grand_total || 0)}</td>
                  <td style={{ padding: '12px 16px' }} onClick={e => e.stopPropagation()}>
                    {(order as any).ai_risk_score != null && (
                      <OrderRiskBadge riskScore={(order as any).ai_risk_score} size="sm" />
                    )}
                  </td>
                  <td style={{ padding: '12px 16px', fontSize: '12px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                    {order.created_at ? new Date(order.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—'}
                  </td>
                  <td style={{ padding: '12px 8px', width: '28px' }}>
                    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '14px', height: '14px', color: 'var(--text-muted)' }}>
                      <path d="M8 5l5 5-5 5"/>
                    </svg>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Pagination */}
        {totalCount > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 20px', borderTop: '1px solid rgba(0,0,0,0.05)' }}>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, totalCount)} of {totalCount.toLocaleString()} orders
            </span>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button onClick={() => setPage(p => p - 1)} disabled={page === 1}
                style={{ padding: '6px 14px', borderRadius: '6px', border: '1px solid var(--cream3)', background: '#fff', fontSize: '12px', fontWeight: 600, cursor: page === 1 ? 'not-allowed' : 'pointer', opacity: page === 1 ? 0.4 : 1 }}>← Prev</button>
              <span style={{ padding: '6px 12px', fontSize: '12px', color: 'var(--text-muted)' }}>{page} / {totalPages}</span>
              <button onClick={() => setPage(p => p + 1)} disabled={page >= totalPages}
                style={{ padding: '6px 14px', borderRadius: '6px', border: '1px solid var(--cream3)', background: '#fff', fontSize: '12px', fontWeight: 600, cursor: page >= totalPages ? 'not-allowed' : 'pointer', opacity: page >= totalPages ? 0.4 : 1 }}>Next →</button>
            </div>
          </div>
        )}
      </div>

      {selectedOrder && (
        <OrderDetailPanel
          order={selectedOrder}
          onClose={() => setSelectedOrder(null)}
          onUpdate={(updated) => {
            setSelectedOrder(updated);
            setOrders(prev => prev.map(o => o.id === updated.id ? updated : o));
          }}
        />
      )}
    </div>
  );
}
