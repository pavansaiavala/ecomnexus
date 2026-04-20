import { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import { formatCurrencyCompact } from '../lib/utils';

type DayRange = 'today' | '7d' | '30d' | '90d';

const RANGE_LABELS: Record<DayRange, string> = {
  today: 'Today',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
};

// ─── Types ─────────────────────────────────────────────────────

type MetricResp = { value: number; previous?: number };

interface KPI {
  label: string;
  value: string;
  raw: number | null;
  delta: number | null;
  icon: 'revenue' | 'orders' | 'alert' | 'returns';
  tint: 'teal' | 'blue' | 'pink' | 'green';
  mono?: boolean;
  navigateTo?: string;
}

interface ChannelRow {
  code: string;
  name: string;
  orders: number;
  revenue_paise: number;
  fulfillment_rate: number;
  chipClass: string;
  dotVar: string;
}

interface StatusSlice { label: string; count: number; colorVar: string; }

interface SLARiskItem {
  id: string;
  order_number: string;
  customer: string;
  remaining_pct: number;
  level: 'ok' | 'warn' | 'crit';
  when: string;
}

interface FeedItem {
  id: string;
  title: string;
  meta: string;
  dotVar: string;
}

// ─── Helpers ───────────────────────────────────────────────────

const NUM = (v: any): number => (typeof v === 'number' && !isNaN(v) ? v : 0);

const channelMeta: Record<string, { name: string; chip: string; dot: string }> = {
  amazon:   { name: 'Amazon',   chip: 'channel-amazon',   dot: 'var(--ch-amazon)' },
  shopify:  { name: 'Shopify',  chip: 'channel-shopify',  dot: 'var(--ch-shopify)' },
  website:  { name: 'Website',  chip: 'channel-website',  dot: 'var(--ch-website)' },
  flipkart: { name: 'Flipkart', chip: 'channel-flipkart', dot: 'var(--ch-flipkart)' },
  manual:   { name: 'Manual',   chip: 'channel-manual',   dot: 'var(--ch-manual)' },
  meesho:   { name: 'Meesho',   chip: 'channel-meesho',   dot: 'var(--ch-meesho)' },
  myntra:   { name: 'Myntra',   chip: 'channel-manual',   dot: 'var(--ch-myntra)' },
};

function statusPalette(status: string): string {
  const s = (status || '').toUpperCase();
  if (s.includes('PENDING') || s.includes('NEW') || s.includes('CONFIRM')) return 'var(--purple)';
  if (s.includes('PROCESS') || s.includes('PICK') || s.includes('PACK')) return 'var(--blue)';
  if (s.includes('SHIP') || s.includes('DISPATCH') || s.includes('TRANSIT')) return 'var(--lemon)';
  if (s.includes('DELIVER') || s.includes('COMPLETE')) return 'var(--green)';
  if (s.includes('CANCEL') || s.includes('RETURN') || s.includes('FAIL')) return 'var(--red)';
  return 'var(--text-muted)';
}

function timeAgo(iso?: string): string {
  if (!iso) return '—';
  const then = new Date(iso).getTime();
  const diffSec = Math.max(1, Math.floor((Date.now() - then) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function todayLabel(): string {
  return new Date().toLocaleDateString(undefined, {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  });
}

function deltaPct(cur: number | null, prev: number | null | undefined): number | null {
  if (cur === null || prev == null || prev === 0) return null;
  return ((cur - prev) / prev) * 100;
}

function kpiIcon(kind: KPI['icon']) {
  const props = {
    viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const,
  };
  switch (kind) {
    case 'revenue':
      return (<svg {...props}><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>);
    case 'orders':
      return (<svg {...props}><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/></svg>);
    case 'alert':
      return (<svg {...props}><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>);
    case 'returns':
      return (<svg {...props}><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>);
  }
}

// ─── Component ─────────────────────────────────────────────────

export default function Dashboard() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tenantName, setTenantName] = useState<string>('');
  const [kpis, setKpis] = useState<KPI[]>([]);
  const [channels, setChannels] = useState<ChannelRow[]>([]);
  const [statusSlices, setStatusSlices] = useState<StatusSlice[]>([]);
  const [statusTotal, setStatusTotal] = useState(0);
  const [slaRisks, setSlaRisks] = useState<SLARiskItem[]>([]);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [range, setRange] = useState<DayRange>('today');
  const [syncing, setSyncing] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  const handleSync = useCallback(async () => {
    setSyncing(true);
    try {
      await (api as any).marketplace.syncAll();
    } catch (e) {
      console.warn('sync all failed, falling back to per-channel', e);
    } finally {
      setSyncing(false);
      setReloadTick((t) => t + 1);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const days = range === 'today' ? 1 : range === '7d' ? 7 : range === '30d' ? 30 : 90;
    const dateFrom = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    const rangeParams = { date_from: dateFrom, days };

    const safe = <T,>(p: Promise<T>): Promise<T | null> =>
      p.then((v) => v).catch(() => null);

    Promise.all([
      safe((api as any).metrics?.get?.('revenue_today_paise', rangeParams) as Promise<MetricResp>),
      safe((api as any).metrics?.get?.('orders_today', rangeParams) as Promise<MetricResp>),
      safe((api as any).metrics?.get?.('orders_sla_warning', rangeParams) as Promise<MetricResp>),
      safe(api.returns.list({ page_size: 1, ...rangeParams })),
      safe(api.orders.list({ page_size: 1, ...rangeParams })),
      safe(api.settings.getTenant()),
      safe(api.marketplace.getChannelHealth()),
      safe(api.orders.list({ page_size: 500, ordering: '-created_at', ...rangeParams })),
      safe(api.orders.getSLAAlerts()),
      safe(api.audit.list({ page_size: 8 })),
    ]).then((results) => {
      if (cancelled) return;
      const [
        revResp, ordResp, slaResp, retResp, ordCountResp,
        tenantResp, chanResp, ordersList, slaAlerts, auditResp,
      ] = results as any[];

      // Tenant
      setTenantName(tenantResp?.name || tenantResp?.tenant_name || '');

      // KPIs 1-3 from metrics endpoint
      const revVal = revResp?.value ?? null;
      const revPrev = revResp?.previous ?? null;
      const ordVal = ordResp?.value ?? null;
      const ordPrev = ordResp?.previous ?? null;
      const slaVal = slaResp?.value ?? (Array.isArray(slaAlerts?.results) ? slaAlerts.results.length : slaAlerts?.count ?? null);
      const slaPrev = slaResp?.previous ?? null;

      // KPI 4 — Return rate: returns count / orders count
      const totalReturns = NUM(retResp?.count);
      const totalOrders = NUM(ordCountResp?.count);
      const returnRate = totalOrders > 0 ? (totalReturns / totalOrders) * 100 : 0;

      setKpis([
        {
          label: "Today's revenue",
          value: revVal !== null ? formatCurrencyCompact(revVal) : '—',
          raw: revVal,
          delta: deltaPct(revVal, revPrev),
          icon: 'revenue',
          tint: 'green',
          mono: true,
          navigateTo: 'finance',
        },
        {
          label: 'Orders today',
          value: ordVal !== null ? NUM(ordVal).toLocaleString() : '—',
          raw: ordVal,
          delta: deltaPct(ordVal, ordPrev),
          icon: 'orders',
          tint: 'teal',
          mono: true,
          navigateTo: 'orders',
        },
        {
          label: 'SLA at risk',
          value: slaVal !== null ? NUM(slaVal).toLocaleString() : '—',
          raw: slaVal,
          delta: deltaPct(slaVal, slaPrev),
          icon: 'alert',
          tint: 'pink',
          mono: true,
          navigateTo: 'orders',
        },
        {
          label: 'Return rate',
          value: totalOrders > 0 ? `${returnRate.toFixed(1)}%` : '—',
          raw: returnRate,
          delta: null,
          icon: 'returns',
          tint: 'blue',
          mono: true,
          navigateTo: 'returns',
        },
      ]);

      // Channels
      const chanList: any[] = Array.isArray(chanResp)
        ? chanResp
        : chanResp?.channels || chanResp?.results || [];
      const mapped: ChannelRow[] = chanList.map((c: any) => {
        const code = String(c.channel || c.code || c.name || 'manual').toLowerCase();
        const meta = channelMeta[code] || channelMeta.manual;
        return {
          code,
          name: meta.name,
          orders: NUM(c.orders ?? c.order_count ?? c.total_orders),
          revenue_paise: NUM(c.revenue_paise ?? c.revenue ?? c.total_revenue_paise),
          fulfillment_rate: NUM(c.fulfillment_rate ?? c.fulfilled_pct ?? c.sla_met_rate),
          chipClass: meta.chip,
          dotVar: meta.dot,
        };
      });
      setChannels(mapped);

      // Status donut from orders list
      const ordItems: any[] = ordersList?.results || ordersList?.items || [];
      const counts: Record<string, number> = {};
      ordItems.forEach((o) => {
        const s = String(o.status || o.order_status || 'UNKNOWN').toUpperCase();
        counts[s] = (counts[s] || 0) + 1;
      });
      const slices: StatusSlice[] = Object.entries(counts)
        .map(([label, count]) => ({ label, count, colorVar: statusPalette(label) }))
        .sort((a, b) => b.count - a.count);
      setStatusSlices(slices);
      setStatusTotal(slices.reduce((s, x) => s + x.count, 0));

      // SLA Risk list (top 5)
      const riskItems: any[] = slaAlerts?.results || slaAlerts?.items || (Array.isArray(slaAlerts) ? slaAlerts : []);
      const risks: SLARiskItem[] = riskItems.slice(0, 5).map((o: any) => {
        const pct = typeof o.sla_remaining_pct === 'number'
          ? o.sla_remaining_pct
          : typeof o.remaining_pct === 'number'
            ? o.remaining_pct
            : 50;
        const level: SLARiskItem['level'] = pct < 10 ? 'crit' : pct < 35 ? 'warn' : 'ok';
        return {
          id: String(o.id || o.order_id || o.order_number),
          order_number: String(o.order_number || o.number || o.id || '—'),
          customer: String(o.customer_name || o.customer || o.buyer_name || 'Customer'),
          remaining_pct: pct,
          level,
          when: timeAgo(o.sla_deadline || o.deadline || o.created_at),
        };
      });
      setSlaRisks(risks);

      // Activity feed from audit log
      const auditItems: any[] = auditResp?.results || auditResp?.items || [];
      const feedRows: FeedItem[] = auditItems.slice(0, 6).map((a: any) => {
        const action = String(a.action || a.event || 'event');
        const entity = String(a.entity_type || a.resource_type || a.model || '');
        return {
          id: String(a.id || Math.random()),
          title: a.description || `${action}${entity ? ' · ' + entity : ''}`,
          meta: `${a.actor_name || a.user_email || 'System'} · ${timeAgo(a.created_at || a.timestamp)}`,
          dotVar: statusPalette(action),
        };
      });
      setFeed(feedRows);

      setLoading(false);
    }).catch((err) => {
      if (cancelled) return;
      setError(err?.message || 'Failed to load dashboard');
      setLoading(false);
    });

    return () => { cancelled = true; };
  }, [range, reloadTick]);

  // ─── Render ──────────────────────────────────────────────────

  const openZeron = () => {
    window.dispatchEvent(new CustomEvent('zeron:open', {
      detail: { context: { page: 'dashboard', at_risk: slaRisks.length } },
    }));
  };

  const navigateTo = (path: string) => {
    window.dispatchEvent(new CustomEvent('navigate', { detail: { path } }));
  };

  if (error) {
    return (
      <div className="nx-dashboard animate-in">
        <PageHead tenantName={tenantName} range={range} onRangeChange={setRange} syncing={syncing} onSync={handleSync} />
        <div className="nx-card" style={{ padding: 24 }}>
          <div className="nx-card-title" style={{ color: 'var(--red-dark)' }}>
            Couldn't load dashboard
          </div>
          <div className="nx-card-sub">{error}</div>
          <button
            className="nx-btn nx-btn-primary"
            style={{ marginTop: 12 }}
            onClick={() => window.location.reload()}
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="nx-dashboard animate-in">
      <PageHead tenantName={tenantName} range={range} onRangeChange={setRange} syncing={syncing} onSync={handleSync} />

      {/* KPI Grid */}
      <div className="nx-kpi-grid">
        {loading
          ? Array.from({ length: 4 }).map((_, i) => <KPICardSkeleton key={i} />)
          : kpis.map((k) => (
              <KPICard key={k.label} kpi={k} onNavigate={navigateTo} />
            ))}
      </div>

      {/* Main 2-column: Channels + Zeron/Gauge */}
      <div className="nx-grid-2">
        {/* Channel Performance */}
        <div className="nx-card accent-teal clickable" onClick={() => navigateTo('marketplace')}>
          <div className="nx-card-head">
            <div>
              <div className="nx-card-title">Channel performance</div>
              <div className="nx-card-sub">Orders, revenue and fulfillment across marketplaces</div>
            </div>
            <span className="nx-card-cta">View all <ArrowIcon /></span>
          </div>
          <div className="nx-card-body p0">
            {loading ? (
              <div style={{ padding: 18 }}>
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="nx-skeleton" style={{ height: 34, marginBottom: 8 }} />
                ))}
              </div>
            ) : channels.length === 0 ? (
              <EmptyState message="No channel data available yet" />
            ) : (
              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Channel</th>
                      <th style={{ textAlign: 'right' }}>Orders</th>
                      <th style={{ textAlign: 'right' }}>Revenue</th>
                      <th style={{ textAlign: 'right' }}>Fulfillment</th>
                    </tr>
                  </thead>
                  <tbody>
                    {channels.map((c) => (
                      <tr
                        key={c.code}
                        onClick={(e) => { e.stopPropagation(); navigateTo('marketplace'); }}
                        style={{ cursor: 'pointer' }}
                      >
                        <td>
                          <span className={`channel-chip ${c.chipClass}`}>
                            <span className="channel-dot" style={{ background: c.dotVar }} />
                            {c.name}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', fontFamily: 'var(--mono)', fontWeight: 600 }}>
                          {c.orders.toLocaleString()}
                        </td>
                        <td style={{ textAlign: 'right', fontFamily: 'var(--mono)', fontWeight: 700 }}>
                          {formatCurrencyCompact(c.revenue_paise)}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <FulfillBar pct={c.fulfillment_rate} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Right column: Order status donut + Zeron */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="nx-card accent-blue clickable" onClick={() => navigateTo('orders')}>
            <div className="nx-card-head">
              <div className="nx-card-title">Order status</div>
              <span className="nx-card-cta">Open orders <ArrowIcon /></span>
            </div>
            <div className="nx-card-body">
              {loading ? (
                <div className="nx-skeleton" style={{ height: 160 }} />
              ) : statusTotal === 0 ? (
                <EmptyState message="No orders yet" />
              ) : (
                <StatusDonut slices={statusSlices} total={statusTotal} />
              )}
            </div>
          </div>

          <div className="nx-zeron">
            <div className="nx-zeron-label">Zeron · AI assistant</div>
            <div className="nx-zeron-title">
              {slaRisks.length > 0
                ? `${slaRisks.length} order${slaRisks.length === 1 ? '' : 's'} need your attention`
                : 'Your fulfillment pipeline is healthy'}
            </div>
            <div className="nx-zeron-msg">
              Ask Zeron to triage at-risk orders, draft a customer update, or forecast tomorrow's inbound.
            </div>
            <button className="nx-zeron-btn" onClick={openZeron}>
              Open Zeron
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="12" height="12">
                <line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom 2-column: SLA risk + Activity feed */}
      <div className="nx-grid-2">
        <div className="nx-card accent-pink">
          <div className="nx-card-head">
            <div>
              <div className="nx-card-title">SLA at risk</div>
              <div className="nx-card-sub">Top 5 orders approaching their deadline</div>
            </div>
            <button
              className="nx-card-cta"
              onClick={(e) => { e.stopPropagation(); navigateTo('orders'); }}
              style={{ background: 'transparent', border: 'none', cursor: 'pointer' }}
            >
              View all orders <ArrowIcon />
            </button>
          </div>
          <div className="nx-card-body p0">
            {loading ? (
              <div style={{ padding: 18 }}>
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="nx-skeleton" style={{ height: 42, marginBottom: 8 }} />
                ))}
              </div>
            ) : slaRisks.length === 0 ? (
              <EmptyState message="No orders at SLA risk. Nice work." />
            ) : (
              <div className="nx-feed">
                {slaRisks.map((r) => (
                  <button
                    key={r.id}
                    className="nx-feed-item"
                    onClick={() => navigateTo(`/orders/${r.id}`)}
                    style={{ border: 'none', background: 'transparent', textAlign: 'left', cursor: 'pointer', width: '100%' }}
                  >
                    <div
                      className="nx-feed-dot"
                      style={{ background: r.level === 'crit' ? 'var(--red)' : r.level === 'warn' ? 'var(--lemon)' : 'var(--green)' }}
                    />
                    <div className="nx-feed-body">
                      <div className="nx-feed-title">
                        {r.order_number} · {r.customer}
                      </div>
                      <div className="nx-feed-meta">Deadline {r.when}</div>
                    </div>
                    <div className="sla-bar" style={{ alignSelf: 'center' }}>
                      <div
                        className={`sla-fill ${r.level === 'crit' ? 'sla-crit' : r.level === 'warn' ? 'sla-warn' : 'sla-ok'}`}
                        style={{ width: `${Math.max(4, Math.min(100, r.remaining_pct))}%` }}
                      />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="nx-card accent-green clickable" onClick={() => navigateTo('settings')}>
          <div className="nx-card-head">
            <div>
              <div className="nx-card-title">Activity</div>
              <div className="nx-card-sub">Latest events across your workspace</div>
            </div>
            <span className="nx-card-cta">Audit log <ArrowIcon /></span>
          </div>
          <div className="nx-card-body p0">
            {loading ? (
              <div style={{ padding: 18 }}>
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="nx-skeleton" style={{ height: 36, marginBottom: 8 }} />
                ))}
              </div>
            ) : feed.length === 0 ? (
              <EmptyState message="No recent activity" />
            ) : (
              <div className="nx-feed">
                {feed.map((f) => (
                  <button
                    key={f.id}
                    className="nx-feed-item"
                    onClick={(e) => { e.stopPropagation(); navigateTo('settings'); }}
                    style={{ border: 'none', background: 'transparent', textAlign: 'left', cursor: 'pointer', width: '100%' }}
                  >
                    <div className="nx-feed-dot" style={{ background: f.dotVar }} />
                    <div className="nx-feed-body">
                      <div className="nx-feed-title">{f.title}</div>
                      <div className="nx-feed-meta">{f.meta}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Subcomponents ─────────────────────────────────────────────

function PageHead({
  tenantName, range, onRangeChange, syncing, onSync,
}: {
  tenantName: string;
  range: DayRange;
  onRangeChange: (r: DayRange) => void;
  syncing: boolean;
  onSync: () => void;
}) {
  const ranges: DayRange[] = ['today', '7d', '30d', '90d'];
  return (
    <div className="nx-page-head">
      <div>
        <div className="nx-page-title">Operations overview</div>
        <div className="nx-page-sub">
          {todayLabel()}{tenantName ? ` · ${tenantName}` : ''}
        </div>
      </div>
      <div className="nx-page-actions">
        {/* Days filter */}
        <div style={{ display: 'inline-flex', gap: 4, padding: 3, background: 'var(--bg-secondary)', borderRadius: 24 }}>
          {ranges.map((r) => (
            <button
              key={r}
              onClick={() => onRangeChange(r)}
              className="nx-btn"
              style={{
                padding: '6px 14px',
                borderRadius: 20,
                border: 'none',
                background: r === range ? 'var(--bg)' : 'transparent',
                boxShadow: r === range ? 'var(--shadow-sm)' : 'none',
                color: r === range ? 'var(--text-primary)' : 'var(--text-muted)',
                fontWeight: r === range ? 600 : 500,
              }}
            >
              {RANGE_LABELS[r]}
            </button>
          ))}
        </div>
        {/* Sync all channels */}
        <button
          className="nx-btn"
          onClick={onSync}
          disabled={syncing}
          title="Pull recent transactions from all connected channels"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="14" height="14"
               style={syncing ? { animation: 'spin 0.8s linear infinite' } : undefined}>
            <path d="M23 4v6h-6M1 20v-6h6"/>
            <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
          </svg>
          {syncing ? 'Syncing…' : 'Sync channels'}
        </button>
        <button className="nx-btn" onClick={() => window.dispatchEvent(new CustomEvent('navigate', { detail: { view: 'reports' } }))}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="14" height="14">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="7 10 12 15 17 10"/>
            <line x1="12" y1="15" x2="12" y2="3"/>
          </svg>
          Export
        </button>
      </div>
    </div>
  );
}

function KPICard({ kpi, onNavigate }: { kpi: KPI; onNavigate: (v: string) => void }) {
  const clickable = !!kpi.navigateTo;
  const handleClick = () => {
    if (kpi.navigateTo) onNavigate(kpi.navigateTo);
  };
  return (
    <div
      className={`nx-kpi-card tint-${kpi.tint}${clickable ? ' clickable' : ''}`}
      onClick={clickable ? handleClick : undefined}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onKeyDown={clickable ? (e) => { if (e.key === 'Enter' || e.key === ' ') handleClick(); } : undefined}
    >
      <div className="nx-kpi-head">
        <span className="nx-kpi-label">{kpi.label}</span>
        <span className={`nx-kpi-icon ${kpi.tint}`}>{kpiIcon(kpi.icon)}</span>
      </div>
      <div
        className="nx-kpi-value"
        style={kpi.mono ? { fontFamily: 'var(--mono)' } : undefined}
      >
        {kpi.value}
      </div>
      <div className="nx-kpi-foot" style={{ justifyContent: 'space-between' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          {kpi.delta !== null ? (
            <span className={`stat-change ${kpi.delta >= 0 ? 'up' : 'down'}`}>
              {kpi.delta >= 0 ? '+' : ''}{kpi.delta.toFixed(1)}%
            </span>
          ) : (
            <span style={{ color: 'var(--text-muted)' }}>No comparison</span>
          )}
          <span>vs yesterday</span>
        </span>
        {clickable && <ArrowIcon />}
      </div>
    </div>
  );
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="11" height="11">
      <line x1="5" y1="12" x2="19" y2="12"/>
      <polyline points="12 5 19 12 12 19"/>
    </svg>
  );
}

function KPICardSkeleton() {
  return (
    <div className="nx-kpi-card">
      <div className="nx-kpi-head">
        <div className="nx-skeleton" style={{ width: 90, height: 12 }} />
        <div className="nx-skeleton" style={{ width: 30, height: 30, borderRadius: 9 }} />
      </div>
      <div className="nx-skeleton" style={{ width: '60%', height: 28, margin: '4px 0 8px' }} />
      <div className="nx-skeleton" style={{ width: '40%', height: 12 }} />
    </div>
  );
}

function FulfillBar({ pct }: { pct: number }) {
  // API may return 0-1 or 0-100
  const norm = pct > 1.5 ? pct : pct * 100;
  const clamped = Math.max(0, Math.min(100, norm));
  const color = clamped >= 95 ? 'var(--green)' : clamped >= 80 ? 'var(--lemon)' : 'var(--red)';
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 110, justifyContent: 'flex-end' }}>
      <div style={{ width: 70, height: 5, background: 'var(--bg-tertiary)', borderRadius: 3, overflow: 'hidden' }}>
        <div style={{ width: `${clamped}%`, height: '100%', background: color, borderRadius: 3 }} />
      </div>
      <span style={{ fontFamily: 'var(--mono)', fontWeight: 600, fontSize: 12, width: 44, textAlign: 'right' }}>
        {clamped.toFixed(0)}%
      </span>
    </div>
  );
}

function StatusDonut({ slices, total }: { slices: StatusSlice[]; total: number }) {
  const size = 140;
  const stroke = 18;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;

  let acc = 0;
  const segments = slices.map((s) => {
    const frac = s.count / total;
    const dash = frac * circ;
    const gap = circ - dash;
    const offset = -acc;
    acc += dash;
    return { ...s, dash, gap, offset };
  });

  return (
    <div style={{ display: 'flex', gap: 18, alignItems: 'center' }}>
      <div className="nx-gauge" style={{ width: size, height: size, flexShrink: 0 }}>
        <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
          <circle cx={size / 2} cy={size / 2} r={r}
            fill="none" stroke="var(--bg-tertiary)" strokeWidth={stroke} />
          {segments.map((seg, i) => (
            <circle
              key={i}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={seg.colorVar}
              strokeWidth={stroke}
              strokeDasharray={`${seg.dash} ${seg.gap}`}
              strokeDashoffset={seg.offset}
              strokeLinecap="butt"
            />
          ))}
        </svg>
        <div className="nx-gauge-value">
          <div className="nx-gauge-num" style={{ fontFamily: 'var(--mono)' }}>{total}</div>
          <div className="nx-gauge-label">orders</div>
        </div>
      </div>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
        {slices.slice(0, 5).map((s) => (
          <div key={s.label} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, background: s.colorVar, flexShrink: 0 }} />
            <span style={{ color: 'var(--text-secondary)', fontWeight: 500, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {s.label.replace(/_/g, ' ').toLowerCase()}
            </span>
            <span style={{ fontFamily: 'var(--mono)', fontWeight: 700 }}>{s.count}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div style={{
      padding: '28px 18px',
      textAlign: 'center',
      color: 'var(--text-muted)',
      fontSize: 13,
    }}>
      {message}
    </div>
  );
}
