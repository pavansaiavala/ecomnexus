import { useState, useEffect } from 'react';
import api from '../../services/api';

interface LowStockItem {
  id: string;
  sku: string;
  product_name: string;
  qty_available: number;
  reorder_point: number;
  warehouse?: string;
}

export default function InventoryAlertsWidget({ config }: { config: any }) {
  const [items, setItems] = useState<LowStockItem[]>([]);
  const [loading, setLoading] = useState(true);
  const limit: number = config.limit ?? 6;

  useEffect(() => {
    setLoading(true);
    api.inventory
      .list({ below_reorder_point: true, limit, ordering: 'qty_available' })
      .then((res: any) => {
        setItems((res.results ?? res ?? []).slice(0, limit));
      })
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, [limit]);

  if (loading) {
    return (
      <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
        Loading...
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
        All stock levels healthy
      </div>
    );
  }

  return (
    <div style={{ height: '100%', overflow: 'auto', padding: '8px 0' }}>
      {items.map(item => {
        const pct = item.reorder_point > 0
          ? Math.min(100, Math.round((item.qty_available / item.reorder_point) * 100))
          : 0;
        const barColor = pct <= 25 ? 'var(--red)' : pct <= 60 ? 'var(--amber)' : 'var(--green)';

        return (
          <div key={item.id} style={{ padding: '8px 14px', borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '4px' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{
                  fontSize: '12px', fontWeight: 600,
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>
                  {item.product_name ?? item.sku}
                </div>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--mono)' }}>
                  {item.sku}{item.warehouse ? ` · ${item.warehouse}` : ''}
                </div>
              </div>
              <div style={{ textAlign: 'right', marginLeft: '8px', flexShrink: 0 }}>
                <div style={{ fontSize: '12px', fontWeight: 700, color: barColor }}>
                  {item.qty_available}
                </div>
                <div style={{ fontSize: '9px', color: 'var(--text-muted)' }}>
                  / {item.reorder_point} min
                </div>
              </div>
            </div>
            <div style={{ height: '3px', background: 'var(--cream3)', borderRadius: '2px', overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${pct}%`, background: barColor, borderRadius: '2px', transition: 'width 0.4s' }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
