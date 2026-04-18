import { useState, useEffect } from 'react';
import api from '../../services/api';
import { formatRelativeDate } from '../../lib/utils';

interface ListItem {
  id: string;
  title: string;
  subtitle?: string;
  status?: string;
  priority?: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  timestamp?: string;
}

export default function ListWidget({ config }: { config: any }) {
  const [items, setItems] = useState<ListItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    // Fetch from attention feed or other sources
    (api as any).orders?.getSLAAlerts?.().then((res: any) => {
      const mapped = (res.alerts || res || []).map((a: any) => ({
        id: a.id,
        title: a.title || a.order_number || 'Alert',
        subtitle: a.message || a.customer_name || '',
        priority: a.priority || 'NORMAL',
        timestamp: a.created_at,
      }));
      setItems(mapped.slice(0, 5));
      setLoading(false);
    }).catch(() => {
      // Demo data
      setItems([
        { id: '1', title: 'Order #12345 needs attention', subtitle: 'SLA at risk', priority: 'HIGH', timestamp: new Date().toISOString() },
        { id: '2', title: 'Return pending QC', subtitle: 'RMA-2024-001', priority: 'NORMAL', timestamp: new Date(Date.now() - 3600000).toISOString() },
        { id: '3', title: 'Payment reconciliation needed', subtitle: 'Invoice #INV-2024-001', priority: 'URGENT', timestamp: new Date(Date.now() - 7200000).toISOString() },
      ]);
      setLoading(false);
    });
  }, [config.source]);

  const priorityColors: Record<string, string> = {
    LOW: 'var(--text-muted)',
    NORMAL: 'var(--blue)',
    HIGH: 'var(--amber)',
    URGENT: 'var(--red)',
  };

  if (loading) {
    return (
      <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
        Loading...
      </div>
    );
  }

  return (
    <div style={{ padding: '16px', height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '12px' }}>
        {config.title}
      </div>
      <div style={{ flex: 1, overflow: 'auto' }}>
        {items.length === 0 ? (
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center', padding: '20px' }}>
            All caught up! No items need attention.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {items.map(item => (
              <div key={item.id} style={{
                padding: '10px 12px',
                background: 'var(--cream2)',
                borderRadius: '6px',
                borderLeft: `3px solid ${priorityColors[item.priority || 'NORMAL']}`,
              }}>
                <div style={{ fontSize: '12px', fontWeight: 600, marginBottom: '2px' }}>{item.title}</div>
                {item.subtitle && (
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{item.subtitle}</div>
                )}
                {item.timestamp && (
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '4px' }}>
                    {formatRelativeDate(item.timestamp)}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
