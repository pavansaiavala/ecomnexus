import { useState, useEffect, useCallback } from 'react';
import { RefreshCw, Tag, Percent, Truck, Users, Plus, Pencil, X, Shuffle } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

// ─── Interfaces ─────────────────────────────────────────────────

interface Coupon {
  id: string;
  code: string;
  description: string;
  discount_type: 'PERCENTAGE' | 'FIXED_AMOUNT' | 'FREE_SHIPPING';
  discount_value: number;
  usage_count: number;
  usage_limit: number | null;
  usage_limit_per_user: number | null;
  min_order_value: number | null;
  max_discount: number | null;
  start_date: string;
  end_date: string | null;
  channels: string[];
  is_active: boolean;
}

interface Redemption {
  id: string;
  coupon_code: string;
  customer_name?: string;
  customer_email?: string;
  order_number?: string;
  discount_amount: number;
  created_at: string;
}

interface CouponForm {
  code: string;
  description: string;
  discount_type: 'PERCENTAGE' | 'FIXED_AMOUNT' | 'FREE_SHIPPING';
  discount_value: string;
  usage_limit: string;
  usage_limit_per_user: string;
  min_order_value: string;
  max_discount: string;
  start_date: string;
  end_date: string;
  channels: string[];
  is_active: boolean;
}

const CHANNELS = ['SHOPIFY', 'WEBSITE', 'MANUAL', 'AMAZON', 'FLIPKART'];

const emptyForm = (): CouponForm => ({
  code: '',
  description: '',
  discount_type: 'PERCENTAGE',
  discount_value: '',
  usage_limit: '',
  usage_limit_per_user: '',
  min_order_value: '',
  max_discount: '',
  start_date: '',
  end_date: '',
  channels: [],
  is_active: true,
});

function couponToForm(c: Coupon): CouponForm {
  return {
    code: c.code,
    description: c.description || '',
    discount_type: c.discount_type,
    discount_value: c.discount_value != null ? String(c.discount_value) : '',
    usage_limit: c.usage_limit != null ? String(c.usage_limit) : '',
    usage_limit_per_user: c.usage_limit_per_user != null ? String(c.usage_limit_per_user) : '',
    min_order_value: c.min_order_value != null ? String(c.min_order_value) : '',
    max_discount: c.max_discount != null ? String(c.max_discount) : '',
    start_date: c.start_date ? c.start_date.slice(0, 10) : '',
    end_date: c.end_date ? c.end_date.slice(0, 10) : '',
    channels: c.channels || [],
    is_active: c.is_active,
  };
}

// ─── CouponFormModal ─────────────────────────────────────────────

interface CouponFormModalProps {
  coupon?: Coupon;
  onClose: () => void;
  onSaved: () => void;
}

function CouponFormModal({ coupon, onClose, onSaved }: CouponFormModalProps) {
  const toast = useToast();
  const [form, setForm] = useState<CouponForm>(coupon ? couponToForm(coupon) : emptyForm());
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const set = (key: keyof CouponForm, value: any) => {
    setForm(prev => ({ ...prev, [key]: value }));
    setErrors(prev => { const e = { ...prev }; delete e[key]; return e; });
  };

  const handleCode = (raw: string) => {
    set('code', raw.toUpperCase().replace(/\s+/g, '-').slice(0, 20));
  };

  const generateCode = () => {
    const code = Math.random().toString(36).substring(2, 10).toUpperCase();
    set('code', code);
  };

  const toggleChannel = (ch: string) => {
    set('channels', form.channels.includes(ch)
      ? form.channels.filter(c => c !== ch)
      : [...form.channels, ch]);
  };

  const validate = (): boolean => {
    const e: Record<string, string> = {};
    if (!form.code.trim()) e.code = 'Code is required';
    if (form.discount_type !== 'FREE_SHIPPING') {
      const val = parseFloat(form.discount_value);
      if (isNaN(val) || val <= 0) e.discount_value = 'Enter a valid discount value';
      if (form.discount_type === 'PERCENTAGE' && val > 100) e.discount_value = 'Percentage cannot exceed 100';
    }
    if (!form.start_date) e.start_date = 'Start date is required';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setSaving(true);
    try {
      const payload: any = {
        code: form.code,
        description: form.description,
        discount_type: form.discount_type,
        start_date: form.start_date || null,
        end_date: form.end_date || null,
        channels: form.channels,
        is_active: form.is_active,
        usage_limit: form.usage_limit !== '' ? parseInt(form.usage_limit, 10) : null,
        usage_limit_per_user: form.usage_limit_per_user !== '' ? parseInt(form.usage_limit_per_user, 10) : null,
        min_order_value: form.min_order_value !== '' ? parseFloat(form.min_order_value) : null,
      };

      if (form.discount_type !== 'FREE_SHIPPING') {
        const val = parseFloat(form.discount_value);
        payload.discount_value = form.discount_type === 'FIXED_AMOUNT' ? Math.round(val * 100) : val;
      } else {
        payload.discount_value = 0;
      }

      if (form.discount_type === 'PERCENTAGE' && form.max_discount !== '') {
        payload.max_discount = parseFloat(form.max_discount);
      } else {
        payload.max_discount = null;
      }

      if (coupon) {
        await api.promotions.updateCoupon(coupon.id, payload);
        toast.success('Coupon updated');
      } else {
        await api.promotions.createCoupon(payload);
        toast.success('Coupon created');
      }
      onSaved();
    } catch (err: any) {
      const msg = err?.response?.data?.detail || err?.message || 'Save failed';
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const labelStyle: React.CSSProperties = {
    display: 'block', fontSize: '12px', fontWeight: 600,
    color: 'var(--text-secondary)', marginBottom: '5px',
  };
  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '8px 12px', borderRadius: '8px',
    border: '1px solid var(--border-light)', background: 'var(--bg-primary)',
    color: 'var(--text-primary)', fontSize: '13px', boxSizing: 'border-box',
  };
  const errStyle: React.CSSProperties = {
    fontSize: '11px', color: 'var(--red-dark)', marginTop: '3px',
  };
  const fieldStyle: React.CSSProperties = { marginBottom: '14px' };

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 1000,
      background: 'rgba(0,0,0,0.45)', display: 'flex',
      alignItems: 'center', justifyContent: 'center', padding: '20px',
    }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{
        background: 'var(--bg-primary)', borderRadius: '16px',
        width: '100%', maxWidth: '560px', maxHeight: '90vh',
        overflow: 'hidden', display: 'flex', flexDirection: 'column',
        boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
      }}>
        {/* Header */}
        <div style={{
          padding: '20px 24px', borderBottom: '1px solid var(--border-light)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)' }}>
            {coupon ? 'Edit Coupon' : 'Create Coupon'}
          </div>
          <button onClick={onClose} style={{
            background: 'none', border: 'none', cursor: 'pointer',
            color: 'var(--text-muted)', padding: '4px',
          }}>
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} style={{ overflowY: 'auto', flex: 1, padding: '20px 24px' }}>

          {/* Code */}
          <div style={fieldStyle}>
            <label style={labelStyle}>Coupon Code *</label>
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                style={{ ...inputStyle, flex: 1, fontFamily: 'var(--mono)', fontWeight: 700 }}
                value={form.code}
                onChange={e => handleCode(e.target.value)}
                placeholder="e.g. SAVE20"
                maxLength={20}
              />
              <button type="button" onClick={generateCode} title="Generate random code" style={{
                padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-light)',
                background: 'var(--bg-secondary)', cursor: 'pointer', color: 'var(--text-secondary)',
                display: 'flex', alignItems: 'center',
              }}>
                <Shuffle size={14} />
              </button>
            </div>
            {errors.code && <div style={errStyle}>{errors.code}</div>}
          </div>

          {/* Description */}
          <div style={fieldStyle}>
            <label style={labelStyle}>Description</label>
            <input
              style={inputStyle}
              value={form.description}
              onChange={e => set('description', e.target.value)}
              placeholder="Optional description"
            />
          </div>

          {/* Discount Type */}
          <div style={fieldStyle}>
            <label style={labelStyle}>Discount Type *</label>
            <select
              style={inputStyle}
              value={form.discount_type}
              onChange={e => set('discount_type', e.target.value as CouponForm['discount_type'])}
            >
              <option value="PERCENTAGE">Percentage</option>
              <option value="FIXED_AMOUNT">Fixed Amount</option>
              <option value="FREE_SHIPPING">Free Shipping</option>
            </select>
          </div>

          {/* Discount Value — hidden for FREE_SHIPPING */}
          {form.discount_type !== 'FREE_SHIPPING' && (
            <div style={fieldStyle}>
              <label style={labelStyle}>
                {form.discount_type === 'FIXED_AMOUNT' ? 'Discount Amount (₹) *' : 'Discount (%) *'}
              </label>
              <input
                style={inputStyle}
                type="number"
                min="0"
                max={form.discount_type === 'PERCENTAGE' ? 100 : undefined}
                step="0.01"
                value={form.discount_value}
                onChange={e => set('discount_value', e.target.value)}
                placeholder={form.discount_type === 'PERCENTAGE' ? '0–100' : '0.00'}
              />
              {errors.discount_value && <div style={errStyle}>{errors.discount_value}</div>}
            </div>
          )}

          {/* Max Discount — only for PERCENTAGE */}
          {form.discount_type === 'PERCENTAGE' && (
            <div style={fieldStyle}>
              <label style={labelStyle}>Max Discount Cap (₹)</label>
              <input
                style={inputStyle}
                type="number"
                min="0"
                step="0.01"
                value={form.max_discount}
                onChange={e => set('max_discount', e.target.value)}
                placeholder="Leave blank for no cap"
              />
            </div>
          )}

          {/* Two-column row: Usage Limit + Per User */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '14px' }}>
            <div>
              <label style={labelStyle}>Total Usage Limit</label>
              <input
                style={inputStyle}
                type="number"
                min="0"
                value={form.usage_limit}
                onChange={e => set('usage_limit', e.target.value)}
                placeholder="Unlimited"
              />
            </div>
            <div>
              <label style={labelStyle}>Per User Limit</label>
              <input
                style={inputStyle}
                type="number"
                min="0"
                value={form.usage_limit_per_user}
                onChange={e => set('usage_limit_per_user', e.target.value)}
                placeholder="Unlimited"
              />
            </div>
          </div>

          {/* Min Order Value */}
          <div style={fieldStyle}>
            <label style={labelStyle}>Min Order Value (₹)</label>
            <input
              style={inputStyle}
              type="number"
              min="0"
              step="0.01"
              value={form.min_order_value}
              onChange={e => set('min_order_value', e.target.value)}
              placeholder="No minimum"
            />
          </div>

          {/* Date row */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '14px' }}>
            <div>
              <label style={labelStyle}>Start Date *</label>
              <input
                style={inputStyle}
                type="date"
                value={form.start_date}
                onChange={e => set('start_date', e.target.value)}
              />
              {errors.start_date && <div style={errStyle}>{errors.start_date}</div>}
            </div>
            <div>
              <label style={labelStyle}>End Date</label>
              <input
                style={inputStyle}
                type="date"
                value={form.end_date}
                onChange={e => set('end_date', e.target.value)}
              />
            </div>
          </div>

          {/* Channels */}
          <div style={fieldStyle}>
            <label style={labelStyle}>Channels</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {CHANNELS.map(ch => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => toggleChannel(ch)}
                  style={{
                    padding: '4px 12px', borderRadius: '20px', fontSize: '11px', fontWeight: 600,
                    cursor: 'pointer',
                    border: form.channels.includes(ch)
                      ? '1.5px solid var(--purple-dark)'
                      : '1.5px solid var(--border-light)',
                    background: form.channels.includes(ch) ? 'var(--purple-light)' : 'var(--bg-secondary)',
                    color: form.channels.includes(ch) ? 'var(--purple-dark)' : 'var(--text-muted)',
                  }}
                >
                  {ch}
                </button>
              ))}
            </div>
          </div>

          {/* Active toggle */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px' }}>
            <button
              type="button"
              onClick={() => set('is_active', !form.is_active)}
              style={{
                width: '40px', height: '22px', borderRadius: '11px', border: 'none',
                background: form.is_active ? 'var(--green-dark)' : 'var(--border-light)',
                cursor: 'pointer', position: 'relative', transition: 'background 0.2s',
                flexShrink: 0,
              }}
            >
              <span style={{
                position: 'absolute', top: '3px',
                left: form.is_active ? '21px' : '3px',
                width: '16px', height: '16px', borderRadius: '50%',
                background: '#fff', transition: 'left 0.2s', display: 'block',
              }} />
            </button>
            <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
              {form.is_active ? 'Active' : 'Inactive'}
            </span>
          </div>
        </form>

        {/* Footer */}
        <div style={{
          padding: '16px 24px', borderTop: '1px solid var(--border-light)',
          display: 'flex', gap: '10px', justifyContent: 'flex-end',
        }}>
          <button
            type="button"
            onClick={onClose}
            className="nx-btn"
            style={{ opacity: saving ? 0.5 : 1 }}
            disabled={saving}
          >
            Cancel
          </button>
          <button
            className="nx-btn nx-btn-primary"
            disabled={saving}
            onClick={handleSubmit as any}
          >
            {saving ? 'Saving…' : coupon ? 'Save Changes' : 'Create Coupon'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Toggle Switch ───────────────────────────────────────────────

function ToggleSwitch({ active, onChange }: { active: boolean; onChange: () => void }) {
  return (
    <button
      type="button"
      onClick={onChange}
      title={active ? 'Deactivate' : 'Activate'}
      style={{
        width: '34px', height: '18px', borderRadius: '9px', border: 'none',
        background: active ? 'var(--green-dark)' : 'var(--border-light)',
        cursor: 'pointer', position: 'relative', transition: 'background 0.2s',
        flexShrink: 0,
      }}
    >
      <span style={{
        position: 'absolute', top: '2px',
        left: active ? '17px' : '2px',
        width: '14px', height: '14px', borderRadius: '50%',
        background: '#fff', transition: 'left 0.2s', display: 'block',
      }} />
    </button>
  );
}

// ─── Redemptions Tab ─────────────────────────────────────────────

function RedemptionsTab() {
  const [redemptions, setRedemptions] = useState<Redemption[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrev, setHasPrev] = useState(false);
  const PAGE_SIZE = 20;

  const load = useCallback(async (pg: number) => {
    setLoading(true);
    try {
      const res: any = await api.promotions.listRedemptions({
        ordering: '-created_at',
        page_size: PAGE_SIZE,
        page: pg,
      });
      const results = res.results || res || [];
      setRedemptions(results);
      setHasNext(!!res.next);
      setHasPrev(!!res.previous);
    } catch {
      setRedemptions([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(page); }, [load, page]);

  const fmt = (iso: string) => {
    try { return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }); }
    catch { return iso; }
  };

  return (
    <div className="nx-card">
      <div className="nx-card-head">
        <div>
          <div className="nx-card-title">Redemptions</div>
          <div className="nx-card-sub">History of coupon usage across orders</div>
        </div>
      </div>
      <div className="nx-card-body p0">
        {loading ? (
          <div style={{ padding: '20px' }}>
            {[0, 1, 2, 3, 4].map(i => (
              <div key={i} className="nx-skeleton" style={{ height: '48px', borderRadius: '10px', marginBottom: '8px' }} />
            ))}
          </div>
        ) : redemptions.length === 0 ? (
          <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
            <Users size={36} style={{ opacity: 0.3, margin: '0 auto 10px' }} />
            <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>No redemptions yet</div>
          </div>
        ) : (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-light)' }}>
                    {['Code', 'Customer', 'Order #', 'Discount', 'Date'].map(h => (
                      <th key={h} style={{
                        padding: '10px 16px', textAlign: 'left', fontSize: '11px',
                        fontWeight: 700, color: 'var(--text-muted)', whiteSpace: 'nowrap',
                      }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {redemptions.map(r => (
                    <tr key={r.id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                      <td style={{ padding: '12px 16px' }}>
                        <span style={{ fontFamily: 'var(--mono)', fontWeight: 700, fontSize: '12px', color: 'var(--purple-dark)' }}>
                          {r.coupon_code}
                        </span>
                      </td>
                      <td style={{ padding: '12px 16px' }}>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{r.customer_name || '—'}</div>
                        {r.customer_email && (
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{r.customer_email}</div>
                        )}
                      </td>
                      <td style={{ padding: '12px 16px', color: 'var(--text-secondary)', fontWeight: 600 }}>
                        {r.order_number || '—'}
                      </td>
                      <td style={{ padding: '12px 16px', fontWeight: 700, color: 'var(--green-dark)' }}>
                        ₹{(r.discount_amount / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td style={{ padding: '12px 16px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                        {fmt(r.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {(hasPrev || hasNext) && (
              <div style={{
                padding: '14px 16px', display: 'flex', justifyContent: 'flex-end',
                gap: '8px', borderTop: '1px solid var(--border-light)',
              }}>
                <button
                  className="nx-btn"
                  disabled={!hasPrev}
                  onClick={() => setPage(p => p - 1)}
                  style={{ opacity: hasPrev ? 1 : 0.4 }}
                >
                  Previous
                </button>
                <span style={{ padding: '6px 12px', fontSize: '13px', color: 'var(--text-secondary)' }}>
                  Page {page}
                </span>
                <button
                  className="nx-btn"
                  disabled={!hasNext}
                  onClick={() => setPage(p => p + 1)}
                  style={{ opacity: hasNext ? 1 : 0.4 }}
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ─── Main Page ───────────────────────────────────────────────────

type Tab = 'coupons' | 'redemptions';

export default function Promotions() {
  const toast = useToast();
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('coupons');
  const [modal, setModal] = useState<{ open: boolean; coupon?: Coupon }>({ open: false });
  const [toggling, setToggling] = useState<Set<string>>(new Set());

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

  const handleToggle = async (coupon: Coupon) => {
    if (toggling.has(coupon.id)) return;
    // Optimistic update
    setCoupons(prev => prev.map(c => c.id === coupon.id ? { ...c, is_active: !c.is_active } : c));
    setToggling(prev => new Set(prev).add(coupon.id));
    try {
      await api.promotions.updateCoupon(coupon.id, { is_active: !coupon.is_active });
      toast.success(`Coupon ${!coupon.is_active ? 'activated' : 'deactivated'}`);
    } catch (err: any) {
      // Rollback
      setCoupons(prev => prev.map(c => c.id === coupon.id ? { ...c, is_active: coupon.is_active } : c));
      toast.error(err?.message || 'Toggle failed');
    } finally {
      setToggling(prev => { const s = new Set(prev); s.delete(coupon.id); return s; });
    }
  };

  const active = coupons.filter(c => c.is_active).length;
  const totalUses = coupons.reduce((s, c) => s + (c.usage_count || 0), 0);
  const freeShip = coupons.filter(c => c.discount_type === 'FREE_SHIPPING').length;

  const tabStyle = (t: Tab): React.CSSProperties => ({
    padding: '7px 18px', borderRadius: '8px', fontWeight: 600, fontSize: '13px',
    border: 'none', cursor: 'pointer',
    background: tab === t ? 'var(--purple-dark)' : 'transparent',
    color: tab === t ? '#fff' : 'var(--text-muted)',
    transition: 'background 0.15s, color 0.15s',
  });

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
          <button className="nx-btn nx-btn-primary" onClick={() => setModal({ open: true })}>
            <Plus size={13} /> New Coupon
          </button>
        </div>
      </div>

      {/* KPIs */}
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

      {/* Tab Bar */}
      <div style={{
        display: 'flex', gap: '4px', background: 'var(--bg-secondary)',
        padding: '4px', borderRadius: '10px', marginBottom: '20px',
        width: 'fit-content',
      }}>
        <button style={tabStyle('coupons')} onClick={() => setTab('coupons')}>Coupons</button>
        <button style={tabStyle('redemptions')} onClick={() => setTab('redemptions')}>Redemptions</button>
      </div>

      {/* Coupons Tab */}
      {tab === 'coupons' && (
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
                <button className="nx-btn nx-btn-primary" style={{ marginTop: '14px' }} onClick={() => setModal({ open: true })}>
                  <Plus size={13} /> Create First Coupon
                </button>
              </div>
            ) : (
              <div style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {coupons.map((c) => (
                  <div key={c.id} style={{
                    padding: '14px 16px', background: 'var(--bg-secondary)', borderRadius: '12px',
                    border: '1px solid var(--border-light)', display: 'flex',
                    justifyContent: 'space-between', alignItems: 'center', gap: '12px',
                  }}>
                    {/* Left: code + meta */}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '15px', fontWeight: 700, fontFamily: 'var(--mono)', color: 'var(--purple-dark)' }}>
                          {c.code}
                        </span>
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

                    {/* Right: value + actions */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexShrink: 0 }}>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--purple-dark)', letterSpacing: '-0.5px' }}>
                          {c.discount_type === 'PERCENTAGE' && `${c.discount_value}%`}
                          {c.discount_type === 'FIXED_AMOUNT' && `₹${(c.discount_value / 100).toFixed(0)}`}
                          {c.discount_type === 'FREE_SHIPPING' && 'FREE SHIP'}
                        </div>
                      </div>

                      <ToggleSwitch
                        active={c.is_active}
                        onChange={() => handleToggle(c)}
                      />

                      <button
                        className="nx-btn"
                        onClick={() => setModal({ open: true, coupon: c })}
                        title="Edit coupon"
                        style={{ padding: '6px 10px' }}
                      >
                        <Pencil size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Redemptions Tab */}
      {tab === 'redemptions' && <RedemptionsTab />}

      {/* Modal */}
      {modal.open && (
        <CouponFormModal
          coupon={modal.coupon}
          onClose={() => setModal({ open: false })}
          onSaved={() => { setModal({ open: false }); load(); }}
        />
      )}
    </div>
  );
}
