import { useState, useEffect, useCallback } from 'react';
import { RefreshCw, Tag, Percent, Truck, Users } from 'lucide-react';
import api from '../../services/api';

interface Coupon {
  id: string;
  code: string;
  description: string;
  discount_type: 'PERCENTAGE' | 'FIXED_AMOUNT' | 'FREE_SHIPPING';
  discount_value: number;
  usage_count: number;
  usage_limit: number | null;
  start_date: string;
  end_date: string | null;
  is_active: boolean;
}

export default function Promotions() {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res: any = await api.promotions.listCoupons();
      setCoupons(res.results || res || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load coupons');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const active = coupons.filter(c => c.is_active).length;
  const totalUses = coupons.reduce((s, c) => s + (c.usage_count || 0), 0);
  const freeShip = coupons.filter(c => c.discount_type === 'FREE_SHIPPING').length;

  return (
    <div className="animate-fade-in" style={{ padding: '24px 28px 40px' }}>
      <div className="nx-page-head">
        <div>
          <div className="nx-page-title">Promotions</div>
          <div className="nx-page-sub">Discount coupons, free shipping codes and promotional campaigns</div>
        </div>
        <div className="nx-page-actions">
          <button className="nx-btn" onClick={load}>
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

      <div className="nx-kpi-grid">
        {[
          { label: 'Total Coupons', value: coupons.length, icon: Tag, tone: 'purple' },
          { label: 'Active', value: active, icon: Percent, tone: 'green' },
          { label: 'Free Shipping', value: freeShip, icon: Truck, tone: 'blue' },
          { label: 'Total Redemptions', value: totalUses.toLocaleString('en-IN'), icon: Users, tone: 'lemon' },
        ].map((k, i) => {
          const Icon = k.icon;
          return (
            <div key={i} className="nx-kpi-card">
              <div className="nx-kpi-head">
                <div className="nx-kpi-label">{k.label}</div>
                <div className={`nx-kpi-icon ${k.tone}`}><Icon /></div>
              </div>
              <div className="nx-kpi-value">{k.value}</div>
            </div>
          );
        })}
      </div>

      <div className="nx-card">
        <div className="nx-card-head">
          <div>
            <div className="nx-card-title">Coupon Codes</div>
            <div className="nx-card-sub">Discounts, promotions and shipping offers</div>
          </div>
        </div>
        <div className="nx-card-body p0">
          {loading ? (
            <div style={{ padding: '20px' }}>
              {[0, 1, 2, 3].map(i => (
                <div key={i} className="nx-skeleton" style={{ height: '52px', borderRadius: '10px', marginBottom: '8px' }} />
              ))}
            </div>
          ) : error ? (
            <div style={{ margin: '16px', padding: '14px 18px', background: 'var(--red-light)', color: 'var(--red-dark)', borderRadius: '10px' }}>
              {error}
            </div>
          ) : coupons.length === 0 ? (
            <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <Tag size={36} style={{ opacity: 0.3, margin: '0 auto 10px' }} />
              <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>No coupons yet</div>
              <div style={{ fontSize: '12px', marginTop: '4px' }}>Create your first discount code to get started</div>
            </div>
          ) : (
            <div style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {coupons.map((c) => (
                <div key={c.id} style={{
                  padding: '14px 16px', background: 'var(--bg-secondary)', borderRadius: '12px',
                  border: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span style={{ fontSize: '15px', fontWeight: 700, fontFamily: 'var(--mono)', color: 'var(--purple-dark)' }}>{c.code}</span>
                      <span style={{
                        fontSize: '10px', fontWeight: 700, padding: '2px 8px', borderRadius: '12px',
                        background: c.is_active ? 'var(--green-light)' : 'var(--bg-tertiary)',
                        color: c.is_active ? 'var(--green-dark)' : 'var(--text-muted)',
                      }}>
                        {c.is_active ? 'ACTIVE' : 'INACTIVE'}
                      </span>
                    </div>
                    {c.description && (
                      <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>{c.description}</div>
                    )}
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                      Used {c.usage_count} times{c.usage_limit ? ` of ${c.usage_limit}` : ''}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', marginLeft: '20px' }}>
                    <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--purple-dark)', letterSpacing: '-0.5px' }}>
                      {c.discount_type === 'PERCENTAGE' && `${c.discount_value}%`}
                      {c.discount_type === 'FIXED_AMOUNT' && `₹${c.discount_value}`}
                      {c.discount_type === 'FREE_SHIPPING' && 'FREE SHIP'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
