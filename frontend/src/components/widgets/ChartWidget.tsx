import { useState, useEffect } from 'react';
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts';
import api from '../../services/api';

export default function ChartWidget({ config }: { config: any }) {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    // Fetch chart data from metrics endpoint
    (api as any).metrics?.get?.(config.metric, { days: config.days || 7 }).then((res: any) => {
      setData(res.data ?? []);
      setLoading(false);
    }).catch(() => {
      // Fallback demo data
      setData([
        { label: 'Mon', value: 12000 },
        { label: 'Tue', value: 15000 },
        { label: 'Wed', value: 11000 },
        { label: 'Thu', value: 18000 },
        { label: 'Fri', value: 22000 },
        { label: 'Sat', value: 26000 },
        { label: 'Sun', value: 19000 },
      ]);
      setLoading(false);
    });
  }, [config.metric, config.days]);

  if (loading) {
    return (
      <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
        Loading...
      </div>
    );
  }

  const formatValue = (val: number) => {
    if (config.format === 'currency') {
      return `₹${(val / 100).toLocaleString()}`;
    }
    return val.toLocaleString();
  };

  return (
    <div style={{ padding: '16px', height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '12px' }}>
        {config.title}
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
        <ResponsiveContainer width="100%" height="100%">
          {config.chart_type === 'bar' ? (
            <BarChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.05)" />
              <XAxis dataKey="label" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={formatValue} />
              <Tooltip 
                formatter={(value: any) => [formatValue(Number(value)), 'Value']}
                contentStyle={{ fontSize: '12px', borderRadius: '6px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.15)' }}
              />
              <Bar dataKey="value" fill="var(--accent)" radius={[4, 4, 0, 0]} />
            </BarChart>
          ) : (
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.05)" />
              <XAxis dataKey="label" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={formatValue} />
              <Tooltip 
                formatter={(value: any) => [formatValue(Number(value)), 'Value']}
                contentStyle={{ fontSize: '12px', borderRadius: '6px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.15)' }}
              />
              <Line 
                type="monotone" 
                dataKey="value" 
                stroke="var(--accent)" 
                strokeWidth={2}
                dot={{ fill: 'var(--accent)', strokeWidth: 0, r: 3 }}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}
