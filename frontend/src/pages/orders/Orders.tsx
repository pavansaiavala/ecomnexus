import { useState, useEffect, useCallback } from 'react';
import { Loader2, Search, Package, AlertCircle, Plus, Download } from 'lucide-react';
import { CanDo } from '../../components/auth/CanDo';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';
import type { Order, SLAAlert } from '../../types';
import OrderDetailPanel from './OrderDetailPanel';
import CreateOrderModal from './CreateOrderModal';
import { formatCurrency } from '../../utils/formatters';
import { OrderRiskBadge } from '../../components/ui/AIBadge';
import { computeSlaBadge } from '../../lib/slaUtils';

interface OrdersProps {
  initialSearch?: string;
}

const TABS = [
  { value: 'all',           label: 'All' },
  { value: 'CONFIRMED',     label: 'New' },
  { value: 'PROCESSING',    label: 'Processing' },
  { value: 'PACKED',        label: 'Ready' },
  { value: 'SHIPPED',       label: 'Shipped' },
  { value: 'DELIVERED',     label: 'Delivered' },
  { value: 'NDR',           label: 'NDR' },
  { value: 'RTO_INITIATED', label: 'Returns' },
  { value: 'FRAUD_HOLD',    label: 'Fraud Hold' },
  { value: 'CANCELLED',     label: 'Cancelled' },
];

const STATUS_CLASS: Record<string, string> = {
  PENDING_PAYMENT:    'badge-pending',
  PAYMENT_FAILED:     'badge-cancelled',
  CONFIRMED:          'badge-confirmed',
  PROCESSING:         'badge-processing',
  PICK_ASSIGNED:      'badge-processing',
  PICKED:             'badge-processing',
  PACKED:             'badge-shipped',
  READY_FOR_PICKUP:   'badge-shipped',
  SHIPPED:            'badge-shipped',
  IN_LOGISTICS:       'badge-shipped',
  OUT_FOR_DELIVERY:   'badge-pending',
  DELIVERED:          'badge-delivered',
  NDR:                'badge-pending',
  CANCELLED:          'badge-cancelled',
  RTO_INITIATED:      'badge-cancelled',
  RTO_DELIVERED:      'badge-cancelled',
  UNDER_REVIEW:       'badge-processing',
  ON_HOLD:            'badge-processing',
  FRAUD_HOLD:         'badge-cancelled',
};

const CHANNEL_KEY: Record<string, { cls: string; dot: string; label: string }> = {
  AMAZON:   { cls: 'channel-amazon',   dot: 'ch-amazon',   label: 'Amazon' },
  SHOPIFY:  { cls: 'channel-shopify',  dot: 'ch-shopify',  label: 'Shopify' },
  WEBSITE:  { cls: 'channel-website',  dot: 'ch-website',  label: 'Website' },
  FLIPKART: { cls: 'channel-flipkart', dot: 'ch-flipkart', label: 'Flipkart' },
  MANUAL:   { cls: 'channel-manual',   dot: 'ch-manual',   label: 'Manual' },
  MEESHO:   { cls: 'channel-meesho',   dot: 'ch-meesho',   label: 'Meesho' },
  MYNTRA:   { cls: 'channel-manual',   dot: 'ch-myntra',   label: 'Myntra' },
};

function ChannelChip({ channel }: { channel?: string }) {
  const key = (channel || 'MANUAL').toUpperCase();
  const cfg = CHANNEL_KEY[key] || { cls: '', dot: 'ch-manual', label: channel || 'Direct' };
  return (
    <span className={`channel-chip ${cfg.cls}`}>
      <span className={`channel-dot ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}

function StatusBadge({ status }: { status: string }) {
  const cls = STATUS_CLASS[status] || 'badge-pending';
  return (
    <span className={`badge ${cls}`}>
      <span className="badge-dot" />
      {status.replace(/_/g, ' ')}
    </span>
  );
}

function SlaCell({ order }: { order: any }) {
  // Flow-based SLA (Sprint 11)
  if (order.flow_definition_id && order.flow_entered_at) {
    const sla = computeSlaBadge(order.flow_entered_at, order.sla_hours, order.sla_warning_hours);
    if (sla) {
      const cls = sla.status === 'BREACHED' ? 'sla-crit' : sla.status === 'WARNING' ? 'sla-warn' : 'sla-ok';
      return (
        <div className="sla-cell">
          <div className="sla-bar"><div className={`sla-fill ${cls}`} style={{ width: `${sla.progress}%` }} /></div>
          <span className="sla-label">{sla.label}</span>
        </div>
      );
    }
  }
  // Legacy SLA fallback using sla_ship_deadline
  const deadline: string | undefined = order.sla_ship_deadline;
  if (!deadline) return <span className="sla-label">—</span>;
  const now = Date.now();
  const due = new Date(deadline).getTime();
  const total = 24 * 3600 * 1000;
  const remaining = due - now;
  const pct = Math.max(0, Math.min(100, (remaining / total) * 100));
  const cls = remaining < 0 ? 'sla-crit' : remaining < 4 * 3600 * 1000 ? 'sla-warn' : 'sla-ok';
  const label = remaining < 0 ? 'Breached' : remaining < 3600 * 1000 ? `${Math.max(0, Math.round(remaining / 60000))}m` : `${Math.round(remaining / 3600000)}h left`;
  return (
    <div className="sla-cell">
      <div className="sla-bar"><div className={`sla-fill ${cls}`} style={{ width: `${pct}%` }} /></div>
      <span className="sla-label">{label}</span>
    </div>
  );
}

export default function Orders({ initialSearch = '' }: OrdersProps) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [debouncedQuery, setDebouncedQuery] = useState(initialSearch);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [slaAlerts, setSlaAlerts] = useState<SLAAlert[]>([]);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [showBulkCancelModal, setShowBulkCancelModal] = useState(false);
  const [bulkCancelReason, setBulkCancelReason] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [exporting, setExporting] = useState(false);
  const { success, error: toastError } = useToast();
  const pageSize = 20;

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchQuery), 350);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, unknown> = { page, page_size: pageSize };
      if (statusFilter !== 'all') params.status = statusFilter;
      if (debouncedQuery.trim()) params.search = debouncedQuery.trim();
      const res: any = await api.orders.list(params);
      setOrders(res.results || []);
      setTotalCount(res.count || 0);
    } catch (err: any) {
      console.error('Failed to fetch orders:', err);
      setError(err?.message || 'Failed to load orders. Please retry.');
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, debouncedQuery]);

  useEffect(() => { fetchOrders(); }, [fetchOrders]);
  useEffect(() => {
    api.orders.getSLAAlerts().then((r: any) => setSlaAlerts(r.alerts || [])).catch(() => {});
  }, []);
  useEffect(() => { setPage(1); }, [statusFilter, debouncedQuery]);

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

  const handleExport = async () => {
    setExporting(true);
    try {
      const params: Record<string, unknown> = { page_size: 1000 };
      if (statusFilter !== 'all') params.status = statusFilter;
      if (debouncedQuery.trim()) params.search = debouncedQuery.trim();
      const blob = await api.orders.export(params);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `orders_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      toastError('Export failed. Please try again.');
    } finally {
      setExporting(false);
    }
  };

  const terminal = (s: string) => ['DELIVERED', 'CANCELLED', 'RTO_DELIVERED'].includes(s);
  const toggleAll = (checked: boolean) => {
    const selectable = orders.filter(o => !terminal(o.status));
    setSelectedIds(checked ? new Set(selectable.map(o => String(o.id))) : new Set());
  };
  const toggleOne = (id: string, checked: boolean) => {
    const next = new Set(selectedIds);
    if (checked) next.add(id); else next.delete(id);
    setSelectedIds(next);
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  const CANCEL_REASONS = [
    { value: 'CUSTOMER_REQUEST', label: 'Customer Request' },
    { value: 'OUT_OF_STOCK',     label: 'Out of Stock' },
    { value: 'FRAUD',            label: 'Fraud' },
    { value: 'DUPLICATE',        label: 'Duplicate Order' },
    { value: 'OTHER',            label: 'Other' },
  ];

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Page head */}
      <div className="nx-page-head">
        <div>
          <div className="nx-page-title">Orders</div>
          <div className="nx-page-sub">{totalCount.toLocaleString()} total · live from backend</div>
        </div>
        <div className="nx-page-actions">
          <button className="nx-btn" onClick={handleExport} disabled={exporting}>
            {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            {exporting ? 'Exporting…' : 'Export'}
          </button>
          <CanDo module="orders" action="create">
            <button className="nx-btn nx-btn-primary" onClick={() => setShowCreateModal(true)}>
              <Plus size={14} /> New Order
            </button>
          </CanDo>
        </div>
      </div>

      {/* SLA alert banner */}
      {slaAlerts.length > 0 && (
        <div className="nx-error-banner" style={{ background: 'var(--lemon-soft)', borderColor: 'var(--lemon-light)', color: 'var(--lemon-dark)' }}>
          <AlertCircle size={16} />
          <span style={{ fontWeight: 600 }}>
            {slaAlerts.length} order{slaAlerts.length > 1 ? 's' : ''} with SLA breach risk
          </span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginLeft: 8 }}>
            {slaAlerts.slice(0, 3).map(a => (
              <span key={a.order_id}
                onClick={() => { const o = orders.find(x => String(x.id) === a.order_id); if (o) setSelectedOrder(o); }}
                style={{ fontFamily: 'var(--mono)', fontSize: 11, padding: '2px 8px', borderRadius: 4, cursor: 'pointer',
                  background: a.breach_severity === 'CRITICAL' ? 'var(--red-light)' : 'var(--lemon-light)',
                  color: a.breach_severity === 'CRITICAL' ? 'var(--red-dark)' : 'var(--lemon-dark)' }}>
                {a.order_number} · {a.time_remaining_minutes < 60 ? `${a.time_remaining_minutes}m` : `${Math.floor(a.time_remaining_minutes / 60)}h`}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Error banner */}
      {error && (
        <div className="nx-error-banner">
          <AlertCircle size={16} />
          <span>{error}</span>
          <button onClick={fetchOrders} className="nx-pagination-btn" style={{ marginLeft: 'auto' }}>Retry</button>
        </div>
      )}

      {/* Bulk action bar */}
      {selectedIds.size > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', background: 'var(--accent-soft)', border: '1px solid var(--accent-light)', borderRadius: 'var(--radius-sm)' }}>
          <Package size={16} style={{ color: 'var(--accent-dark)' }} />
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent-dark)' }}>{selectedIds.size} selected</span>
          <button onClick={handleBulkConfirm} disabled={bulkLoading}
            className="nx-btn nx-btn-primary" style={{ padding: '6px 12px', fontSize: 12 }}>
            Confirm All
          </button>
          <button onClick={() => setShowBulkCancelModal(true)} disabled={bulkLoading}
            className="nx-btn" style={{ padding: '6px 12px', fontSize: 12, color: 'var(--red-dark)', borderColor: 'var(--red-light)' }}>
            Cancel All
          </button>
          <button onClick={() => setSelectedIds(new Set())} className="nx-btn" style={{ padding: '6px 12px', fontSize: 12 }}>
            Clear
          </button>
        </div>
      )}

      {/* Bulk cancel modal */}
      {showBulkCancelModal && (
        <>
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 60 }} onClick={() => setShowBulkCancelModal(false)} />
          <div role="dialog" aria-modal={true} style={{ position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', background: 'var(--bg)', padding: 24, borderRadius: 12, zIndex: 61, minWidth: 320, maxWidth: 400 }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 700 }}>Cancel {selectedIds.size} Orders</h3>
            <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--text-muted)' }}>Please select a reason for cancellation.</p>
            <select value={bulkCancelReason} onChange={e => setBulkCancelReason(e.target.value)}
              className="nx-input" style={{ marginBottom: 16 }}>
              <option value="">— Select a reason —</option>
              {CANCEL_REASONS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={handleBulkCancel} disabled={!bulkCancelReason || bulkLoading}
                className="nx-btn nx-btn-block" style={{ background: 'var(--red)', color: '#fff', borderColor: 'var(--red)' }}>
                {bulkLoading ? 'Cancelling…' : 'Confirm Cancel'}
              </button>
              <button onClick={() => { setShowBulkCancelModal(false); setBulkCancelReason(''); }} className="nx-btn nx-btn-block">Cancel</button>
            </div>
          </div>
        </>
      )}

      {/* Filter pills + search */}
      <div className="orders-filter-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div className="filter-pills" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {TABS.map(tab => (
            <button key={tab.value} onClick={() => setStatusFilter(tab.value)}
              className={`pill ${statusFilter === tab.value ? 'active' : ''}`}>
              {tab.label}
            </button>
          ))}
        </div>
        <div style={{ position: 'relative', width: 280 }}>
          <Search size={14} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search order #, customer…" className="input" />
        </div>
      </div>

      {/* Orders Table */}
      <div className="nx-table-card" style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
        <table className="data-table" style={{ minWidth: 900 }}>
          <thead>
            <tr>
              <th style={{ width: 40 }}>
                <input type="checkbox"
                  checked={selectedIds.size > 0 && selectedIds.size === orders.filter(o => !terminal(o.status)).length}
                  onChange={e => toggleAll(e.target.checked)} />
              </th>
              {['Order #', 'Customer', 'Channel', 'Status', 'SLA', 'Items', 'Payment', 'Total', 'Risk', 'Date', ''].map(h => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && (
              Array.from({ length: 6 }).map((_, i) => (
                <tr key={`sk-${i}`}>
                  <td colSpan={11} style={{ padding: 0 }}>
                    <div className="nx-skeleton" style={{ height: 44, margin: '6px 16px' }} />
                  </td>
                </tr>
              ))
            )}
            {!loading && !error && orders.length === 0 && (
              <tr><td colSpan={11} className="nx-table-state">
                <Package size={28} style={{ color: 'var(--text-muted)', marginBottom: 8 }} />
                <div style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>No orders found</div>
                <div style={{ fontSize: 12, marginTop: 4 }}>Adjust filters or search query</div>
              </td></tr>
            )}
            {!loading && orders.map(order => {
              const isSelected = selectedIds.has(String(order.id));
              const isDisabled = terminal(order.status);
              const o = order as any;
              return (
                <tr key={order.id}
                  onClick={() => setSelectedOrder(order)}
                  style={{ cursor: 'pointer', background: isSelected ? 'var(--accent-soft)' : undefined }}>
                  <td onClick={e => e.stopPropagation()} style={{ width: 40 }}>
                    <input type="checkbox" checked={isSelected} disabled={isDisabled}
                      onChange={e => toggleOne(String(order.id), e.target.checked)} />
                  </td>
                  <td>
                    <span className="order-num" style={{ fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--accent-dark)', fontSize: 12 }}>
                      {order.order_number}
                    </span>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{o.customer?.first_name} {o.customer?.last_name}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{o.customer?.phone}</div>
                  </td>
                  <td><ChannelChip channel={o.channel} /></td>
                  <td><StatusBadge status={order.status} /></td>
                  <td><SlaCell order={o} /></td>
                  <td style={{ color: 'var(--text-secondary)' }}>{order.line_items?.length || 0} items</td>
                  <td>
                    <span className={`pay-tag ${order.payment_method === 'COD' ? 'pay-tag-cod' : 'pay-tag-prepaid'}`}>
                      {order.payment_method || 'ONLINE'}
                    </span>
                  </td>
                  <td className="amount">{formatCurrency(order.grand_total || 0)}</td>
                  <td onClick={e => e.stopPropagation()}>
                    {o.ai_risk_score != null && <OrderRiskBadge riskScore={o.ai_risk_score} size="sm" />}
                  </td>
                  <td style={{ fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                    {order.created_at ? new Date(order.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—'}
                  </td>
                  <td style={{ width: 28 }}>
                    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"
                      style={{ width: 14, height: 14, color: 'var(--text-muted)' }}>
                      <path d="M8 5l5 5-5 5" />
                    </svg>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Pagination */}
        {totalCount > 0 && (
          <div className="nx-pagination">
            <span>
              {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, totalCount)} of {totalCount.toLocaleString()} orders
            </span>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <button className="nx-pagination-btn" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>← Prev</button>
              <span style={{ padding: '0 10px', fontSize: 12 }}>{page} / {totalPages}</span>
              <button className="nx-pagination-btn" onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages}>Next →</button>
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

      {loading && orders.length === 0 && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 12 }}>
          <Loader2 size={18} className="animate-spin" style={{ color: 'var(--accent)' }} />
        </div>
      )}

      {showCreateModal && (
        <CreateOrderModal
          onClose={() => setShowCreateModal(false)}
          onCreated={(newOrder) => {
            setShowCreateModal(false);
            fetchOrders();
            setSelectedOrder(newOrder);
          }}
        />
      )}
    </div>
  );
}
