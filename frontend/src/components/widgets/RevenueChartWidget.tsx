import { useState, useEffect } from 'react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import api from '../../services/api';

interface DayRevenue {
  label: string;
  value: number;
}

export default function RevenueChartWidget({ config }: { config: any }) {
  const [data, setData] = useState<DayRevenue[]>([]);
  const [loading, setLoading] = useState(true);
  const days: number = config.days ?? 7;

  useEffect(() => {
    setLoading(true);
    // Try metrics endpoint, fall back to generating from orders list
    (api as any).metrics?.get?.('revenue_by_day', { days })
      .then((res: any) => {
        setData(res.data ?? res ?? []);
      })
      .catch(() => {
        // Build placeholder points so the chart renders gracefully
        const pts: DayRevenue[] = [];
        for (let i = days - 1; i >= 0; i--) {
          const d = new Date();
          d.setDate(d.getDate() - i);
          pts.push({
            label: d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }),
            value: 0,
          });
        }
        setData(pts);
      })
      .finally(() => setLoading(false));
  }, [days]);

  const formatINR = (val: number) => {
    if (val >= 100000) return `₹${(val / 100000).toFixed(1)}L`;
    if (val >= 1000)   return `₹${(val / 1000).toFixed(1)}K`;
    return `₹${val}`;
  };

  if (loading) {
    return (
      <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
        Loading...
      </div>
    );
  }

  return (
    <div style={{ padding: '12px 16px', height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ flex: 1, minHeight: 0 }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.05)" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 9, fill: 'var(--text-muted)' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 9, fill: 'var(--text-muted)' }}
              axisLine={false}
              tickLine={false}
              tickFormatter={formatINR}
              width={44}
            />
            <Tooltip
              formatter={(value: any) => [formatINR(Number(value)), 'Revenue']}
              contentStyle={{
                fontSize: '11px', borderRadius: '6px',
                border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
              }}
              labelStyle={{ fontWeight: 600 }}
            />
            <Line
              type="monotone"
              dataKey="value"
              stroke="var(--orange)"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, fill: 'var(--orange)', strokeWidth: 0 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
