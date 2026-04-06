import { useState, useEffect, useCallback } from 'react';
import { RotateCcw, CheckCircle, XCircle, Search } from 'lucide-react';
import api from '../../services/api';
import type { Return } from '../../types';
import { formatCurrency, formatDate } from '../../lib/utils';
import DataTable, { type Column } from '../ui/DataTable';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Select from '../ui/Select';
import Modal from '../ui/Modal';
import { useToast } from '../../contexts/ToastContext';

const STATUS_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'REQUESTED', label: 'Requested' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'PICKUP_SCHEDULED', label: 'Pickup Scheduled' },
  { value: 'RECEIVED', label: 'Received' },
  { value: 'QC_PASS', label: 'QC Pass' },
  { value: 'QC_FAIL', label: 'QC Fail' },
  { value: 'REFUNDED', label: 'Refunded' },
  { value: 'REJECTED', label: 'Rejected' },
];

export default function Returns() {
  const [returns, setReturns] = useState<Return[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Return | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const toast = useToast();
  const pageSize = 20;

  const fetchReturns = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { page, page_size: pageSize };
      if (statusFilter) params.status = statusFilter;
      if (search) params.search = search;
      const res = await api.returns.getReturns(params);
      setReturns(res.results);
      setTotalCount(res.count);
    } catch {
      toast.error('Failed to load returns');
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, search, toast]);

  useEffect(() => { fetchReturns(); }, [fetchReturns]);

  const handleAction = async (id: number, action: 'approve' | 'qc-pass') => {
    setActionLoading(true);
    try {
      let updated: Return;
      if (action === 'approve') {
        updated = await api.returns.approveReturn(id);
      } else {
        updated = await api.returns.qcPass(id);
      }
      setSelected(updated);
      toast.success(`Return ${action === 'approve' ? 'approved' : 'QC passed'}`);
      fetchReturns();
    } catch {
      toast.error(`Failed to ${action} return`);
    } finally {
      setActionLoading(false);
    }
  };

  const getStatusVariant = (s: string) => {
    if (['REFUNDED', 'QC_PASS'].includes(s)) return 'success' as const;
    if (['REJECTED', 'QC_FAIL'].includes(s)) return 'error' as const;
    if (['APPROVED', 'RECEIVED'].includes(s)) return 'info' as const;
    return 'warning' as const;
  };

  const columns: Column<Return>[] = [
    { key: 'id', label: 'Return #', sortable: true, render: (r) => <span className="font-mono">RTN-{r.id}</span> },
    { key: 'order_number', label: 'Order #' },
    { key: 'reason', label: 'Reason', render: (r) => <span className="text-sm truncate max-w-[200px] block">{r.reason}</span> },
    {
      key: 'items',
      label: 'Items',
      render: (r) => (
        <div className="space-y-0.5">
          {r.items.slice(0, 2).map((it, i) => (
            <p key={i} className="text-xs">{it.product_name} x{it.quantity}</p>
          ))}
          {r.items.length > 2 && <p className="text-xs text-slate-400">+{r.items.length - 2} more</p>}
        </div>
      ),
    },
    { key: 'status', label: 'Status', render: (r) => <Badge variant={getStatusVariant(r.status)}>{r.status.replace(/_/g, ' ')}</Badge> },
    { key: 'qc_status', label: 'QC', render: (r) => r.qc_status ? <Badge variant={r.qc_status === 'PASS' ? 'success' : 'error'}>{r.qc_status}</Badge> : <span className="text-slate-400">-</span> },
    { key: 'refund_amount', label: 'Refund', render: (r) => formatCurrency(r.refund_amount) },
    { key: 'created_at', label: 'Date', render: (r) => formatDate(r.created_at) },
  ];

  return (
    <div className="animate-fade-in space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Returns</h2>
        <p className="text-sm text-slate-500">{totalCount} return requests</p>
      </div>

      <div className="card p-4 flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[200px]">
          <Input
            placeholder="Search order #..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            icon={<Search className="h-4 w-4" />}
          />
        </div>
        <div className="w-48">
          <Select options={STATUS_OPTIONS} value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} />
        </div>
      </div>

      <DataTable
        columns={columns}
        data={returns}
        totalCount={totalCount}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        onRowClick={setSelected}
        loading={loading}
        keyExtractor={(r) => r.id}
        emptyMessage="No returns found"
      />

      <Modal open={!!selected} onClose={() => setSelected(null)} title={`Return RTN-${selected?.id ?? ''}`} size="lg">
        {selected && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              <div>
                <p className="text-xs text-slate-500">Order</p>
                <p className="font-medium">{selected.order_number}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Status</p>
                <Badge variant={getStatusVariant(selected.status)}>{selected.status.replace(/_/g, ' ')}</Badge>
              </div>
              <div>
                <p className="text-xs text-slate-500">Refund Amount</p>
                <p className="font-semibold text-green-700">{formatCurrency(selected.refund_amount)}</p>
              </div>
            </div>

            <div>
              <p className="text-xs text-slate-500 mb-1">Reason</p>
              <p className="text-sm bg-slate-50 p-3 rounded-lg">{selected.reason}</p>
            </div>

            <div>
              <h4 className="text-sm font-semibold text-slate-700 mb-2">Items</h4>
              <div className="space-y-2">
                {selected.items.map((it, i) => (
                  <div key={i} className="flex items-center justify-between p-3 bg-slate-50 rounded-lg text-sm">
                    <div>
                      <p className="font-medium">{it.product_name}</p>
                      <p className="text-xs text-slate-500">SKU: {it.variant_sku}</p>
                    </div>
                    <p className="font-medium">x{it.quantity}</p>
                  </div>
                ))}
              </div>
            </div>

            {selected.qc_status && (
              <div>
                <p className="text-xs text-slate-500 mb-1">QC Status</p>
                <Badge variant={selected.qc_status === 'PASS' ? 'success' : 'error'}>{selected.qc_status}</Badge>
              </div>
            )}

            <div className="flex items-center gap-2 flex-wrap border-t border-slate-100 pt-4">
              {selected.status === 'REQUESTED' && (
                <>
                  <Button
                    size="sm"
                    icon={<CheckCircle className="h-4 w-4" />}
                    loading={actionLoading}
                    onClick={() => handleAction(selected.id, 'approve')}
                  >
                    Approve Return
                  </Button>
                </>
              )}
              {selected.status === 'RECEIVED' && (
                <>
                  <Button
                    size="sm"
                    icon={<CheckCircle className="h-4 w-4" />}
                    loading={actionLoading}
                    onClick={() => handleAction(selected.id, 'qc-pass')}
                  >
                    QC Pass
                  </Button>
                </>
              )}
            </div>

            <p className="text-xs text-slate-400">Created: {formatDate(selected.created_at)} | Updated: {formatDate(selected.updated_at)}</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
