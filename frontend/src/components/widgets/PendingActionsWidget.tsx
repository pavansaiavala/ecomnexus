import { useState, useEffect } from 'react';
import api from '../../services/api';

interface ActionCount {
  label: string;
  count: number;
  icon: string;
  color: string;
  href?: string;
}

export default function PendingActionsWidget({ config: _config }: { config: any }) {
  const [actions, setActions] = useState<ActionCount[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);

    // Fetch counts from multiple endpoints in parallel
    Promise.allSettled([
      api.orders.list({ status: 'PENDING', limit: 1 }),
      api.returns.list({ status: 'PENDING_QC', limit: 1 }),
      api.orders.list({ cancel_requested: true, limit: 1 }),
      (api as any).vendors?.listPurchaseOrders?.({ status: 'PENDING_APPROVAL', limit: 1 }),
      (api as any).finance?.getReconciliations?.({ status: 'PENDING', limit: 1 }),
    ]).then(([ordersRes, returnsRes, cancelsRes, posRes, reconRes]) => {
      const extract = (res: PromiseSettledResult<any>): number => {
        if (res.status === 'rejected') return 0;
        const val = res.value as any;
        return val?.count ?? val?.results?.length ?? 0;
      };

      setActions([
        {
          label: 'Pending Orders',
          count: extract(ordersRes),
          icon: '📦',
          color: 'var(--amber)',
          href: '/orders?status=PENDING',
        },
        {
          label: 'Returns Awaiting QC',
          count: extract(returnsRes),
          icon: '↩️',
          color: 'var(--blue)',
          href: '/returns?status=PENDING_QC',
        },
        {
          label: 'Cancel Requests',
          count: extract(cancelsRes),
          icon: '🚫',
          color: 'var(--red)',
          href: '/orders?cancel_requested=true',
        },
        {
          label: 'PO Approvals',
          count: extract(posRes),
          icon: '🏢',
          color: 'var(--purple)',
          href: '/vendors/purchase-orders?status=PENDING_APPROVAL',
        },
        {
          label: 'Reconciliations',
          count: extract(reconRes),
          icon: '💰',
          color: 'var(--green)',
          href: '/finance/reconciliation',
        },
      ]);
      setLoading(false);
    });
  }, []);

  if (loading) {
    return (
      <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
        Loading...
      </div>
    );
  }

  const total = actions.reduce((s, a) => s + a.count, 0);

  return (
    <div style={{ padding: '12px', height: '100%', display: 'flex', flexDirection: 'column', gap: '6px', overflow: 'auto' }}>
      {total === 0 && (
        <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px', padding: '16px 0' }}>
          No pending actions
        </div>
      )}
      {actions.map(a => (
        <div key={a.label} style={{
          display: 'flex', alignItems: 'center', gap: '10px',
          padding: '8px 10px', borderRadius: '8px',
          background: a.count > 0 ? 'var(--cream2)' : 'transparent',
          opacity: a.count === 0 ? 0.45 : 1,
        }}>
          <span style={{ fontSize: '16px', flexShrink: 0 }}>{a.icon}</span>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-primary)' }}>{a.label}</div>
          </div>
          <div style={{
            minWidth: '28px', height: '28px', borderRadius: '50%',
            background: a.count > 0 ? a.color : 'var(--cream3)',
            color: a.count > 0 ? '#fff' : 'var(--text-muted)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '11px', fontWeight: 700, flexShrink: 0,
          }}>
            {a.count > 99 ? '99+' : a.count}
          </div>
        </div>
      ))}
    </div>
  );
}
