import { useState, useEffect, useCallback } from 'react';
import { FileText, Download, Search } from 'lucide-react';
import api from '../../services/api';
import type { Invoice, Payment, Reconciliation, Settlement } from '../../types';
import { formatCurrency, formatDate } from '../../lib/utils';
import DataTable, { type Column } from '../ui/DataTable';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Select from '../ui/Select';
import { useToast } from '../../contexts/ToastContext';

const TABS = ['Invoices', 'Payments', 'Reconciliation', 'Settlements'] as const;

export default function Finance() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Invoices');
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [recons, setRecons] = useState<Reconciliation[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [platformFilter, setPlatformFilter] = useState('');
  const toast = useToast();
  const pageSize = 20;

  const fetchInvoices = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { page, page_size: pageSize };
      if (search) params.search = search;
      const res = await api.finance.getInvoices(params);
      setInvoices(res.results);
      setTotalCount(res.count);
    } catch { toast.error('Failed to load invoices'); }
    finally { setLoading(false); }
  }, [page, search, toast]);

  const fetchPayments = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { page, page_size: pageSize };
      if (search) params.search = search;
      const res = await api.payments.getPayments(params);
      setPayments(res.results);
      setTotalCount(res.count);
    } catch { toast.error('Failed to load payments'); }
    finally { setLoading(false); }
  }, [page, search, toast]);

  const fetchReconciliations = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { page, page_size: pageSize };
      if (platformFilter) params.platform = platformFilter;
      const res = await api.finance.getReconciliations(params);
      setRecons(res.results);
      setTotalCount(res.count);
    } catch { toast.error('Failed to load reconciliations'); }
    finally { setLoading(false); }
  }, [page, platformFilter, toast]);

  const fetchSettlements = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { page, page_size: pageSize };
      const res = await api.finance.getSettlements(params);
      setSettlements(res.results);
      setTotalCount(res.count);
    } catch { toast.error('Failed to load settlements'); }
    finally { setLoading(false); }
  }, [page, toast]);

  useEffect(() => { setPage(1); setSearch(''); setPlatformFilter(''); }, [tab]);

  useEffect(() => {
    if (tab === 'Invoices') fetchInvoices();
    else if (tab === 'Payments') fetchPayments();
    else if (tab === 'Reconciliation') fetchReconciliations();
    else fetchSettlements();
  }, [tab, fetchInvoices, fetchPayments, fetchReconciliations, fetchSettlements]);

  const invoiceColumns: Column<Invoice>[] = [
    { key: 'invoice_number', label: 'Invoice #', sortable: true, render: (r) => <span className="font-mono">{r.invoice_number}</span> },
    { key: 'order_number', label: 'Order #' },
    { key: 'subtotal', label: 'Subtotal', render: (r) => formatCurrency(r.subtotal) },
    { key: 'tax_total', label: 'Tax', render: (r) => formatCurrency(r.tax_total) },
    { key: 'grand_total', label: 'Total', sortable: true, render: (r) => <span className="font-semibold">{formatCurrency(r.grand_total)}</span> },
    { key: 'issued_at', label: 'Issued', render: (r) => formatDate(r.issued_at) },
    {
      key: 'pdf',
      label: '',
      render: (r) => r.pdf_url ? (
        <a href={r.pdf_url} target="_blank" rel="noopener noreferrer">
          <Button variant="ghost" size="sm" icon={<Download className="h-4 w-4" />}>PDF</Button>
        </a>
      ) : null,
    },
  ];

  const paymentColumns: Column<Payment>[] = [
    { key: 'transaction_id', label: 'Transaction ID', render: (r) => <span className="font-mono text-xs">{r.transaction_id}</span> },
    { key: 'order_number', label: 'Order #' },
    { key: 'method', label: 'Method', render: (r) => <Badge>{r.method}</Badge> },
    { key: 'gateway', label: 'Gateway', render: (r) => <Badge variant="info">{r.gateway}</Badge> },
    { key: 'amount', label: 'Amount', sortable: true, render: (r) => <span className="font-semibold">{formatCurrency(r.amount)}</span> },
    {
      key: 'status',
      label: 'Status',
      render: (r) => <Badge variant={r.status === 'SUCCESS' ? 'success' : r.status === 'FAILED' ? 'error' : 'warning'}>{r.status}</Badge>,
    },
    { key: 'paid_at', label: 'Paid', render: (r) => r.paid_at ? formatDate(r.paid_at) : '-' },
  ];

  const reconColumns: Column<Reconciliation>[] = [
    { key: 'platform', label: 'Platform', render: (r) => <Badge variant="info">{r.platform}</Badge> },
    { key: 'period_start', label: 'Period', render: (r) => `${formatDate(r.period_start)} - ${formatDate(r.period_end)}` },
    { key: 'expected_amount', label: 'Expected', render: (r) => formatCurrency(r.expected_amount) },
    { key: 'received_amount', label: 'Received', render: (r) => formatCurrency(r.received_amount) },
    {
      key: 'difference',
      label: 'Difference',
      render: (r) => (
        <span className={r.difference !== 0 ? 'text-red-600 font-semibold' : 'text-green-600 font-semibold'}>
          {formatCurrency(r.difference)}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (r) => <Badge variant={r.status === 'MATCHED' ? 'success' : r.status === 'MISMATCH' ? 'error' : 'warning'}>{r.status}</Badge>,
    },
  ];

  const settlementColumns: Column<Settlement>[] = [
    { key: 'settlement_id', label: 'Settlement ID', render: (r) => <span className="font-mono text-xs">{r.settlement_id}</span> },
    { key: 'platform', label: 'Platform', render: (r) => <Badge variant="info">{r.platform}</Badge> },
    { key: 'amount', label: 'Amount', sortable: true, render: (r) => <span className="font-semibold">{formatCurrency(r.amount)}</span> },
    { key: 'orders_count', label: 'Orders' },
    { key: 'settled_at', label: 'Settled', render: (r) => formatDate(r.settled_at) },
  ];

  return (
    <div className="animate-fade-in space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Finance</h2>
        <p className="text-sm text-slate-500">Invoices, payments, and reconciliation</p>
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
        {(tab === 'Invoices' || tab === 'Payments') && (
          <div className="flex-1 min-w-[200px]">
            <Input
              placeholder={`Search ${tab.toLowerCase()}...`}
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              icon={<Search className="h-4 w-4" />}
            />
          </div>
        )}
        {tab === 'Reconciliation' && (
          <div className="w-48">
            <Select
              options={[
                { value: '', label: 'All Platforms' },
                { value: 'AMAZON', label: 'Amazon' },
                { value: 'FLIPKART', label: 'Flipkart' },
                { value: 'MEESHO', label: 'Meesho' },
              ]}
              value={platformFilter}
              onChange={(e) => { setPlatformFilter(e.target.value); setPage(1); }}
            />
          </div>
        )}
      </div>

      {tab === 'Invoices' && (
        <DataTable columns={invoiceColumns} data={invoices} totalCount={totalCount} page={page} pageSize={pageSize} onPageChange={setPage} loading={loading} keyExtractor={(r) => r.id} emptyMessage="No invoices found" />
      )}
      {tab === 'Payments' && (
        <DataTable columns={paymentColumns} data={payments} totalCount={totalCount} page={page} pageSize={pageSize} onPageChange={setPage} loading={loading} keyExtractor={(r) => r.id} emptyMessage="No payments found" />
      )}
      {tab === 'Reconciliation' && (
        <DataTable columns={reconColumns} data={recons} totalCount={totalCount} page={page} pageSize={pageSize} onPageChange={setPage} loading={loading} keyExtractor={(r) => r.id} emptyMessage="No reconciliation records found" />
      )}
      {tab === 'Settlements' && (
        <DataTable columns={settlementColumns} data={settlements} totalCount={totalCount} page={page} pageSize={pageSize} onPageChange={setPage} loading={loading} keyExtractor={(r) => r.id} emptyMessage="No settlements found" />
      )}
    </div>
  );
}
