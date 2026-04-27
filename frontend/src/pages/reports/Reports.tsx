import { useState, useEffect, useCallback } from 'react';
import {
  TrendingUp, Package, Activity, Users, Calendar,
  Download, Sparkles, Loader2, CheckCircle,
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';
import ReportScheduleModal from '../../components/reports/ReportScheduleModal';

// ─── Types ────────────────────────────────────────────────────────────────────

type Tab = 'sales' | 'inventory' | 'operations' | 'customers' | 'scheduled';
type DateRangePreset = '7' | '30' | '90';

interface DateRange {
  from: string;
  to: string;
  preset: DateRangePreset;
}

interface ScheduledReport {
  id: string;
  name: string;
  domain?: string;
  schedule?: { frequency: string } | null;
  recipients?: string[];
  last_run_at?: string | null;
  is_active?: boolean;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const card: React.CSSProperties = {
  background: 'var(--card-bg, #fff)',
  border: '1px solid var(--border, #e5e7eb)',
  borderRadius: 'var(--radius, 12px)',
  boxShadow: 'var(--shadow, 0 1px 4px rgba(0,0,0,0.06))',
  padding: '20px 22px',
};

function makeDateRange(preset: DateRangePreset): DateRange {
  const to = new Date();
  const from = new Date();
  from.setDate(to.getDate() - Number(preset));
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  return { from: fmt(from), to: fmt(to), preset };
}

function kpiChange(val: number) {
  const positive = val >= 0;
  return (
    <span style={{ fontSize: 12, fontWeight: 600, color: positive ? '#16a34a' : '#dc2626' }}>
      {positive ? '▲' : '▼'} {Math.abs(val).toFixed(1)}%
    </span>
  );
}

// CSS-only bar chart — renders a column chart using flex + divs
function CssBarChart({
  data,
  xKey,
  yKey,
  color = '#C8400A',
  formatY,
  height = 200,
}: {
  data: Record<string, any>[];
  xKey: string;
  yKey: string;
  color?: string;
  formatY?: (v: number) => string;
  height?: number;
}) {
  if (!data.length) return <div style={{ color: 'var(--text-muted)', fontSize: 13, padding: 20, textAlign: 'center' }}>No data</div>;
  const max = Math.max(...data.map(d => Number(d[yKey]) || 0), 1);
  const fmt = formatY ?? ((v: number) => v.toLocaleString());
  return (
    <div role="img" aria-label={`Bar chart: ${data.map(d => `${d[xKey]} ${fmt(Number(d[yKey]) || 0)}`).join(', ')}`} style={{ width: '100%', overflowX: 'auto' }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height, minWidth: data.length * 28 }}>
        {data.map((d, i) => {
          const val = Number(d[yKey]) || 0;
          const pct = (val / max) * 100;
          return (
            <div
              key={i}
              title={`${d[xKey]}: ${fmt(val)}`}
              style={{
                flex: 1, minWidth: 20, display: 'flex', flexDirection: 'column',
                alignItems: 'center', gap: 4, cursor: 'default',
              }}
            >
              <div style={{ height: `${pct}%`, width: '100%', background: color, borderRadius: '3px 3px 0 0', transition: 'height 0.4s ease' }} />
              <div style={{ fontSize: 9, color: 'var(--text-muted)', writingMode: 'vertical-rl', transform: 'rotate(180deg)', maxHeight: 48, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {d[xKey]}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Horizontal bar — e.g. carrier breakdown
function HorizBar({ label, value, total, color = '#C8400A', suffix = '' }: {
  label: string; value: number; total: number; color?: string; suffix?: string;
}) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 500, marginBottom: 4 }}>
        <span>{label}</span>
        <span style={{ fontWeight: 700, color }}>{value.toLocaleString()}{suffix} <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 400 }}>({pct}%)</span></span>
      </div>
      <div style={{ height: 8, borderRadius: 4, background: 'rgba(0,0,0,0.07)', overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${pct}%`, background: color, borderRadius: 4, transition: 'width 0.6s ease' }} />
      </div>
    </div>
  );
}

// ─── Sales Tab ────────────────────────────────────────────────────────────────

interface SalesKpis {
  revenue: number;
  orders: number;
  aov: number;
  newCustomers: number;
}

function SalesTab({ dateRange }: { dateRange: DateRange }) {
  const [kpis, setKpis] = useState<SalesKpis>({ revenue: 0, orders: 0, aov: 0, newCustomers: 0 });
  const [chartData, setChartData] = useState<{ date: string; revenue: number }[]>([]);
  const [aiText, setAiText] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        // Fetch orders grouped by date for chart + KPIs
        const [ordersRes, customersRes] = await Promise.allSettled([
          api.orders.list({
            date_from: dateRange.from,
            date_to: dateRange.to,
            page_size: 500,
          }),
          api.customers.list({
            created_after: dateRange.from,
            page_size: 1,
          }),
        ]);

        if (!active) return;

        // Derive KPIs from orders list
        if (ordersRes.status === 'fulfilled') {
          const raw = ordersRes.value as any;
          const results: any[] = raw.results ?? (Array.isArray(raw) ? raw : []);
          const totalRevenue = results.reduce((s: number, o: any) => s + (Number(o.total_amount_paise ?? o.total_paise ?? 0)), 0);
          const totalOrders = raw.count ?? results.length;
          const aov = totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0;

          // Build daily chart data
          const byDate: Record<string, number> = {};
          for (const o of results) {
            const day = (o.created_at ?? o.date ?? '').slice(0, 10);
            if (day) byDate[day] = (byDate[day] ?? 0) + Number(o.total_amount_paise ?? o.total_paise ?? 0);
          }
          const sorted = Object.entries(byDate)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([date, revenue]) => ({ date: date.slice(5), revenue })); // MM-DD display

          if (active) {
            setChartData(sorted);
            setKpis(prev => ({ ...prev, revenue: totalRevenue, orders: totalOrders, aov }));
          }
        }

        if (customersRes.status === 'fulfilled') {
          const c = customersRes.value as any;
          if (active) setKpis(prev => ({ ...prev, newCustomers: c.count ?? 0 }));
        }
      } catch { /* use defaults */ } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [dateRange]);

  const generateSummary = async () => {
    setAiLoading(true);
    setAiText('');
    try {
      const res = await (api as any).zeron?.chat?.(
        `Generate sales executive summary for last ${dateRange.preset} days`,
        { page: 'reports' }
      );
      setAiText(res?.message ?? res?.content ?? 'Summary not available.');
    } catch {
      setAiText('Unable to generate summary at this time.');
    } finally {
      setAiLoading(false);
    }
  };

  const kpiCards = [
    { label: 'Total Revenue', value: `₹${(kpis.revenue / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`, change: null },
    { label: 'Total Orders', value: kpis.orders.toLocaleString(), change: null },
    { label: 'Avg Order Value', value: `₹${(kpis.aov / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`, change: null },
    { label: 'New Customers', value: kpis.newCustomers.toLocaleString(), change: null },
  ];

  if (loading) return <Spinner />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* KPI row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 14 }}>
        {kpiCards.map(k => (
          <div key={k.label} style={card}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>{k.label}</div>
            <div style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>{k.value}</div>
            {k.change !== null && <div>{kpiChange(k.change)} <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>vs prev period</span></div>}
          </div>
        ))}
      </div>

      {/* Chart + AI */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: 16 }}>
        <div style={card}>
          <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>Revenue by Day</div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 16 }}>
            {dateRange.from} — {dateRange.to} · revenue in ₹
          </div>
          {chartData.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: 13, padding: '40px 0', textAlign: 'center' }}>
              No order data for this period
            </div>
          ) : (
            <CssBarChart
              data={chartData}
              xKey="date"
              yKey="revenue"
              color="#C8400A"
              formatY={v => `₹${(v / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
              height={220}
            />
          )}
        </div>

        {/* AI card */}
        <div style={{
          ...card,
          background: 'linear-gradient(135deg, #4338CA 0%, #6366F1 60%, #818CF8 100%)',
          border: 'none', color: '#fff', display: 'flex', flexDirection: 'column', gap: 12,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={16} />
            <span style={{ fontWeight: 700, fontSize: 14 }}>Sales Intelligence</span>
          </div>
          <div style={{ fontSize: 12, opacity: 0.8, lineHeight: 1.5 }}>
            AI-powered summary of your sales performance and key trends.
          </div>
          {aiText && (
            <div style={{ fontSize: 12, lineHeight: 1.6, background: 'rgba(255,255,255,0.1)', borderRadius: 8, padding: '10px 12px' }}>
              {aiText}
            </div>
          )}
          <button onClick={generateSummary} disabled={aiLoading} style={{
            marginTop: 'auto', padding: '9px 14px', borderRadius: 8,
            background: 'rgba(255,255,255,0.2)', border: '1px solid rgba(255,255,255,0.3)',
            color: '#fff', fontWeight: 600, fontSize: 13, cursor: 'pointer',
            display: 'flex', alignItems: 'center', gap: 6,
          }}>
            {aiLoading ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
            {aiLoading ? 'Generating…' : 'Generate Summary'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Inventory Tab ────────────────────────────────────────────────────────────

interface AgingBucket {
  age_days_min: number;
  age_days_max: number | null;
  sku_count: number;
  value_paise: number;
}

const BUCKET_COLORS = ['#C8400A', '#CC4E23', '#f59e0b', '#f97316'];

function InventoryTab() {
  const [buckets, setBuckets] = useState<AgingBucket[]>([]);
  const [loading, setLoading] = useState(true);
  const [agingError, setAgingError] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const res = await api.inventory.getAgingReport() as any;
        if (active) {
          const list: AgingBucket[] = res.buckets ?? res.results ?? [];
          setBuckets(list);
          setAgingError(list.length === 0);
        }
      } catch {
        if (active) setAgingError(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  function bucketLabel(b: AgingBucket) {
    if (b.age_days_max == null) return `${b.age_days_min}d+`;
    return `${b.age_days_min}-${b.age_days_max}d`;
  }

  const maxValue = Math.max(...buckets.map(b => b.value_paise), 1);

  if (loading) return <Spinner />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={card}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>Inventory Aging Analysis</div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 20 }}>Stock age buckets by SKU count and value</div>

        {agingError ? (
          <div style={{ color: 'var(--text-muted)', fontSize: 14, padding: '40px 0', textAlign: 'center' }}>
            Aging report not available
          </div>
        ) : (
          <>
            {/* CSS bar chart */}
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, height: 200, marginBottom: 16 }}>
              {buckets.map((b, i) => {
                const pct = (b.value_paise / maxValue) * 100;
                const color = BUCKET_COLORS[i % BUCKET_COLORS.length];
                return (
                  <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, height: '100%', justifyContent: 'flex-end' }}>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', textAlign: 'center' }}>
                      ₹{(b.value_paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                    </div>
                    <div
                      title={`${bucketLabel(b)}: ${b.sku_count} SKUs, ₹${(b.value_paise / 100).toLocaleString()}`}
                      style={{ width: '100%', height: `${Math.max(pct, 2)}%`, background: color, borderRadius: '4px 4px 0 0', transition: 'height 0.4s ease' }}
                    />
                    <div style={{ fontSize: 11, fontWeight: 600, color, textAlign: 'center' }}>{bucketLabel(b)}</div>
                  </div>
                );
              })}
            </div>

            {/* Detail table */}
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'rgba(0,0,0,0.02)', borderBottom: '1px solid rgba(0,0,0,0.06)' }}>
                  {['Age Bucket', 'SKU Count', 'Stock Value'].map(h => (
                    <th key={h} style={{ padding: '8px 12px', textAlign: 'left', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {buckets.map((b, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                    <td style={{ padding: '10px 12px', fontWeight: 600, color: BUCKET_COLORS[i % BUCKET_COLORS.length] }}>{bucketLabel(b)}</td>
                    <td style={{ padding: '10px 12px', fontSize: 13 }}>{b.sku_count.toLocaleString()} SKUs</td>
                    <td style={{ padding: '10px 12px', fontSize: 13 }}>₹{(b.value_paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </div>
  );
}

// ─── Operations Tab ───────────────────────────────────────────────────────────

interface CarrierStat { carrier_name: string; count: number; }
interface StatusStat  { status: string; count: number; }

interface ShipmentStats {
  by_carrier: CarrierStat[];
  by_status: StatusStat[];
  avg_delivery_days: number | null;
}

const STATUS_COLORS: Record<string, string> = {
  DELIVERED: '#16a34a',
  IN_TRANSIT: '#3b82f6',
  PENDING: '#f59e0b',
  RTO: '#f97316',
  CANCELLED: '#dc2626',
};

function OperationsTab({ dateRange }: { dateRange: DateRange }) {
  const [stats, setStats] = useState<ShipmentStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const res = await api.logistics.getShipmentStats({
          date_from: dateRange.from,
          date_to: dateRange.to,
        }) as any;
        if (active) setStats(res as ShipmentStats);
      } catch {
        if (active) setUnavailable(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [dateRange]);

  if (loading) return <Spinner />;

  if (unavailable || !stats) {
    return (
      <div style={{ ...card, padding: 40, textAlign: 'center' }}>
        <Activity size={36} style={{ color: 'var(--text-muted)', marginBottom: 12 }} />
        <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 6 }}>Operations data not available</div>
        <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Shipment stats endpoint is not configured.</div>
      </div>
    );
  }

  const carrierTotal = stats.by_carrier.reduce((s, c) => s + c.count, 0);
  const statusTotal  = stats.by_status.reduce((s, c) => s + c.count, 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* KPI: avg delivery days */}
      {stats.avg_delivery_days !== null && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 14 }}>
          <div style={card}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>Avg Delivery Days</div>
            <div style={{ fontSize: 28, fontWeight: 700 }}>{stats.avg_delivery_days?.toFixed(1)}</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>days from dispatch to delivery</div>
          </div>
          <div style={card}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>Total Shipments</div>
            <div style={{ fontSize: 28, fontWeight: 700 }}>{statusTotal.toLocaleString()}</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>in selected period</div>
          </div>
          <div style={card}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>Carriers Active</div>
            <div style={{ fontSize: 28, fontWeight: 700 }}>{stats.by_carrier.length}</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>carriers with shipments</div>
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        {/* Carrier breakdown */}
        <div style={card}>
          <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 16 }}>Carrier Breakdown</div>
          {stats.by_carrier.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: 13, padding: '20px 0', textAlign: 'center' }}>No carrier data</div>
          ) : (
            stats.by_carrier.map((c, i) => (
              <HorizBar
                key={c.carrier_name}
                label={c.carrier_name}
                value={c.count}
                total={carrierTotal}
                color={BUCKET_COLORS[i % BUCKET_COLORS.length]}
                suffix=" shipments"
              />
            ))
          )}
        </div>

        {/* Status breakdown */}
        <div style={card}>
          <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 16 }}>Shipment Status</div>
          {stats.by_status.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: 13, padding: '20px 0', textAlign: 'center' }}>No status data</div>
          ) : (
            stats.by_status.map(s => (
              <HorizBar
                key={s.status}
                label={s.status.replace(/_/g, ' ')}
                value={s.count}
                total={statusTotal}
                color={STATUS_COLORS[s.status] ?? '#94a3b8'}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Customers Tab ────────────────────────────────────────────────────────────

interface CustomerKpis {
  newCustomers: number;
  repeatCustomers: number;
  topByLtv: any[];
}

function CustomersTab({ dateRange }: { dateRange: DateRange }) {
  const [kpis, setKpis] = useState<CustomerKpis>({ newCustomers: 0, repeatCustomers: 0, topByLtv: [] });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const [newRes, repeatRes, topRes] = await Promise.allSettled([
          api.customers.list({ created_after: dateRange.from, page_size: 1 }),
          api.customers.list({ is_repeat: true, page_size: 1 }),
          api.customers.list({ ordering: '-lifetime_value_paise', page_size: 5 }),
        ]);
        if (!active) return;
        const newCount = newRes.status === 'fulfilled' ? (newRes.value as any).count ?? 0 : 0;
        const repeatCount = repeatRes.status === 'fulfilled' ? (repeatRes.value as any).count ?? 0 : 0;
        const topByLtv = topRes.status === 'fulfilled' ? ((topRes.value as any).results ?? []) : [];
        setKpis({ newCustomers: newCount, repeatCustomers: repeatCount, topByLtv });
      } catch { /* use defaults */ } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [dateRange]);

  if (loading) return <Spinner />;

  const kpiCards = [
    { label: 'New Customers (period)', value: kpis.newCustomers.toLocaleString(), color: 'var(--purple, #C8400A)' },
    { label: 'Repeat Customers', value: kpis.repeatCustomers.toLocaleString(), color: '#16a34a' },
    { label: 'Acquisition Rate', value: kpis.newCustomers > 0 && kpis.repeatCustomers > 0
        ? `${((kpis.newCustomers / (kpis.newCustomers + kpis.repeatCustomers)) * 100).toFixed(1)}%`
        : '—', color: '#3b82f6' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* KPI row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 14 }}>
        {kpiCards.map(k => (
          <div key={k.label} style={card}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>{k.label}</div>
            <div style={{ fontSize: 26, fontWeight: 700, color: k.color }}>{k.value}</div>
          </div>
        ))}
      </div>

      {/* Top customers by LTV */}
      <div style={card}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>Top Customers by Lifetime Value</div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 16 }}>Top 5 by LTV — highest spenders</div>
        {kpis.topByLtv.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', fontSize: 13, padding: '24px 0', textAlign: 'center' }}>No customer data available</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'rgba(0,0,0,0.02)', borderBottom: '1px solid rgba(0,0,0,0.06)' }}>
                {['#', 'Name / Email', 'Orders', 'Lifetime Value'].map(h => (
                  <th key={h} style={{ padding: '8px 12px', textAlign: 'left', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {kpis.topByLtv.map((c: any, i: number) => (
                <tr key={c.id ?? i} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                  <td style={{ padding: '10px 12px', fontSize: 13, color: 'var(--text-muted)', fontWeight: 700 }}>{i + 1}</td>
                  <td style={{ padding: '10px 12px', fontSize: 13, fontWeight: 600 }}>
                    {c.full_name ?? c.name ?? c.email ?? `Customer #${c.id?.slice(0, 8) ?? i + 1}`}
                    {c.email && <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 400 }}>{c.email}</div>}
                  </td>
                  <td style={{ padding: '10px 12px', fontSize: 13 }}>{(c.total_orders ?? c.order_count ?? '—').toLocaleString?.() ?? '—'}</td>
                  <td style={{ padding: '10px 12px', fontSize: 13, fontWeight: 700, color: 'var(--purple, #C8400A)' }}>
                    {c.lifetime_value_paise != null
                      ? `₹${(c.lifetime_value_paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ─── Scheduled Tab ────────────────────────────────────────────────────────────

interface ReportRun {
  id: string;
  status: string;
  created_at?: string;
  completed_at?: string;
  template?: string;
  template_name?: string;
}

function ScheduledTab() {
  const { error: showError, success } = useToast();
  const [reports, setReports] = useState<ScheduledReport[]>([]);
  const [runs, setRuns] = useState<ReportRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [runsLoading, setRunsLoading] = useState(false);
  const [scheduling, setScheduling] = useState<ScheduledReport | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.reports.listTemplates();
      setReports((res as any).results ?? []);
    } catch {
      showError('Failed to load scheduled reports');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  const loadRuns = useCallback(async () => {
    setRunsLoading(true);
    try {
      const res = await api.reports.listRuns();
      const list: ReportRun[] = (res as any).results ?? [];
      setRuns(list);
    } catch {
      // non-fatal — runs section stays empty
    } finally {
      setRunsLoading(false);
    }
  }, []);

  useEffect(() => { load(); loadRuns(); }, [load, loadRuns]);

  const handleDownload = async (runId: string) => {
    setDownloading(runId);
    try {
      const { blob, filename } = await api.reports.downloadReportRun(runId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      success('Report downloaded');
    } catch {
      showError('Download failed');
    } finally {
      setDownloading(null);
    }
  };

  const thStyle: React.CSSProperties = {
    padding: '10px 16px', textAlign: 'left',
    fontSize: 11, fontWeight: 700, textTransform: 'uppercase',
    letterSpacing: '0.06em', color: 'var(--text-muted)',
  };
  const tdStyle: React.CSSProperties = { padding: '14px 16px', fontSize: 13 };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 18 }}>Automated Reporting</div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>Schedule reports to run and deliver automatically</div>
        </div>
        <button onClick={() => setScheduling({} as ScheduledReport)} style={{
          padding: '9px 18px', borderRadius: 8,
          background: 'var(--grad-sun-veggie, linear-gradient(135deg,#f59e0b,#16a34a))',
          border: 'none', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer',
          display: 'flex', alignItems: 'center', gap: 6,
        }}>
          <Calendar size={14} /> Create Schedule
        </button>
      </div>

      {/* Scheduled templates table */}
      <div style={{ background: 'var(--card-bg, #fff)', border: '1px solid var(--border)', borderRadius: 'var(--radius, 12px)', overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: 40, textAlign: 'center' }}><Loader2 size={20} className="spin" /></div>
        ) : reports.length === 0 ? (
          <div style={{ padding: '60px 24px', textAlign: 'center' }}>
            <Calendar size={36} style={{ color: 'var(--text-muted)', marginBottom: 12 }} />
            <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 6 }}>No scheduled reports</div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>Create a schedule to automate report delivery</div>
            <button onClick={() => setScheduling({} as ScheduledReport)} style={{
              padding: '8px 18px', borderRadius: 8, border: '1px solid var(--border)',
              background: 'var(--bg)', cursor: 'pointer', fontWeight: 600, fontSize: 13,
            }}>Create Schedule</button>
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'rgba(0,0,0,0.02)', borderBottom: '1px solid rgba(0,0,0,0.06)' }}>
                {['Report Name', 'Type', 'Frequency', 'Recipients', 'Last Run', 'Status', ''].map(h => (
                  <th key={h} style={thStyle}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {reports.map(r => (
                <tr key={r.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                  <td style={{ ...tdStyle, fontWeight: 600 }}>{r.name}</td>
                  <td style={{ ...tdStyle, color: 'var(--text-secondary)', textTransform: 'capitalize' }}>{r.domain ?? '—'}</td>
                  <td style={tdStyle}>
                    {r.schedule?.frequency ? (
                      <span style={{ padding: '3px 8px', borderRadius: 4, background: 'rgba(200,64,10,0.1)', color: 'var(--purple, #C8400A)', fontSize: 11, fontWeight: 700 }}>
                        {r.schedule.frequency}
                      </span>
                    ) : <span style={{ color: 'var(--text-muted)' }}>—</span>}
                  </td>
                  <td style={{ ...tdStyle, color: 'var(--text-secondary)', fontSize: 12 }}>
                    {r.recipients?.join(', ') || '—'}
                  </td>
                  <td style={{ ...tdStyle, color: 'var(--text-muted)', fontSize: 12 }}>
                    {r.last_run_at ? new Date(r.last_run_at).toLocaleDateString('en-IN') : 'Never'}
                  </td>
                  <td style={tdStyle}>
                    <span style={{
                      padding: '3px 8px', borderRadius: 4, fontSize: 11, fontWeight: 700,
                      background: r.is_active !== false ? 'rgba(22,163,74,0.1)' : 'rgba(0,0,0,0.06)',
                      color: r.is_active !== false ? '#16a34a' : 'var(--text-muted)',
                    }}>{r.is_active !== false ? 'Active' : 'Paused'}</span>
                  </td>
                  <td style={tdStyle}>
                    <button onClick={() => setScheduling(r)} style={{
                      padding: '4px 10px', borderRadius: 5, border: '1px solid var(--border)',
                      background: 'var(--bg)', fontSize: 11, fontWeight: 600, cursor: 'pointer',
                    }}>Edit</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Completed report runs with Download buttons */}
      <div>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 10 }}>Recent Report Runs</div>
        <div style={{ background: 'var(--card-bg, #fff)', border: '1px solid var(--border)', borderRadius: 'var(--radius, 12px)', overflow: 'hidden' }}>
          {runsLoading ? (
            <div style={{ padding: 32, textAlign: 'center' }}><Loader2 size={18} className="spin" /></div>
          ) : runs.length === 0 ? (
            <div style={{ padding: '32px 24px', textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
              No report runs yet
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'rgba(0,0,0,0.02)', borderBottom: '1px solid rgba(0,0,0,0.06)' }}>
                  {['Run ID', 'Report', 'Status', 'Completed', ''].map(h => (
                    <th key={h} style={thStyle}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {runs.map(run => {
                  const isCompleted = run.status === 'COMPLETED' || run.status === 'SUCCESS';
                  const isDownloading = downloading === run.id;
                  return (
                    <tr key={run.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                      <td style={{ ...tdStyle, fontFamily: 'var(--font)', fontSize: 11, color: 'var(--text-muted)' }}>
                        {run.id.slice(0, 8)}…
                      </td>
                      <td style={{ ...tdStyle, fontWeight: 500 }}>
                        {run.template_name ?? run.template ?? '—'}
                      </td>
                      <td style={tdStyle}>
                        <span style={{
                          padding: '3px 8px', borderRadius: 4, fontSize: 11, fontWeight: 700,
                          background: isCompleted ? 'rgba(22,163,74,0.1)' : 'rgba(0,0,0,0.06)',
                          color: isCompleted ? '#16a34a' : 'var(--text-muted)',
                          display: 'inline-flex', alignItems: 'center', gap: 4,
                        }}>
                          {isCompleted && <CheckCircle size={10} />}
                          {run.status}
                        </span>
                      </td>
                      <td style={{ ...tdStyle, color: 'var(--text-muted)', fontSize: 12 }}>
                        {run.completed_at ? new Date(run.completed_at).toLocaleString('en-IN') : '—'}
                      </td>
                      <td style={tdStyle}>
                        {isCompleted && (
                          <button
                            onClick={() => handleDownload(run.id)}
                            disabled={isDownloading}
                            style={{
                              display: 'inline-flex', alignItems: 'center', gap: 5,
                              padding: '5px 12px', borderRadius: 6,
                              background: 'var(--grad-sun-veggie, linear-gradient(135deg,#f59e0b,#16a34a))',
                              border: 'none', color: '#fff', fontSize: 11, fontWeight: 700,
                              cursor: isDownloading ? 'not-allowed' : 'pointer',
                              opacity: isDownloading ? 0.7 : 1,
                            }}
                          >
                            {isDownloading
                              ? <><Loader2 size={11} className="spin" /> Downloading…</>
                              : <><Download size={11} /> Download</>
                            }
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {scheduling && (
        <ReportScheduleModal
          report={scheduling as any}
          onClose={() => setScheduling(null)}
          onSaved={() => { setScheduling(null); success('Schedule saved'); load(); }}
        />
      )}
    </div>
  );
}

// ─── Spinner ──────────────────────────────────────────────────────────────────

function Spinner() {
  return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}>
      <Loader2 size={24} style={{ color: 'var(--purple, #C8400A)', animation: 'spin 1s linear infinite' }} />
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

const TABS: { id: Tab; label: string; Icon: React.FC<{ size: number }> }[] = [
  { id: 'sales', label: 'Sales', Icon: TrendingUp },
  { id: 'inventory', label: 'Inventory', Icon: Package },
  { id: 'operations', label: 'Operations', Icon: Activity },
  { id: 'customers', label: 'Customers', Icon: Users },
  { id: 'scheduled', label: 'Scheduled', Icon: Calendar },
];

export default function Reports() {
  const [activeTab, setActiveTab] = useState<Tab>('sales');
  const [dateRange, setDateRange] = useState<DateRange>(() => makeDateRange('7'));
  const [loaded, setLoaded] = useState<Set<Tab>>(new Set(['sales']));

  const handleTab = (tab: Tab) => {
    setActiveTab(tab);
    setLoaded(prev => new Set([...prev, tab]));
  };

  const handlePresetChange = (preset: DateRangePreset) => {
    setDateRange(makeDateRange(preset));
  };

  return (
    <div className="animate-fade-in" style={{ padding: '24px 28px 40px' }}>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } } .spin { animation: spin 1s linear infinite; }`}</style>

      {/* Header */}
      <div className="nx-page-head" style={{ marginBottom: 20 }}>
        <div>
          <div className="nx-page-title">Reports &amp; Analytics</div>
          <div className="nx-page-sub">Insights across sales, inventory, operations, and customers</div>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <select
            value={dateRange.preset}
            onChange={e => handlePresetChange(e.target.value as DateRangePreset)}
            style={{
              padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border)',
              background: 'var(--card-bg, #fff)', fontSize: 13, fontWeight: 500,
              cursor: 'pointer', outline: 'none', fontFamily: 'var(--font)',
            }}
          >
            <option value="7">Last 7 Days</option>
            <option value="30">Last 30 Days</option>
            <option value="90">Last 90 Days</option>
          </select>
          <button style={{
            display: 'flex', alignItems: 'center', gap: 6,
            padding: '8px 16px', borderRadius: 8, border: '1px solid var(--border)',
            background: 'var(--card-bg, #fff)', fontSize: 13, fontWeight: 600, cursor: 'pointer',
          }}>
            <Download size={14} /> Export
          </button>
        </div>
      </div>

      {/* Tab bar */}
      <div style={{
        display: 'flex', gap: 4, marginBottom: 24,
        background: 'var(--cream2, #f4f4f5)', borderRadius: 10, padding: 4,
        width: 'fit-content',
      }}>
        {TABS.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button key={id} onClick={() => handleTab(id)} style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '8px 18px', borderRadius: 7, border: 'none', cursor: 'pointer',
              background: active
                ? 'var(--grad-sun-veggie, linear-gradient(135deg,#f59e0b 0%,#16a34a 100%))'
                : 'transparent',
              color: active ? '#fff' : 'var(--text-muted)',
              fontSize: 13, fontWeight: active ? 700 : 500,
              boxShadow: active ? '0 1px 4px rgba(0,0,0,0.12)' : 'none',
              transition: 'all 0.15s',
            }}>
              <Icon size={14} /> {label}
            </button>
          );
        })}
      </div>

      {/* Tab content — lazy mount, keep mounted once loaded */}
      <div style={{ display: activeTab === 'sales' ? 'block' : 'none' }}>
        {loaded.has('sales') && <SalesTab dateRange={dateRange} />}
      </div>
      <div style={{ display: activeTab === 'inventory' ? 'block' : 'none' }}>
        {loaded.has('inventory') && <InventoryTab />}
      </div>
      <div style={{ display: activeTab === 'operations' ? 'block' : 'none' }}>
        {loaded.has('operations') && <OperationsTab dateRange={dateRange} />}
      </div>
      <div style={{ display: activeTab === 'customers' ? 'block' : 'none' }}>
        {loaded.has('customers') && <CustomersTab dateRange={dateRange} />}
      </div>
      <div style={{ display: activeTab === 'scheduled' ? 'block' : 'none' }}>
        {loaded.has('scheduled') && <ScheduledTab />}
      </div>
    </div>
  );
}
