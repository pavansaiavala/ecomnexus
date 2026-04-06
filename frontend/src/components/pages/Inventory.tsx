import { useState, useEffect, useCallback } from 'react';
import { Warehouse, Search, RefreshCw } from 'lucide-react';
import api from '../../services/api';
import type { StockBucket, PlatformInventory } from '../../types';
import DataTable, { type Column } from '../ui/DataTable';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Select from '../ui/Select';
import { useToast } from '../../contexts/ToastContext';

const TABS = ['Stock Buckets', 'Platform Inventory'] as const;

export default function Inventory() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Stock Buckets');
  const [buckets, setBuckets] = useState<StockBucket[]>([]);
  const [platformInv, setPlatformInv] = useState<PlatformInventory[]>([]);
  const [bucketsCount, setBucketsCount] = useState(0);
  const [platformCount, setPlatformCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [warehouseFilter, setWarehouseFilter] = useState('');
  const [search, setSearch] = useState('');
  const toast = useToast();
  const pageSize = 20;

  const fetchBuckets = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { page, page_size: pageSize };
      if (warehouseFilter) params.warehouse = warehouseFilter;
      if (search) params.search = search;
      const res = await api.inventory.getStockBuckets(params);
      setBuckets(res.results);
      setBucketsCount(res.count);
    } catch {
      toast.error('Failed to load stock buckets');
    } finally {
      setLoading(false);
    }
  }, [page, warehouseFilter, search, toast]);

  const fetchPlatform = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { page, page_size: pageSize };
      if (search) params.search = search;
      const res = await api.inventory.getPlatformInventory(params);
      setPlatformInv(res.results);
      setPlatformCount(res.count);
    } catch {
      toast.error('Failed to load platform inventory');
    } finally {
      setLoading(false);
    }
  }, [page, search, toast]);

  useEffect(() => {
    setPage(1);
  }, [tab]);

  useEffect(() => {
    if (tab === 'Stock Buckets') fetchBuckets();
    else fetchPlatform();
  }, [tab, fetchBuckets, fetchPlatform]);

  const bucketColumns: Column<StockBucket>[] = [
    { key: 'sku', label: 'SKU', sortable: true },
    { key: 'warehouse', label: 'Warehouse' },
    { key: 'available', label: 'Available', sortable: true, render: (r) => <span className="font-semibold text-green-700">{r.available}</span> },
    { key: 'reserved', label: 'Reserved', render: (r) => <span className="text-amber-600">{r.reserved}</span> },
    { key: 'damaged', label: 'Damaged', render: (r) => <span className={r.damaged > 0 ? 'text-red-600' : ''}>{r.damaged}</span> },
    { key: 'in_transit', label: 'In Transit', render: (r) => <span className="text-blue-600">{r.in_transit}</span> },
    { key: 'total', label: 'Total', sortable: true, render: (r) => <span className="font-bold">{r.total}</span> },
  ];

  const platformColumns: Column<PlatformInventory>[] = [
    { key: 'sku', label: 'SKU', sortable: true },
    { key: 'platform', label: 'Platform', render: (r) => <Badge variant="info">{r.platform}</Badge> },
    { key: 'synced_quantity', label: 'Synced Qty', sortable: true, render: (r) => <span className="font-semibold">{r.synced_quantity}</span> },
    {
      key: 'last_synced_at',
      label: 'Last Synced',
      render: (r) => {
        const ago = Date.now() - new Date(r.last_synced_at).getTime();
        const stale = ago > 3600000;
        return <span className={stale ? 'text-amber-600' : 'text-slate-600'}>{new Date(r.last_synced_at).toLocaleString('en-IN')}</span>;
      },
    },
  ];

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Inventory</h2>
          <p className="text-sm text-slate-500">Stock management and platform sync</p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon={<RefreshCw className="h-4 w-4" />}
          onClick={() => { if (tab === 'Stock Buckets') fetchBuckets(); else fetchPlatform(); }}
        >
          Refresh
        </Button>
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
        <div className="flex-1 min-w-[200px]">
          <Input
            placeholder="Search SKU..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            icon={<Search className="h-4 w-4" />}
          />
        </div>
        {tab === 'Stock Buckets' && (
          <div className="w-48">
            <Select
              options={[
                { value: '', label: 'All Warehouses' },
                { value: 'MAIN', label: 'Main Warehouse' },
                { value: 'SECONDARY', label: 'Secondary' },
              ]}
              value={warehouseFilter}
              onChange={(e) => { setWarehouseFilter(e.target.value); setPage(1); }}
            />
          </div>
        )}
      </div>

      {tab === 'Stock Buckets' ? (
        <DataTable
          columns={bucketColumns}
          data={buckets}
          totalCount={bucketsCount}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          loading={loading}
          keyExtractor={(r) => r.id}
          emptyMessage="No stock buckets found"
        />
      ) : (
        <DataTable
          columns={platformColumns}
          data={platformInv}
          totalCount={platformCount}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          loading={loading}
          keyExtractor={(r) => r.id}
          emptyMessage="No platform inventory found"
        />
      )}
    </div>
  );
}
