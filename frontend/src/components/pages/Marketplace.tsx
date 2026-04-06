import { useState, useEffect, useCallback } from 'react';
import { Store, Search, TrendingUp, TrendingDown } from 'lucide-react';
import api from '../../services/api';
import type { Order, Reconciliation } from '../../types';
import { formatCurrency, formatDate } from '../../lib/utils';
import DataTable, { type Column } from '../ui/DataTable';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Select from '../ui/Select';
import KPICard from '../ui/KPICard';
import { Card, CardHeader, CardBody } from '../ui/Card';
import { useToast } from '../../contexts/ToastContext';

const TABS = ['Platform Orders', 'P&L', 'Fee Tracking'] as const;

const PLATFORM_OPTIONS = [
  { value: '', label: 'All Platforms' },
  { value: 'AMAZON', label: 'Amazon' },
  { value: 'FLIPKART', label: 'Flipkart' },
  { value: 'MEESHO', label: 'Meesho' },
  { value: 'MYNTRA', label: 'Myntra' },
];

export default function Marketplace() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Platform Orders');
  const [orders, setOrders] = useState<Order[]>([]);
  const [recons, setRecons] = useState<Reconciliation[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [platformFilter, setPlatformFilter] = useState('');
  const toast = useToast();
  const pageSize = 20;

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { page, page_size: pageSize, fulfillment: 'PLATFORM' };
      if (search) params.search = search;
      if (platformFilter) params.channel = platformFilter;
      const res = await api.orders.getOrders(params);
      setOrders(res.results);
      setTotalCount(res.count);
    } catch {
      toast.error('Failed to load platform orders');
    } finally {
      setLoading(false);
    }
  }, [page, search, platformFilter, toast]);

  const fetchRecons = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { page, page_size: pageSize };
      if (platformFilter) params.platform = platformFilter;
      const res = await api.finance.getReconciliations(params);
      setRecons(res.results);
      setTotalCount(res.count);
    } catch {
      toast.error('Failed to load reconciliation data');
    } finally {
      setLoading(false);
    }
  }, [page, platformFilter, toast]);

  useEffect(() => { setPage(1); }, [tab]);

  useEffect(() => {
    if (tab === 'Platform Orders') fetchOrders();
    else fetchRecons();
  }, [tab, fetchOrders, fetchRecons]);

  const orderColumns: Column<Order>[] = [
    { key: 'order_number', label: 'Order #', sortable: true },
    { key: 'channel', label: 'Platform', render: (r) => <Badge variant="info">{r.channel}</Badge> },
    {
      key: 'customer',
      label: 'Customer',
      render: (r) => (
        <div>
          <p className="font-medium text-slate-800">{r.customer.first_name} {r.customer.last_name}</p>
          <p className="text-xs text-slate-500">{r.customer.phone}</p>
        </div>
      ),
    },
    { key: 'status', label: 'Status', render: (r) => <Badge status={r.status} /> },
    { key: 'grand_total', label: 'Total', sortable: true, render: (r) => <span className="font-semibold">{formatCurrency(r.grand_total)}</span> },
    { key: 'payment_method', label: 'Payment', render: (r) => <Badge variant={r.payment_status === 'PAID' ? 'success' : 'warning'}>{r.payment_method}</Badge> },
    { key: 'placed_at', label: 'Date', sortable: true, render: (r) => formatDate(r.placed_at) },
  ];

  const plColumns: Column<Reconciliation>[] = [
    { key: 'platform', label: 'Platform', render: (r) => <Badge variant="info">{r.platform}</Badge> },
    { key: 'period', label: 'Period', render: (r) => `${formatDate(r.period_start)} - ${formatDate(r.period_end)}` },
    { key: 'expected_amount', label: 'Expected', render: (r) => formatCurrency(r.expected_amount) },
    { key: 'received_amount', label: 'Received', render: (r) => formatCurrency(r.received_amount) },
    {
      key: 'difference',
      label: 'P&L',
      render: (r) => {
        const positive = r.difference >= 0;
        return (
          <span className={`flex items-center gap-1 font-semibold ${positive ? 'text-green-600' : 'text-red-600'}`}>
            {positive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
            {formatCurrency(Math.abs(r.difference))}
          </span>
        );
      },
    },
    {
      key: 'status',
      label: 'Status',
      render: (r) => <Badge variant={r.status === 'MATCHED' ? 'success' : r.status === 'MISMATCH' ? 'error' : 'warning'}>{r.status}</Badge>,
    },
  ];

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex items-center gap-2">
        <Store className="h-6 w-6 text-primary-600" />
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Marketplace</h2>
          <p className="text-sm text-slate-500">Platform-fulfilled orders and P&L tracking</p>
        </div>
      </div>

      <div className="flex gap-1 border-b border-slate-200">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition ${tab === t ? 'border-primary-600 text-primary-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="card p-4 flex flex-wrap items-end gap-3">
        {tab === 'Platform Orders' && (
          <div className="flex-1 min-w-[200px]">
            <Input
              placeholder="Search orders..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              icon={<Search className="h-4 w-4" />}
            />
          </div>
        )}
        <div className="w-48">
          <Select
            options={PLATFORM_OPTIONS}
            value={platformFilter}
            onChange={(e) => { setPlatformFilter(e.target.value); setPage(1); }}
          />
        </div>
      </div>

      {tab === 'Platform Orders' && (
        <DataTable
          columns={orderColumns}
          data={orders}
          totalCount={totalCount}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          loading={loading}
          keyExtractor={(r) => r.id}
          emptyMessage="No platform orders found"
        />
      )}

      {(tab === 'P&L' || tab === 'Fee Tracking') && (
        <DataTable
          columns={plColumns}
          data={recons}
          totalCount={totalCount}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          loading={loading}
          keyExtractor={(r) => r.id}
          emptyMessage="No reconciliation data found"
        />
      )}
    </div>
  );
}
