import { useState, useEffect, useCallback } from 'react';
import { Search, Phone, MapPin, ShoppingBag, Star } from 'lucide-react';
import api from '../../services/api';
import type { Customer } from '../../types';
import { formatCurrency, formatDate } from '../../lib/utils';
import DataTable, { type Column } from '../ui/DataTable';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Modal from '../ui/Modal';
import { useToast } from '../../contexts/ToastContext';

function getRFMBadge(spent: number, orders: number) {
  if (orders >= 10 && spent >= 5000000) return { label: 'Champion', variant: 'success' as const };
  if (orders >= 5 && spent >= 2000000) return { label: 'Loyal', variant: 'info' as const };
  if (orders >= 3) return { label: 'Potential', variant: 'warning' as const };
  if (orders >= 1) return { label: 'New', variant: 'default' as const };
  return { label: 'At Risk', variant: 'error' as const };
}

export default function Customers() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [phoneLookup, setPhoneLookup] = useState('');
  const [selected, setSelected] = useState<Customer | null>(null);
  const toast = useToast();
  const pageSize = 20;

  const fetchCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { page, page_size: pageSize };
      if (search) params.search = search;
      const res = await api.customers.getCustomers(params);
      setCustomers(res.results);
      setTotalCount(res.count);
    } catch {
      toast.error('Failed to load customers');
    } finally {
      setLoading(false);
    }
  }, [page, search, toast]);

  useEffect(() => { fetchCustomers(); }, [fetchCustomers]);

  const handlePhoneLookup = async () => {
    if (!phoneLookup.trim()) return;
    try {
      const results = await api.customers.lookupByPhone(phoneLookup.trim());
      if (results.length > 0) {
        setSelected(results[0]);
      } else {
        toast.info('No customer found with that phone number');
      }
    } catch {
      toast.error('Lookup failed');
    }
  };

  const openDetail = async (c: Customer) => {
    try {
      const full = await api.customers.getCustomer(c.id);
      setSelected(full);
    } catch {
      setSelected(c);
    }
  };

  const columns: Column<Customer>[] = [
    {
      key: 'name',
      label: 'Customer',
      sortable: true,
      render: (r) => (
        <div>
          <p className="font-medium text-slate-800">{r.first_name} {r.last_name}</p>
          <p className="text-xs text-slate-500">{r.email}</p>
        </div>
      ),
    },
    { key: 'phone', label: 'Phone' },
    {
      key: 'segment',
      label: 'Segment',
      render: (r) => {
        const seg = getRFMBadge(r.total_spent, r.total_orders);
        return <Badge variant={seg.variant}>{seg.label}</Badge>;
      },
    },
    { key: 'total_orders', label: 'Orders', sortable: true },
    { key: 'total_spent', label: 'Total Spent', sortable: true, render: (r) => formatCurrency(r.total_spent) },
    { key: 'loyalty_points', label: 'Points', render: (r) => <span className="text-amber-600 font-medium">{r.loyalty_points}</span> },
    {
      key: 'tags',
      label: 'Tags',
      render: (r) => (
        <div className="flex gap-1 flex-wrap">
          {r.tags.slice(0, 3).map((t) => (
            <span key={t} className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{t}</span>
          ))}
        </div>
      ),
    },
    { key: 'created_at', label: 'Since', render: (r) => formatDate(r.created_at) },
  ];

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Customers</h2>
          <p className="text-sm text-slate-500">{totalCount} customers</p>
        </div>
      </div>

      <div className="card p-4 flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[200px]">
          <Input
            placeholder="Search name, email..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            icon={<Search className="h-4 w-4" />}
          />
        </div>
        <div className="flex gap-2 items-end">
          <Input
            placeholder="Phone lookup"
            value={phoneLookup}
            onChange={(e) => setPhoneLookup(e.target.value)}
            icon={<Phone className="h-4 w-4" />}
          />
          <Button variant="secondary" size="md" onClick={handlePhoneLookup}>Lookup</Button>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={customers}
        totalCount={totalCount}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        onRowClick={openDetail}
        loading={loading}
        keyExtractor={(r) => r.id}
        emptyMessage="No customers found"
      />

      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected ? `${selected.first_name} ${selected.last_name}` : ''} size="lg">
        {selected && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="text-center p-3 rounded-lg bg-slate-50">
                <ShoppingBag className="h-5 w-5 mx-auto text-slate-400 mb-1" />
                <p className="text-lg font-bold">{selected.total_orders}</p>
                <p className="text-xs text-slate-500">Orders</p>
              </div>
              <div className="text-center p-3 rounded-lg bg-slate-50">
                <p className="text-lg font-bold">{formatCurrency(selected.total_spent)}</p>
                <p className="text-xs text-slate-500">Total Spent</p>
              </div>
              <div className="text-center p-3 rounded-lg bg-slate-50">
                <Star className="h-5 w-5 mx-auto text-amber-400 mb-1" />
                <p className="text-lg font-bold">{selected.loyalty_points}</p>
                <p className="text-xs text-slate-500">Loyalty Points</p>
              </div>
              <div className="text-center p-3 rounded-lg bg-slate-50">
                {(() => { const seg = getRFMBadge(selected.total_spent, selected.total_orders); return <Badge variant={seg.variant}>{seg.label}</Badge>; })()}
                <p className="text-xs text-slate-500 mt-1">Segment</p>
              </div>
            </div>

            <div>
              <p className="text-sm text-slate-500"><strong>Email:</strong> {selected.email}</p>
              <p className="text-sm text-slate-500"><strong>Phone:</strong> {selected.phone}</p>
              <p className="text-sm text-slate-500"><strong>Customer since:</strong> {formatDate(selected.created_at)}</p>
            </div>

            {selected.addresses.length > 0 && (
              <div>
                <h4 className="text-sm font-semibold text-slate-700 mb-2 flex items-center gap-1"><MapPin className="h-4 w-4" /> Addresses</h4>
                <div className="space-y-2">
                  {selected.addresses.map((a) => (
                    <div key={a.id} className="p-3 rounded-lg bg-slate-50 text-sm">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-medium">{a.label}</span>
                        {a.is_default && <Badge variant="success">Default</Badge>}
                      </div>
                      <p>{a.name} - {a.phone}</p>
                      <p>{a.address_line_1}{a.address_line_2 ? `, ${a.address_line_2}` : ''}</p>
                      <p>{a.city}, {a.state} {a.pincode}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selected.tags.length > 0 && (
              <div>
                <h4 className="text-sm font-semibold text-slate-700 mb-2">Tags</h4>
                <div className="flex gap-1 flex-wrap">
                  {selected.tags.map((t) => <Badge key={t}>{t}</Badge>)}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
