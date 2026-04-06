import { useState, useEffect, useCallback } from 'react';
import {
  ShoppingCart,
  IndianRupee,
  Clock,
  Truck,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import api from '../../services/api';
import type { DashboardStats, Order } from '../../types';
import { formatCurrency, formatDate } from '../../lib/utils';
import KPICard from '../ui/KPICard';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import { Card, CardHeader, CardBody } from '../ui/Card';
import DataTable, { type Column } from '../ui/DataTable';
import { useToast } from '../../contexts/ToastContext';

export default function Dashboard() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [recentOrders, setRecentOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const toast = useToast();

  const fetchData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    try {
      const [statsData, ordersData] = await Promise.all([
        api.orders.getOrderStats(),
        api.orders.getOrders({ page_size: 10, ordering: '-created_at' }),
      ]);
      setStats(statsData);
      setRecentOrders(ordersData.results);
    } catch {
      toast.error('Failed to load dashboard data');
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

  const chartData = stats?.revenue_chart.map((d) => ({
    date: new Date(d.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
    revenue: d.revenue / 100,
    orders: d.orders,
  })) ?? [];

  const orderColumns: Column<Order>[] = [
    { key: 'order_number', label: 'Order #', sortable: true },
    { key: 'customer', label: 'Customer', render: (r) => `${r.customer.first_name} ${r.customer.last_name}` },
    { key: 'channel', label: 'Channel' },
    { key: 'status', label: 'Status', render: (r) => <Badge status={r.status} /> },
    { key: 'grand_total', label: 'Total', render: (r) => formatCurrency(r.grand_total) },
    { key: 'placed_at', label: 'Date', render: (r) => formatDate(r.placed_at) },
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
          value={String(stats?.orders_today ?? 0)}
          icon={<ShoppingCart className="h-6 w-6" />}
        />
        <KPICard
          label="Today's Revenue"
          value={formatCurrency(stats?.revenue_today ?? 0)}
          icon={<IndianRupee className="h-6 w-6" />}
        />
        <KPICard
          label="Pending Orders"
          value={String(stats?.pending_orders ?? 0)}
          icon={<Clock className="h-6 w-6" />}
        />
        <KPICard
          label="In Transit"
          value={String(stats?.shipped_orders ?? 0)}
          icon={<Truck className="h-6 w-6" />}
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
        <CardHeader>7-Day Revenue</CardHeader>
        <CardBody>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 12 }} stroke="#94a3b8" />
                <YAxis tick={{ fontSize: 12 }} stroke="#94a3b8" />
                <Tooltip
                  formatter={(value) => [`₹${Number(value).toLocaleString('en-IN')}`, 'Revenue']}
                  contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0' }}
                />
                <Bar dataKey="revenue" fill="#4f46e5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardBody>
      </Card>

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
            emptyMessage="No recent orders"
          />
        </div>
      </Card>
    </div>
  );
}
