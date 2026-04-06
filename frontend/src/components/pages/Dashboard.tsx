import { useState, useEffect, useCallback } from 'react';
import {
  ShoppingCart,
  IndianRupee,
  Clock,
  Truck,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import api from '../../services/api';
import type { Order } from '../../types';
import { formatCurrency, formatDate } from '../../lib/utils';
import KPICard from '../ui/KPICard';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import { Card, CardHeader, CardBody } from '../ui/Card';
import DataTable, { type Column } from '../ui/DataTable';
import { useToast } from '../../contexts/ToastContext';

interface Stats {
  today_order_count: number;
  today_revenue_rupees: number;
  ongoing_order_count: number;
  pending_dispatch_count: number;
  in_transit_count: number;
  high_risk_count: number;
  cod_pending_count: number;
}

export default function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [recentOrders, setRecentOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const toast = useToast();

  const fetchData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    try {
      const [statsData, ordersData] = await Promise.all([
        api.orders.getOrderStats().catch(() => null),
        api.orders.getOrders({ page_size: 10, ordering: '-created_at' }).catch(() => ({ results: [] })),
      ]);
      if (statsData) setStats(statsData as Stats);
      setRecentOrders((ordersData as { results: Order[] }).results || []);
    } catch {
      if (!silent) toast.error('Failed to load dashboard data');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchData();
    const interval = setInterval(() => fetchData(true), 30000);
    return () => clearInterval(interval);
  }, [fetchData]);

  const slaBreaches = recentOrders.filter(
    (o) =>
      o.status === 'PROCESSING' &&
      o.confirmed_at &&
      Date.now() - new Date(o.confirmed_at).getTime() > 24 * 60 * 60 * 1000
  );

  const orderColumns: Column<Order>[] = [
    { key: 'order_number', label: 'Order #', sortable: true },
    { key: 'channel', label: 'Channel' },
    { key: 'status', label: 'Status', render: (r) => <Badge status={r.status} /> },
    { key: 'grand_total_paise', label: 'Total', render: (r) => formatCurrency(r.grand_total_paise) },
    { key: 'created_at', label: 'Date', render: (r) => formatDate(r.created_at) },
  ];

  if (loading) {
    return (
      <div className="animate-fade-in space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="card p-6 h-28 animate-pulse bg-slate-100 rounded-xl" />
          ))}
        </div>
        <div className="card h-72 animate-pulse bg-slate-100 rounded-xl" />
      </div>
    );
  }

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Dashboard</h2>
          <p className="text-sm text-slate-500">Real-time overview of your operations</p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon={<RefreshCw className="h-4 w-4" />}
          loading={refreshing}
          onClick={() => fetchData(true)}
        >
          Refresh
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard
          label="Today's Orders"
          value={String(stats?.today_order_count ?? 0)}
          icon={<ShoppingCart className="h-6 w-6" />}
        />
        <KPICard
          label="Today's Revenue"
          value={`₹${(stats?.today_revenue_rupees ?? 0).toLocaleString('en-IN')}`}
          icon={<IndianRupee className="h-6 w-6" />}
        />
        <KPICard
          label="Ongoing Orders"
          value={String(stats?.ongoing_order_count ?? 0)}
          icon={<Clock className="h-6 w-6" />}
        />
        <KPICard
          label="In Transit"
          value={String(stats?.in_transit_count ?? 0)}
          icon={<Truck className="h-6 w-6" />}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <KPICard
          label="Pending Dispatch"
          value={String(stats?.pending_dispatch_count ?? 0)}
          icon={<Clock className="h-6 w-6" />}
        />
        <KPICard
          label="High Risk Orders"
          value={String(stats?.high_risk_count ?? 0)}
          icon={<AlertTriangle className="h-6 w-6" />}
          trend={stats?.high_risk_count ? 'down' : undefined}
        />
        <KPICard
          label="COD Pending"
          value={String(stats?.cod_pending_count ?? 0)}
          icon={<IndianRupee className="h-6 w-6" />}
        />
      </div>

      {slaBreaches.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2 text-amber-700">
              <AlertTriangle className="h-5 w-5" />
              SLA Breach Alerts ({slaBreaches.length})
            </div>
          </CardHeader>
          <CardBody>
            <div className="space-y-2">
              {slaBreaches.slice(0, 5).map((o) => (
                <div key={o.id} className="flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-700">{o.order_number}</span>
                  <span className="text-amber-600">
                    Processing for {Math.floor((Date.now() - new Date(o.confirmed_at!).getTime()) / 3600000)}h
                  </span>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader>Recent Orders</CardHeader>
        <div>
          <DataTable
            columns={orderColumns}
            data={recentOrders}
            totalCount={recentOrders.length}
            page={1}
            pageSize={10}
            onPageChange={() => {}}
            keyExtractor={(r) => r.id}
            emptyMessage="No orders yet — create your first order to get started"
          />
        </div>
      </Card>
    </div>
  );
}
