import { useState, useEffect, useCallback } from 'react';
import { BarChart3, RefreshCw } from 'lucide-react';
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import api from '../../services/api';
import type { DashboardStats } from '../../types';
import { formatCurrency } from '../../lib/utils';
import Button from '../ui/Button';
import { Card, CardHeader, CardBody } from '../ui/Card';
import { useToast } from '../../contexts/ToastContext';

const PIE_COLORS = ['#4f46e5', '#06b6d4', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6'];

export default function Reports() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const toast = useToast();

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.orders.getOrderStats();
      setStats(data);
    } catch {
      toast.error('Failed to load report data');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { fetchData(); }, [fetchData]);

  if (loading || !stats) {
    return (
      <div className="animate-fade-in space-y-6">
        <h2 className="text-2xl font-bold text-slate-900">Reports</h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="card h-72 animate-pulse bg-slate-100 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  const revenueData = stats.revenue_chart.map((d) => ({
    date: new Date(d.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
    revenue: d.revenue / 100,
    orders: d.orders,
  }));

  const channelData = stats.channel_breakdown.map((c) => ({
    name: c.channel,
    orders: c.orders,
    revenue: c.revenue / 100,
  }));

  const topProducts = stats.top_products.slice(0, 10);

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-6 w-6 text-primary-600" />
          <div>
            <h2 className="text-2xl font-bold text-slate-900">Reports</h2>
            <p className="text-sm text-slate-500">Analytics and business insights</p>
          </div>
        </div>
        <Button variant="secondary" size="sm" icon={<RefreshCw className="h-4 w-4" />} onClick={fetchData}>Refresh</Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>Revenue Trend</CardHeader>
          <CardBody>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={revenueData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 12 }} stroke="#94a3b8" />
                  <YAxis tick={{ fontSize: 12 }} stroke="#94a3b8" />
                  <Tooltip formatter={(v) => [`₹${Number(v).toLocaleString('en-IN')}`, 'Revenue']} contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0' }} />
                  <Line type="monotone" dataKey="revenue" stroke="#4f46e5" strokeWidth={2} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>Order Volume</CardHeader>
          <CardBody>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={revenueData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 12 }} stroke="#94a3b8" />
                  <YAxis tick={{ fontSize: 12 }} stroke="#94a3b8" />
                  <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0' }} />
                  <Bar dataKey="orders" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>Channel Distribution</CardHeader>
          <CardBody>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={channelData} dataKey="orders" nameKey="name" cx="50%" cy="50%" outerRadius={90} label={(e) => e.name}>
                    {channelData.map((_, i) => (
                      <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0' }} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>Top Products</CardHeader>
          <CardBody>
            <div className="space-y-3 max-h-64 overflow-y-auto">
              {topProducts.length === 0 && <p className="text-sm text-slate-400">No data available</p>}
              {topProducts.map((p, i) => (
                <div key={i} className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-3">
                    <span className="w-6 h-6 rounded-full bg-primary-50 text-primary-700 flex items-center justify-center text-xs font-bold">{i + 1}</span>
                    <span className="font-medium text-slate-700 truncate max-w-[200px]">{p.product_name}</span>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold">{formatCurrency(p.revenue)}</p>
                    <p className="text-xs text-slate-500">{p.quantity} sold</p>
                  </div>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="card p-4 text-center">
          <p className="text-2xl font-bold text-slate-900">{stats.total_orders.toLocaleString()}</p>
          <p className="text-xs text-slate-500">Total Orders</p>
        </div>
        <div className="card p-4 text-center">
          <p className="text-2xl font-bold text-slate-900">{formatCurrency(stats.total_revenue)}</p>
          <p className="text-xs text-slate-500">Total Revenue</p>
        </div>
        <div className="card p-4 text-center">
          <p className="text-2xl font-bold text-slate-900">{formatCurrency(stats.avg_order_value)}</p>
          <p className="text-xs text-slate-500">Avg Order Value</p>
        </div>
        <div className="card p-4 text-center">
          <p className="text-2xl font-bold text-slate-900">{stats.conversion_rate.toFixed(1)}%</p>
          <p className="text-xs text-slate-500">Conversion Rate</p>
        </div>
      </div>
    </div>
  );
}
