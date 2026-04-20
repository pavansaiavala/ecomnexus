import { useState, useEffect } from 'react';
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

  useEffect(() => {
    fetchCoupons();
  }, []);

  const fetchCoupons = async () => {
    try {
      setLoading(true);
      const res = await api.promotions.listCoupons();
      setCoupons(res.results || res || []);
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Failed to load coupons');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ padding: '28px' }}>
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ fontSize: '24px', fontWeight: 700, marginBottom: '4px' }}>Promotions</h1>
        <p style={{ color: 'var(--text-muted)' }}>Manage discount coupons and promotional codes</p>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '40px' }}>Loading coupons...</div>
      ) : error ? (
        <div style={{ padding: '24px', background: 'var(--red-light)', borderRadius: '8px', color: 'var(--red)' }}>
          {error}
        </div>
      ) : coupons.length === 0 ? (
        <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
          No coupons found. Create your first coupon to get started.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {coupons.map((coupon) => (
            <div key={coupon.id} style={{
              padding: '16px 20px',
              background: 'var(--bg)',
              borderRadius: '12px',
              border: '1px solid var(--border)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}>
              <div>
                <div style={{ fontSize: '16px', fontWeight: 600, fontFamily: 'var(--mono)' }}>
                  {coupon.code}
                </div>
                <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  {coupon.description}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Used {coupon.usage_count} times
                  {coupon.usage_limit ? ` / ${coupon.usage_limit} limit` : ''}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{
                  fontSize: '18px',
                  fontWeight: 700,
                  color: coupon.is_active ? 'var(--green)' : 'var(--text-muted)',
                }}>
                  {coupon.discount_type === 'PERCENTAGE' && `${coupon.discount_value}%`}
                  {coupon.discount_type === 'FIXED_AMOUNT' && `₹${coupon.discount_value}`}
                  {coupon.discount_type === 'FREE_SHIPPING' && 'Free Shipping'}
                </div>
                <div style={{
                  fontSize: '11px',
                  padding: '4px 8px',
                  borderRadius: '4px',
                  background: coupon.is_active ? 'var(--green-light)' : 'var(--bg-tertiary)',
                  color: coupon.is_active ? 'var(--green-dark)' : 'var(--text-muted)',
                  display: 'inline-block',
                  marginTop: '4px',
                }}>
                  {coupon.is_active ? 'Active' : 'Inactive'}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
