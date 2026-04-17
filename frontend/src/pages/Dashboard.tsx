import { useState, useEffect, useCallback, useMemo } from 'react';

import api from '../services/api';
import { useToast } from '../contexts/ToastContext';
import type { Order, DashboardStats, SLAAlert, AuditLog } from '../types';

// ============================================================================
// Utility Functions
// ============================================================================
const formatCurrency = (value: number) => {
  if (value >= 100000) {
    return `₹${(value / 100000).toFixed(1)}L`;
  }
  if (value >= 1000) {
    return `₹${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}k`;
  }
  return `₹${value.toFixed(0)}`;
};

const formatDate = (dateStr: string) => {
  if (!dateStr) return '—';
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

const formatTimeRemaining = (minutes: number) => {
  if (minutes < 0) return 'Breached';
  if (minutes < 60) return `${minutes}m left`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};

// ============================================================================
// Empty State Component
// ============================================================================
const EmptyState = ({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) => (
  <div style={{ textAlign: 'center', padding: '48px 24px', color: 'var(--text-muted)' }}>
    <div style={{ marginBottom: '16px', opacity: 0.5 }}>{icon}</div>
    <p style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>{title}</p>
    <p style={{ fontSize: '12px' }}>{description}</p>
  </div>
);

// ============================================================================
// Loading Skeleton
// ============================================================================
const SkeletonCard = () => (
  <div style={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', padding: '20px' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '14px' }}>
      <div style={{ width: '80px', height: '12px', background: 'var(--cream-2)', borderRadius: '4px', animation: 'pulse 1.5s infinite' }} />
      <div style={{ width: '40px', height: '40px', background: 'var(--cream-2)', borderRadius: '12px', animation: 'pulse 1.5s infinite' }} />
    </div>
    <div style={{ width: '120px', height: '26px', background: 'var(--cream-2)', borderRadius: '4px', marginBottom: '6px', animation: 'pulse 1.5s infinite' }} />
    <div style={{ width: '100px', height: '20px', background: 'var(--cream-2)', borderRadius: '10px', animation: 'pulse 1.5s infinite' }} />
  </div>
);

// ============================================================================
// KPI Card Component
// ============================================================================
interface KPICardProps {
  label: string;
  value: string;
  denom?: string;
  change: number;
  changeLabel: string;
  icon: React.ReactNode;
  iconColor: 'purple' | 'orange' | 'blue' | 'amber' | 'red' | 'green';
  loading?: boolean;
}

const iconColorStyles = {
  purple: { bg: 'rgba(139,92,246,0.1)', color: '#8b5cf6' },
  orange: { bg: 'rgba(255,107,53,0.1)', color: '#ff6b35' },
  blue: { bg: 'rgba(59,130,246,0.1)', color: '#3b82f6' },
  amber: { bg: 'rgba(245,158,11,0.1)', color: '#f59e0b' },
  red: { bg: 'rgba(239,68,68,0.1)', color: '#ef4444' },
  green: { bg: 'rgba(34,197,94,0.1)', color: '#22c55e' },
};

function KPICard({ label, value, denom, change, changeLabel, icon, iconColor, loading }: KPICardProps) {
  if (loading) return <SkeletonCard />;
  
  const isPositive = change >= 0;
  const colors = iconColorStyles[iconColor];
  
  return (
    <div 
      className="cursor-default transition-shadow"
      style={{
        background: 'var(--card-bg)',
        border: '1px solid var(--card-border)',
        borderRadius: 'var(--radius)',
        padding: '20px',
        boxShadow: 'var(--shadow)'
      }}
      onMouseEnter={(e) => { e.currentTarget.style.boxShadow = 'var(--shadow-md)'; }}
      onMouseLeave={(e) => { e.currentTarget.style.boxShadow = 'var(--shadow)'; }}
    >
      <div className="flex items-start justify-between" style={{ marginBottom: '14px' }}>
        <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 500, letterSpacing: '0.01em' }}>
          {label}
        </span>
        <div 
          className="flex items-center justify-center flex-shrink-0"
          style={{ width: '40px', height: '40px', borderRadius: '12px', background: colors.bg, color: colors.color }}
        >
          {icon}
        </div>
      </div>
      <div style={{ fontSize: '26px', fontWeight: 800, letterSpacing: '-0.8px', lineHeight: 1, marginBottom: '6px' }}>
        {value}
        {denom && <span style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-muted)', marginLeft: '4px' }}>{denom}</span>}
      </div>
      <div className="flex items-center gap-1">
        <span 
          className="inline-flex items-center gap-1 font-semibold"
          style={{
            fontSize: '11.5px',
            padding: '3px 8px',
            borderRadius: '20px',
            background: isPositive ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)',
            color: isPositive ? '#16a34a' : '#dc2626'
          }}
        >
          <svg viewBox="0 0 20 20" fill="currentColor" style={{ width: '11px', height: '11px' }}>
            {isPositive ? <path d="M10 4l7 7H3l7-7z"/> : <path d="M10 16L3 9h14l-7 7z"/>}
          </svg>
          {isPositive ? '+' : ''}{change}%
        </span>
        <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginLeft: '4px' }}>{changeLabel}</span>
      </div>
    </div>
  );
}

// ============================================================================
// Status Badge Component
// ============================================================================
function StatusBadge({ status }: { status: string }) {
  const normalizedStatus = status?.toLowerCase() || 'pending';
  
  const statusStyles: Record<string, { bg: string; color: string; dot: string }> = {
    confirmed: { bg: 'rgba(59,130,246,0.1)', color: '#1d4ed8', dot: '#3b82f6' },
    processing: { bg: 'rgba(245,158,11,0.1)', color: '#b45309', dot: '#f59e0b' },
    packed: { bg: 'rgba(245,158,11,0.1)', color: '#b45309', dot: '#f59e0b' },
    shipped: { bg: 'rgba(20,184,166,0.1)', color: '#0f766e', dot: '#14b8a6' },
    in_logistics: { bg: 'rgba(20,184,166,0.1)', color: '#0f766e', dot: '#14b8a6' },
    out_for_delivery: { bg: 'rgba(20,184,166,0.1)', color: '#0f766e', dot: '#14b8a6' },
    delivered: { bg: 'rgba(34,197,94,0.1)', color: '#15803d', dot: '#22c55e' },
    cancelled: { bg: 'rgba(239,68,68,0.1)', color: '#b91c1c', dot: '#ef4444' },
    rto_initiated: { bg: 'rgba(239,68,68,0.1)', color: '#b91c1c', dot: '#ef4444' },
    pending_payment: { bg: 'rgba(139,92,246,0.1)', color: '#6d28d9', dot: '#8b5cf6' },
    pending: { bg: 'rgba(139,92,246,0.1)', color: '#6d28d9', dot: '#8b5cf6' },
  };
  
  const style = statusStyles[normalizedStatus] || statusStyles.pending;
  const displayStatus = status?.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()) || 'Pending';
  
  return (
    <span 
      className="inline-flex items-center gap-1 font-semibold"
      style={{ padding: '4px 9px', borderRadius: '6px', fontSize: '11px', letterSpacing: '0.01em', background: style.bg, color: style.color }}
    >
      <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: style.dot }} />
      {displayStatus}
    </span>
  );
}

// ============================================================================
// Severity Badge
// ============================================================================
function SeverityBadge({ severity }: { severity: string }) {
  const styles: Record<string, { bg: string; color: string }> = {
    CRITICAL: { bg: 'rgba(239,68,68,0.1)', color: '#dc2626' },
    HIGH: { bg: 'rgba(245,158,11,0.1)', color: '#d97706' },
    MEDIUM: { bg: 'rgba(59,130,246,0.1)', color: '#2563eb' },
  };
  const style = styles[severity] || styles.MEDIUM;
  return (
    <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 8px', borderRadius: '10px', background: style.bg, color: style.color }}>
      {severity}
    </span>
  );
}

// ============================================================================
// Main Dashboard Component
// ============================================================================
export default function Dashboard() {
  const handleOrderClick = (orderId: string) => {
    // Emit custom event for navigation
    window.dispatchEvent(new CustomEvent('navigate', { detail: { view: 'orders', search: orderId } }));
  };
  const { success, error: toastError } = useToast();
  
  // Data states
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [slaAlerts, setSlaAlerts] = useState<SLAAlert[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());
  
  // Filter states
  const [orderFilter, setOrderFilter] = useState<'all' | 'pending' | 'processing' | 'shipped' | 'delivered'>('all');
  const [orderSort, setOrderSort] = useState<'newest' | 'oldest' | 'amount'>('newest');
  const [channelFilter, setChannelFilter] = useState<string>('all');
  
  // Fetch all dashboard data
  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [statsData, ordersData, alertsData, logsData] = await Promise.all([
        api.orders.getOrderStats().catch(() => null),
        api.orders.getOrders({ page_size: 50, ordering: '-created_at' }).catch(() => ({ results: [] })),
        api.orders.getSLAAlerts().catch(() => ({ alerts: [] })),
        api.audit.getLogs({ page_size: 10, ordering: '-timestamp' }).catch(() => ({ results: [] })),
      ]);
      
      if (statsData) setStats(statsData);
      setOrders(ordersData.results || []);
      setSlaAlerts(alertsData.alerts || []);
      setAuditLogs(logsData.results || []);
      setLastUpdated(new Date());
    } catch (error) {
      console.error('Failed to fetch dashboard data:', error);
      toastError('Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  }, [toastError]);
  
  useEffect(() => {
    fetchData();
    // Auto-refresh every 60 seconds
    const interval = setInterval(fetchData, 60000);
    return () => clearInterval(interval);
  }, [fetchData]);
  
  // Get unique channels from orders
  const channels = useMemo(() => {
    const uniqueChannels = [...new Set(orders.map(o => o.channel).filter(Boolean))];
    return uniqueChannels;
  }, [orders]);
  
  // Filter and sort orders
  const filteredOrders = useMemo(() => {
    let result = [...orders];
    
    // Apply status filter
    if (orderFilter !== 'all') {
      result = result.filter(o => o.status?.toLowerCase() === orderFilter);
    }
    
    // Apply channel filter
    if (channelFilter !== 'all') {
      result = result.filter(o => o.channel === channelFilter);
    }
    
    // Apply sorting
    result.sort((a, b) => {
      if (orderSort === 'newest') {
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      }
      if (orderSort === 'oldest') {
        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      }
      if (orderSort === 'amount') {
        return (b.grand_total || 0) - (a.grand_total || 0);
      }
      return 0;
    });
    
    return result.slice(0, 10);
  }, [orders, orderFilter, orderSort, channelFilter]);
  
  // Calculate KPI values
  const kpiData = useMemo(() => {
    if (!stats) return null;
    
    // Calculate change percentages (mock for demo - in production compare with previous period)
    const todayRevenue = stats.today_revenue_rupees || 0;
    const todayOrders = stats.today_order_count || 0;
    const unshipped = stats.pending_dispatch_count || 0;
    
    return {
      revenue: { value: formatCurrency(todayRevenue), change: 12 },
      orders: { value: todayOrders.toString(), change: -5 },
      unshipped: { value: unshipped.toString(), change: 8 },
      channels: { value: channels.length.toString(), change: 2 },
    };
  }, [stats, channels]);
  
  // Convert orders to display format
  const displayOrders = useMemo(() => {
    return filteredOrders.map(order => {
      const customerName = order.customer 
        ? `${order.customer.first_name || ''} ${order.customer.last_name || ''}`.trim() || 'Unknown'
        : 'Unknown';
      const location = order.shipping_address?.city || 'Unknown';
      const phone = order.customer?.phone ? order.customer.phone.slice(0, 6) + 'XXXXXX' : 'Unknown';
      
      // Calculate SLA percentage
      let slaPercent = 100;
      let slaText = 'On track';
      if (order.sla_ship_deadline) {
        const deadline = new Date(order.sla_ship_deadline);
        const now = new Date();
        const totalTime = 24 * 60 * 60 * 1000; // 24 hours in ms
        const remaining = deadline.getTime() - now.getTime();
        slaPercent = Math.max(0, Math.min(100, (remaining / totalTime) * 100));
        if (remaining < 0) {
          slaText = 'Breached';
          slaPercent = 0;
        } else if (remaining < 3600000) {
          slaText = `${Math.floor(remaining / 60000)}m left`;
        } else {
          slaText = `${Math.floor(remaining / 3600000)}h left`;
        }
      }
      
      return {
        id: order.order_number || `ORD-${order.id}`,
        customer: customerName,
        location,
        phone,
        channel: order.channel?.toLowerCase() || 'manual',
        status: order.status?.toLowerCase() || 'pending',
        payment: order.is_cod ? 'COD' : 'PREPAID',
        amount: order.grand_total || 0,
        sla: slaPercent,
        slaText,
        time: formatDate(order.created_at),
      };
    });
  }, [filteredOrders]);
  
  // Convert audit logs to activity feed
  const activityFeed = useMemo(() => {
    if (auditLogs.length === 0) {
      return [];
    }
    
    return auditLogs.slice(0, 6).map(log => {
      const colors = ['#22c55e', '#8b5cf6', '#ff6b35', '#3b82f6', '#f59e0b', '#ef4444'];
      const color = colors[log.id % colors.length];
      
      let text = `${log.action} ${log.resource_type}`;
      let highlight = log.resource_type;
      
      if (log.action.includes('ORDER')) {
        text = `Order ${log.action.toLowerCase().replace('_', ' ')}`;
        highlight = `#${log.resource_id}`;
      } else if (log.action.includes('USER')) {
        text = `User ${log.action.toLowerCase().replace('_', ' ')}`;
        highlight = log.user_email || 'User';
      } else if (log.action.includes('CREATE')) {
        text = `Created new ${log.resource_type.toLowerCase()}`;
        highlight = `#${log.resource_id}`;
      }
      
      return {
        id: String(log.id),
        text,
        highlight,
        time: formatDate(log.timestamp),
        color,
      };
    });
  }, [auditLogs]);
  
  // Calculate channel breakdown
  const channelBreakdown = useMemo(() => {
    const breakdown: Record<string, { orders: number; revenue: number }> = {};
    orders.forEach(order => {
      const channel = order.channel || 'manual';
      if (!breakdown[channel]) {
        breakdown[channel] = { orders: 0, revenue: 0 };
      }
      breakdown[channel].orders++;
      breakdown[channel].revenue += (order.grand_total || 0) / 100;
    });
    
    const colors = ['#8b5cf6', '#ff6b35', '#3b82f6', '#22c55e', '#f59e0b', '#ef4444'];
    const totalRevenue = Object.values(breakdown).reduce((sum, ch) => sum + ch.revenue, 0);
    
    return Object.entries(breakdown)
      .map(([channel, data], index) => ({
        channel: channel.charAt(0).toUpperCase() + channel.slice(1),
        orders: data.orders,
        revenue: data.revenue,
        percentage: totalRevenue > 0 ? (data.revenue / totalRevenue) * 100 : 0,
        color: colors[index % colors.length],
      }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 4);
  }, [orders]);
  
  if (loading && !stats) {
    return (
      <div className="animate-fade-in" style={{ padding: '24px 28px 40px' }}>
        <div className="grid grid-cols-4 gap-3.5" style={{ marginBottom: '20px' }}>
          {[1, 2, 3, 4].map(i => <SkeletonCard key={i} />)}
        </div>
        <div style={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', padding: '40px', textAlign: 'center' }}>
          <div className="w-8 h-8 border-2 border-[var(--orange)] border-t-transparent rounded-full animate-spin mx-auto" />
          <p style={{ marginTop: '16px', fontSize: '14px', color: 'var(--text-muted)' }}>Loading dashboard...</p>
        </div>
      </div>
    );
  }
  
  return (
    <div className="animate-fade-in" style={{ padding: '24px 28px 40px' }}>
      {/* Section Header */}
      <div className="flex items-center justify-between" style={{ marginBottom: '18px' }}>
        <div>
          <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)' }}>Overview</div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
            Real-time operations · Last updated {formatDate(lastUpdated.toISOString())}
          </div>
        </div>
        <button 
          className="flex items-center gap-1.5 cursor-pointer transition-all"
          style={{ background: '#fff', border: '1px solid var(--cream3)', borderRadius: '20px', padding: '7px 14px', fontSize: '12.5px', fontWeight: 600, color: 'var(--text-secondary)' }}
          onClick={fetchData}
          onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'rgba(0,0,0,0.15)'; }}
          onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'var(--cream3)'; }}
        >
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '14px', height: '14px' }}>
            <path d="M4 4v6h6M16 16v-6h-6M4 10a8 8 0 0114.24-4.76M16 10a8 8 0 01-14.24 4.76"/>
          </svg>
          Refresh
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-4 gap-3.5" style={{ marginBottom: '20px' }}>
        <KPICard 
          label="Today's Revenue" 
          value={kpiData?.revenue.value || '₹0'} 
          change={kpiData?.revenue.change || 0}
          changeLabel="vs yesterday"
          icon={<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '18px', height: '18px' }}><path d="M10 2v2M10 16v2M4.22 4.22l1.42 1.42M14.36 14.36l1.42 1.42M2 10h2M16 10h2"/><circle cx="10" cy="10" r="4"/></svg>}
          iconColor="purple"
          loading={loading}
        />
        <KPICard 
          label="Today's Orders" 
          value={kpiData?.orders.value || '0'} 
          change={kpiData?.orders.change || 0}
          changeLabel="vs yesterday"
          icon={<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '18px', height: '18px' }}><rect x="3" y="5" width="14" height="12" rx="2"/><path d="M7 5V4a3 3 0 016 0v1"/></svg>}
          iconColor="orange"
          loading={loading}
        />
        <KPICard 
          label="Pending Dispatch" 
          value={kpiData?.unshipped.value || '0'} 
          change={kpiData?.unshipped.change || 0}
          changeLabel="vs yesterday"
          icon={<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '18px', height: '18px' }}><path d="M3 10h14M13 6l4 4-4 4"/></svg>}
          iconColor="blue"
          loading={loading}
        />
        <KPICard 
          label="Active Channels" 
          value={kpiData?.channels.value || '0'} 
          change={kpiData?.channels.change || 0}
          changeLabel="vs last week"
          icon={<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '18px', height: '18px' }}><circle cx="10" cy="10" r="8"/><path d="M10 6v4l3 3"/></svg>}
          iconColor="amber"
          loading={loading}
        />
      </div>

      {/* Main Grid */}
      <div className="grid gap-4" style={{ gridTemplateColumns: '1fr 340px', marginBottom: '16px' }}>
        {/* Revenue Chart Placeholder */}
        <div style={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', overflow: 'hidden' }}>
          <div className="flex items-center justify-between" style={{ padding: '18px 20px 14px', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
            <div>
              <div style={{ fontSize: '14px', fontWeight: 700 }}>Revenue Overview</div>
              <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                {orders.length > 0 ? `${orders.length} orders today` : 'No orders yet today'}
              </div>
            </div>
          </div>
          <div style={{ padding: '40px 20px', textAlign: 'center' }}>
            {orders.length === 0 ? (
              <EmptyState 
                icon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '48px', height: '48px' }}><path d="M3 3v18h18"/><path d="M18 9l-5 5-4-4-3 3"/></svg>}
                title="No revenue data"
                description="Orders will appear here once customers start placing them"
              />
            ) : (
              <div>
                <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: '8px', height: '120px' }}>
                  {channelBreakdown.map((ch, i) => (
                    <div key={ch.channel} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                      <div 
                        style={{ 
                          width: '40px', 
                          height: `${Math.max(20, ch.percentage * 1.2)}px`, 
                          background: ch.color,
                          borderRadius: '4px 4px 0 0'
                        }} 
                      />
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{ch.channel}</span>
                    </div>
                  ))}
                </div>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '16px' }}>
                  Revenue by channel · Total: {formatCurrency(channelBreakdown.reduce((s, c) => s + c.revenue, 0))}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Right Panel */}
        <div className="flex flex-col" style={{ gap: '16px' }}>
          {/* Zeron AI CTA */}
          <div 
            className="relative overflow-hidden cursor-pointer transition-opacity"
            style={{ borderRadius: 'var(--radius)', padding: '20px', background: 'linear-gradient(135deg, #141414 0%, #1f1f1f 100%)' }}
            onClick={() => window.dispatchEvent(new CustomEvent('navigate', { detail: { view: 'zeron' } }))}
            onMouseEnter={(e) => { e.currentTarget.style.opacity = '0.92'; }}
            onMouseLeave={(e) => { e.currentTarget.style.opacity = '1'; }}
          >
            <div style={{ position: 'absolute', top: '-30px', right: '-30px', width: '120px', height: '120px', background: 'radial-gradient(circle, rgba(255,107,53,0.2) 0%, transparent 70%)', pointerEvents: 'none' }} />
            <div className="flex items-center gap-1" style={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--orange)', marginBottom: '6px' }}>
              <svg viewBox="0 0 20 20" fill="currentColor" style={{ width: '11px', height: '11px' }}><path d="M11 3L3 11h6l-1 6 8-8h-6l1-6z"/></svg>
              AI Growth Engine
            </div>
            <div style={{ fontSize: '15px', fontWeight: 700, color: '#fff', lineHeight: 1.3 }}>Tap to Analyze<br/>Live Trends</div>
            <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.45)', marginTop: '6px' }}>Zeron detects anomalies & forecasts demand in real-time</div>
          </div>

          {/* Sales by Channel */}
          <div style={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', overflow: 'hidden' }}>
            <div style={{ padding: '18px 20px 14px' }}>
              <div style={{ fontSize: '14px', fontWeight: 700 }}>Sales by Channel</div>
              <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>Revenue split · today</div>
            </div>
            <div style={{ padding: '16px 20px 20px' }}>
              {channelBreakdown.length === 0 ? (
                <EmptyState 
                  icon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '32px', height: '32px' }}><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>}
                  title="No channel data"
                  description="Sales will appear here once orders come in"
                />
              ) : (
                <div className="flex flex-col" style={{ gap: '12px' }}>
                  {channelBreakdown.map(ch => (
                    <div key={ch.channel} className="flex items-center justify-between">
                      <div className="flex items-center" style={{ gap: '10px' }}>
                        <div style={{ width: '10px', height: '10px', borderRadius: '2px', background: ch.color }} />
                        <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{ch.channel}</span>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '13px', fontWeight: 700 }}>{formatCurrency(ch.revenue)}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{ch.orders} orders</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Orders Table */}
      <div style={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', overflow: 'hidden', marginBottom: '16px' }}>
        {/* Table Header with Filters */}
        <div className="flex items-center justify-between" style={{ padding: '18px 20px 14px', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
          <div>
            <div style={{ fontSize: '14px', fontWeight: 700 }}>Recent Orders</div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
              {filteredOrders.length > 0 ? `Showing ${filteredOrders.length} orders` : 'No orders to display'}
            </div>
          </div>
          <div className="flex items-center" style={{ gap: '8px' }}>
            {/* Channel Filter */}
            <select 
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              style={{ padding: '6px 12px', borderRadius: '6px', border: '1px solid var(--cream3)', fontSize: '12px', background: '#fff', color: 'var(--text-secondary)', cursor: 'pointer' }}
            >
              <option value="all">All Channels</option>
              {channels.map(ch => (
                <option key={ch} value={ch}>{ch.charAt(0).toUpperCase() + ch.slice(1)}</option>
              ))}
            </select>
            
            {/* Status Filter */}
            <select
              value={orderFilter}
              onChange={(e) => setOrderFilter(e.target.value as any)}
              style={{ padding: '6px 12px', borderRadius: '6px', border: '1px solid var(--cream3)', fontSize: '12px', background: '#fff', color: 'var(--text-secondary)', cursor: 'pointer' }}
            >
              <option value="all">All Status</option>
              <option value="pending">Pending</option>
              <option value="confirmed">Confirmed</option>
              <option value="processing">Processing</option>
              <option value="shipped">Shipped</option>
              <option value="delivered">Delivered</option>
            </select>
            
            {/* Sort */}
            <select
              value={orderSort}
              onChange={(e) => setOrderSort(e.target.value as any)}
              style={{ padding: '6px 12px', borderRadius: '6px', border: '1px solid var(--cream3)', fontSize: '12px', background: '#fff', color: 'var(--text-secondary)', cursor: 'pointer' }}
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="amount">Highest Amount</option>
            </select>
          </div>
        </div>
        
        {/* Table */}
        <div className="overflow-x-auto">
          {displayOrders.length === 0 ? (
            <EmptyState 
              icon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '48px', height: '48px' }}><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 9h18M9 13h6"/></svg>}
              title="No orders found"
              description={orders.length === 0 ? "Orders will appear here once customers start placing them" : "Try adjusting your filters to see more results"}
            />
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'rgba(0,0,0,0.02)', borderBottom: '1px solid rgba(0,0,0,0.06)' }}>
                  <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Order</th>
                  <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Customer</th>
                  <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Channel</th>
                  <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Status</th>
                  <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>SLA</th>
                  <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Payment</th>
                  <th style={{ padding: '10px 16px', textAlign: 'right', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Total</th>
                </tr>
              </thead>
              <tbody>
                {displayOrders.map((order, idx) => (
                  <tr 
                    key={idx} 
                    className="cursor-pointer transition-colors"
                    style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}
                    onClick={() => handleOrderClick(order.id)}
                    onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(0,0,0,0.015)'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                  >
                    <td style={{ padding: '12px 16px', verticalAlign: 'middle' }}>
                      <div style={{ fontFamily: 'var(--mono)', fontSize: '12px', fontWeight: 700, color: 'var(--text-primary)' }}>#{order.id}</div>
                      <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '1px' }}>{order.time}</div>
                    </td>
                    <td style={{ padding: '12px 16px', verticalAlign: 'middle' }}>
                      <div style={{ fontWeight: 500, fontSize: '13px' }}>{order.customer}</div>
                      <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '1px' }}>{order.location}</div>
                    </td>
                    <td style={{ padding: '12px 16px', verticalAlign: 'middle' }}>
                      <span 
                        className="inline-flex items-center gap-1 font-semibold"
                        style={{ padding: '4px 8px', borderRadius: '6px', fontSize: '11.5px', background: 'var(--cream2)', color: 'var(--text-secondary)' }}
                      >
                        <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 
                          order.channel === 'amazon' ? '#f59e0b' :
                          order.channel === 'shopify' ? '#22c55e' :
                          order.channel === 'website' ? '#3b82f6' :
                          order.channel === 'flipkart' ? '#f97316' : '#8b5cf6'
                        }} />
                        {order.channel.charAt(0).toUpperCase() + order.channel.slice(1)}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px', verticalAlign: 'middle' }}>
                      <StatusBadge status={order.status} />
                    </td>
                    <td style={{ padding: '12px 16px', verticalAlign: 'middle' }}>
                      <div className="flex items-center" style={{ gap: '8px' }}>
                        <div style={{ width: '60px', height: '4px', background: 'var(--cream2)', borderRadius: '2px', overflow: 'hidden' }}>
                          <div style={{ width: `${order.sla}%`, height: '100%', borderRadius: '2px', background: order.sla > 70 ? 'var(--green)' : order.sla > 40 ? 'var(--amber)' : 'var(--red)' }} />
                        </div>
                        <span style={{ fontSize: '11px', fontFamily: 'var(--mono)', color: 'var(--text-muted)' }}>{order.slaText}</span>
                      </div>
                    </td>
                    <td style={{ padding: '12px 16px', verticalAlign: 'middle' }}>
                      <span 
                        className="font-semibold font-mono"
                        style={{ fontSize: '11px', padding: '3px 7px', borderRadius: '5px', background: order.payment === 'PREPAID' ? 'rgba(34,197,94,0.1)' : 'rgba(245,158,11,0.12)', color: order.payment === 'PREPAID' ? '#15803d' : '#b45309' }}
                      >
                        {order.payment}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px', textAlign: 'right', verticalAlign: 'middle' }}>
                      <span style={{ fontWeight: 700, fontSize: '13px', letterSpacing: '-0.2px' }}>₹{(order.amount / 100).toLocaleString('en-IN')}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Bottom Grid */}
      <div className="grid grid-cols-3 gap-4">
        {/* SLA Alerts */}
        <div style={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', overflow: 'hidden' }}>
          <div className="flex items-center justify-between" style={{ padding: '18px 20px 14px', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
            <div>
              <div style={{ fontSize: '14px', fontWeight: 700 }}>SLA Alerts</div>
              <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>Orders approaching deadlines</div>
            </div>
            {slaAlerts.length > 0 && (
              <span style={{ fontSize: '11px', color: 'var(--red)', padding: '4px 8px', borderRadius: '20px', border: '1px solid rgba(239,68,68,0.2)', background: 'rgba(239,68,68,0.05)' }}>
                {slaAlerts.length} active
              </span>
            )}
          </div>
          <div>
            {slaAlerts.length === 0 ? (
              <EmptyState 
                icon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '32px', height: '32px' }}><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>}
                title="No SLA alerts"
                description="All orders are on track"
              />
            ) : (
              slaAlerts.slice(0, 5).map((alert, idx) => (
                <div 
                  key={alert.order_id}
                  className="flex items-start gap-3 cursor-pointer transition-colors"
                  style={{ padding: '13px 20px', borderBottom: idx < Math.min(slaAlerts.length, 5) - 1 ? '1px solid rgba(0,0,0,0.04)' : undefined }}
                  onClick={() => handleOrderClick(alert.order_number)}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(0,0,0,0.015)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                >
                  <div className="flex items-center justify-center flex-shrink-0" style={{ width: '32px', height: '32px', borderRadius: '10px', background: alert.breach_severity === 'CRITICAL' ? 'rgba(239,68,68,0.1)' : 'rgba(245,158,11,0.1)', color: alert.breach_severity === 'CRITICAL' ? 'var(--red)' : 'var(--amber)' }}>
                    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '15px', height: '15px' }}>
                      <path d="M10 6v4M10 14h.01"/><path d="M8.29 3.71L2 17h16L11.71 3.71a2 2 0 00-3.42 0z"/>
                    </svg>
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="flex items-center gap-2">
                      <span style={{ fontSize: '12.5px', fontWeight: 600 }}>#{alert.order_number}</span>
                      <SeverityBadge severity={alert.breach_severity} />
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                      {formatTimeRemaining(alert.time_remaining_minutes)}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Quick Stats */}
        <div style={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', overflow: 'hidden' }}>
          <div style={{ padding: '18px 20px 14px', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
            <div style={{ fontSize: '14px', fontWeight: 700 }}>Order Summary</div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>Current status breakdown</div>
          </div>
          <div style={{ padding: '20px' }}>
            {stats ? (
              <div className="grid grid-cols-2" style={{ gap: '16px' }}>
                <div style={{ textAlign: 'center', padding: '12px', background: 'rgba(59,130,246,0.05)', borderRadius: '10px' }}>
                  <div style={{ fontSize: '24px', fontWeight: 800, color: '#3b82f6' }}>{stats.ongoing_order_count || 0}</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>Ongoing</div>
                </div>
                <div style={{ textAlign: 'center', padding: '12px', background: 'rgba(245,158,11,0.05)', borderRadius: '10px' }}>
                  <div style={{ fontSize: '24px', fontWeight: 800, color: '#f59e0b' }}>{stats.pending_dispatch_count || 0}</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>Pending</div>
                </div>
                <div style={{ textAlign: 'center', padding: '12px', background: 'rgba(20,184,166,0.05)', borderRadius: '10px' }}>
                  <div style={{ fontSize: '24px', fontWeight: 800, color: '#14b8a6' }}>{stats.in_transit_count || 0}</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>In Transit</div>
                </div>
                <div style={{ textAlign: 'center', padding: '12px', background: 'rgba(239,68,68,0.05)', borderRadius: '10px' }}>
                  <div style={{ fontSize: '24px', fontWeight: 800, color: '#ef4444' }}>{stats.high_risk_count || 0}</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>High Risk</div>
                </div>
              </div>
            ) : (
              <EmptyState 
                icon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '32px', height: '32px' }}><circle cx="12" cy="12" r="10"/><path d="M8 12h8M12 8v8"/></svg>}
                title="No data available"
                description="Stats will appear once orders are processed"
              />
            )}
          </div>
        </div>

        {/* Activity Feed */}
        <div style={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', overflow: 'hidden' }}>
          <div style={{ padding: '18px 20px 14px' }}>
            <div style={{ fontSize: '14px', fontWeight: 700 }}>Recent Activity</div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>Latest platform events</div>
          </div>
          <div>
            {activityFeed.length === 0 ? (
              <EmptyState 
                icon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '32px', height: '32px' }}><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>}
                title="No recent activity"
                description="Activity will be logged as users interact with the platform"
              />
            ) : (
              activityFeed.map((item, idx) => (
                <div key={item.id} className="flex gap-3" style={{ padding: '11px 20px', borderBottom: idx < activityFeed.length - 1 ? '1px solid rgba(0,0,0,0.04)' : undefined, alignItems: 'flex-start' }}>
                  <div className="flex flex-col items-center" style={{ paddingTop: '3px' }}>
                    <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: item.color, flexShrink: 0 }} />
                    {idx < activityFeed.length - 1 && <div style={{ width: '1px', flex: 1, background: 'rgba(0,0,0,0.06)', marginTop: '4px', minHeight: '20px' }} />}
                  </div>
                  <div style={{ flex: 1, paddingBottom: '4px' }}>
                    <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                      {item.text.split(item.highlight).map((part, i, arr) => (
                        <span key={i}>
                          {part}
                          {i < arr.length - 1 && <strong style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{item.highlight}</strong>}
                        </span>
                      ))}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px', fontFamily: 'var(--mono)' }}>{item.time}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
