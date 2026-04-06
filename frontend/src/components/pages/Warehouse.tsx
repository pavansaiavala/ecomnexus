import { useState, useEffect, useCallback } from 'react';
import { Warehouse as WarehouseIcon, Grid3X3, ListChecks, RotateCw, Search } from 'lucide-react';
import api from '../../services/api';
import type { StockBucket } from '../../types';
import DataTable, { type Column } from '../ui/DataTable';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Input from '../ui/Input';
import { Card, CardHeader, CardBody } from '../ui/Card';
import { useToast } from '../../contexts/ToastContext';

const TABS = ['Zones', 'Bin Locations', 'Pick Tasks', 'Cycle Count'] as const;

const MOCK_ZONES = [
  { id: 1, name: 'Zone A - Inbound', type: 'INBOUND', bins: 24, utilization: 78 },
  { id: 2, name: 'Zone B - Storage', type: 'STORAGE', bins: 120, utilization: 65 },
  { id: 3, name: 'Zone C - Packing', type: 'PACKING', bins: 16, utilization: 92 },
  { id: 4, name: 'Zone D - Outbound', type: 'OUTBOUND', bins: 32, utilization: 45 },
];

const MOCK_BINS = Array.from({ length: 48 }, (_, i) => ({
  id: i + 1,
  code: `${String.fromCharCode(65 + Math.floor(i / 12))}-${String(Math.floor((i % 12) / 4) + 1).padStart(2, '0')}-${String((i % 4) + 1).padStart(2, '0')}`,
  zone: MOCK_ZONES[Math.floor(i / 12)].name,
  occupied: Math.random() > 0.3,
  sku: Math.random() > 0.3 ? `SKU-${1000 + i}` : null,
  quantity: Math.random() > 0.3 ? Math.floor(Math.random() * 100) : 0,
}));

const MOCK_TASKS = [
  { id: 1, task_number: 'PICK-001', order: 'ORD-1234', items: 3, status: 'PENDING', zone: 'Zone B', assignee: 'Rahul' },
  { id: 2, task_number: 'PICK-002', order: 'ORD-1235', items: 1, status: 'IN_PROGRESS', zone: 'Zone B', assignee: 'Priya' },
  { id: 3, task_number: 'PICK-003', order: 'ORD-1236', items: 5, status: 'COMPLETED', zone: 'Zone C', assignee: 'Amit' },
  { id: 4, task_number: 'PICK-004', order: 'ORD-1237', items: 2, status: 'PENDING', zone: 'Zone B', assignee: null },
  { id: 5, task_number: 'PICK-005', order: 'ORD-1238', items: 4, status: 'IN_PROGRESS', zone: 'Zone A', assignee: 'Rahul' },
];

export default function Warehouse() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Zones');
  const [stockBuckets, setStockBuckets] = useState<StockBucket[]>([]);
  const [bucketsCount, setBucketsCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const toast = useToast();
  const pageSize = 20;

  const fetchCycleData = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { page, page_size: pageSize };
      if (search) params.search = search;
      const res = await api.inventory.getStockBuckets(params);
      setStockBuckets(res.results);
      setBucketsCount(res.count);
    } catch {
      toast.error('Failed to load cycle count data');
    } finally {
      setLoading(false);
    }
  }, [page, search, toast]);

  useEffect(() => {
    if (tab === 'Cycle Count') fetchCycleData();
  }, [tab, fetchCycleData]);

  const cycleColumns: Column<StockBucket>[] = [
    { key: 'sku', label: 'SKU', sortable: true },
    { key: 'warehouse', label: 'Warehouse' },
    { key: 'available', label: 'System Count', render: (r) => <span className="font-semibold">{r.available}</span> },
    { key: 'total', label: 'Total', render: (r) => <span className="font-bold">{r.total}</span> },
    { key: 'damaged', label: 'Damaged', render: (r) => <span className={r.damaged > 0 ? 'text-red-600' : ''}>{r.damaged}</span> },
  ];

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex items-center gap-2">
        <WarehouseIcon className="h-6 w-6 text-primary-600" />
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Warehouse Management</h2>
          <p className="text-sm text-slate-500">WMS zones, bins, and pick operations</p>
        </div>
      </div>

      <div className="flex gap-1 border-b border-slate-200">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => { setTab(t); setPage(1); }}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition ${tab === t ? 'border-primary-600 text-primary-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'Zones' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {MOCK_ZONES.map((zone) => (
            <Card key={zone.id}>
              <CardBody>
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-semibold text-slate-800">{zone.name}</h3>
                    <Badge variant={zone.type === 'STORAGE' ? 'info' : zone.type === 'PACKING' ? 'warning' : 'default'}>{zone.type}</Badge>
                  </div>
                  <div className="text-right">
                    <p className="text-2xl font-bold text-slate-900">{zone.bins}</p>
                    <p className="text-xs text-slate-500">bins</p>
                  </div>
                </div>
                <div className="mt-4">
                  <div className="flex justify-between text-xs text-slate-500 mb-1">
                    <span>Utilization</span>
                    <span>{zone.utilization}%</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${zone.utilization > 85 ? 'bg-red-500' : zone.utilization > 60 ? 'bg-amber-500' : 'bg-green-500'}`}
                      style={{ width: `${zone.utilization}%` }}
                    />
                  </div>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {tab === 'Bin Locations' && (
        <div>
          <div className="grid grid-cols-6 md:grid-cols-8 lg:grid-cols-12 gap-2">
            {MOCK_BINS.map((bin) => (
              <div
                key={bin.id}
                title={`${bin.code}${bin.sku ? ` - ${bin.sku} (${bin.quantity})` : ' - Empty'}`}
                className={`aspect-square rounded-lg flex items-center justify-center text-[10px] font-mono cursor-pointer transition ${
                  bin.occupied ? 'bg-primary-100 text-primary-700 hover:bg-primary-200' : 'bg-slate-50 text-slate-400 hover:bg-slate-100'
                }`}
              >
                {bin.code.split('-').pop()}
              </div>
            ))}
          </div>
          <div className="flex items-center gap-4 mt-4 text-xs text-slate-500">
            <div className="flex items-center gap-1"><div className="h-3 w-3 rounded bg-primary-100" /> Occupied</div>
            <div className="flex items-center gap-1"><div className="h-3 w-3 rounded bg-slate-50 border border-slate-200" /> Empty</div>
          </div>
        </div>
      )}

      {tab === 'Pick Tasks' && (
        <div className="space-y-3">
          {MOCK_TASKS.map((task) => (
            <Card key={task.id}>
              <CardBody>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div>
                      <p className="font-mono font-semibold text-slate-800">{task.task_number}</p>
                      <p className="text-xs text-slate-500">Order: {task.order}</p>
                    </div>
                    <Badge variant={task.status === 'COMPLETED' ? 'success' : task.status === 'IN_PROGRESS' ? 'info' : 'warning'}>
                      {task.status.replace(/_/g, ' ')}
                    </Badge>
                  </div>
                  <div className="text-right text-sm">
                    <p>{task.items} items</p>
                    <p className="text-xs text-slate-500">{task.zone}</p>
                    <p className="text-xs text-slate-500">{task.assignee ?? 'Unassigned'}</p>
                  </div>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {tab === 'Cycle Count' && (
        <>
          <div className="card p-4">
            <Input
              placeholder="Search SKU..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              icon={<Search className="h-4 w-4" />}
            />
          </div>
          <DataTable
            columns={cycleColumns}
            data={stockBuckets}
            totalCount={bucketsCount}
            page={page}
            pageSize={pageSize}
            onPageChange={setPage}
            loading={loading}
            keyExtractor={(r) => r.id}
            emptyMessage="No stock data found"
          />
        </>
      )}
    </div>
  );
}
