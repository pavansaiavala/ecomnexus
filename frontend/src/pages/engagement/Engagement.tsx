import { useState, useEffect, useCallback, useRef } from 'react';
import { Loader2, Plus, Star, Mail, Zap, Gift, Users, Calendar, Target, Sparkles, Crown, Trophy, Medal, Award, Check, X, ChevronDown, ChevronUp, Clock, Send, BarChart3, Edit2, Trash2, Eye, FileText } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';
import CampaignBuilder from '../../components/engagement/CampaignBuilder';

type EngTab = 'loyalty' | 'campaigns' | 'automation' | 'referrals' | 'templates';
const TABS = [
  { id: 'loyalty' as EngTab,    label: 'Loyalty',    icon: <Star size={14} /> },
  { id: 'campaigns' as EngTab,  label: 'Campaigns',  icon: <Mail size={14} /> },
  { id: 'automation' as EngTab, label: 'Automation', icon: <Zap size={14} /> },
  { id: 'referrals' as EngTab,  label: 'Referrals',  icon: <Gift size={14} /> },
  { id: 'templates' as EngTab,  label: 'Templates',  icon: <FileText size={14} /> },
];

const cardStyle = {
  background: 'var(--card-bg)', border: '1px solid var(--card-border)',
  borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', padding: '20px',
};
const th = {
  padding: '11px 16px', textAlign: 'left' as const, fontSize: '11px',
  fontWeight: 600, textTransform: 'uppercase' as const, color: 'var(--text-muted)',
  background: 'var(--cream2)',
};
const td = { padding: '12px 16px', fontSize: '13px', borderBottom: '1px solid rgba(0,0,0,0.04)' };
const fmt = (n: any) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const btnPrimary = {
  padding: '8px 14px', background: 'var(--purple)', color: '#fff', border: 'none',
  borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
  display: 'flex', alignItems: 'center', gap: '6px',
};
const btnSecondary = {
  padding: '8px 14px', background: 'var(--card-bg)', border: '1px solid var(--card-border)',
  borderRadius: '8px', fontSize: '13px', color: 'var(--text-secondary)', cursor: 'pointer',
  display: 'flex', alignItems: 'center', gap: '6px',
};
const inp = {
  width: '100%', padding: '10px 12px', borderRadius: '8px',
  border: '1px solid var(--card-border)', fontSize: '13px', boxSizing: 'border-box' as const,
};

// ─── Tier Configuration ───────────────────────────────────────────────────────
const TIER_CONFIG = {
  BRONZE: { 
    color: '#cd7f32', 
    bgColor: 'rgba(205,127,50,0.1)',
    icon: Medal,
    multiplier: 1.0,
    label: 'Bronze'
  },
  SILVER: { 
    color: '#a8a8a8', 
    bgColor: 'rgba(168,168,168,0.1)',
    icon: Award,
    multiplier: 1.25,
    label: 'Silver'
  },
  GOLD: { 
    color: 'var(--lemon)',
    bgColor: 'rgba(245,158,11,0.1)',
    icon: Trophy,
    multiplier: 1.5,
    label: 'Gold'
  },
  PLATINUM: {
    color: '#64748b',
    bgColor: 'rgba(100,116,139,0.1)',
    icon: Crown,
    multiplier: 2.0,
    label: 'Platinum'
  },
};

type TierKey = keyof typeof TIER_CONFIG;

// ─── Modal ─────────────────────────────────────────────────────────────────────
function Modal({ title, onClose, children, width = '440px' }: { 
  title: string; 
  onClose: () => void; 
  children: React.ReactNode;
  width?: string;
}) {
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div role="dialog" aria-modal={true} style={{ background: 'var(--bg)', borderRadius: 'var(--radius)', padding: '24px', width, maxWidth: '94vw', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 700 }}>{title}</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: 'var(--text-muted)', lineHeight: 1 }}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ─── Loyalty Programs with Tier Multipliers ────────────────────────────────────
const LoyaltyTab = () => {
  const [programs, setPrograms] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editTarget, setEditTarget] = useState<any | null>(null);
  const [tierEditTarget, setTierEditTarget] = useState<{ program: any; tier: any } | null>(null);
  const [editForm, setEditForm] = useState({ name: '', points_per_currency: '', redemption_rate: '' });
  const [tierForm, setTierForm] = useState({ multiplier: '', min_points: '', benefits: '' });
  const [saving, setSaving] = useState(false);
  const [showTierModal, setShowTierModal] = useState(false);
  const { success, error: toastError } = useToast();

  useEffect(() => {
    Promise.all([
      api.engagement.listLoyaltyPrograms().catch(() => ({ results: [] })),
      api.customers.list({ page_size: 20 }).catch(() => ({ results: [] })),
    ]).then(([prog, cust]) => {
      setPrograms((prog as any).results || []);
      setCustomers((cust as any).results || []);
    }).finally(() => setLoading(false));
  }, []);

  const handleEdit = (prog: any) => {
    setEditTarget(prog);
    setEditForm({
      name: prog.name || '',
      points_per_currency: String(prog.points_per_currency || prog.earn_rate || ''),
      redemption_rate: String(prog.redemption_rate || prog.redeem_rate || ''),
    });
  };

  const handleEditTier = (program: any, tier: any) => {
    setTierEditTarget({ program, tier });
    setTierForm({
      multiplier: String(tier.multiplier || TIER_CONFIG[tier.name?.toUpperCase() as TierKey]?.multiplier || 1),
      min_points: String(tier.min_points || ''),
      benefits: tier.benefits?.join(', ') || '',
    });
    setShowTierModal(true);
  };

  const handleSave = async () => {
    if (!editTarget) return;
    setSaving(true);
    try {
      await api.engagement.updateLoyaltyProgram(editTarget.id, editForm);
      success('Program updated');
      setEditTarget(null);
      // Refresh programs
      const prog = await api.engagement.listLoyaltyPrograms();
      setPrograms((prog as any).results || []);
    } catch {
      toastError('Could not update program');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTier = async () => {
    if (!tierEditTarget) return;
    setSaving(true);
    try {
      // Update tier via loyalty program update (API may not have individual tier endpoint)
      const currentTiers = tierEditTarget.program.tiers || [];
      const updatedTiers = currentTiers.map((t: any) => 
        t.id === tierEditTarget.tier.id 
          ? { 
              ...t, 
              multiplier: Number(tierForm.multiplier),
              min_points: Number(tierForm.min_points),
              benefits: tierForm.benefits
                ? tierForm.benefits.split(',').map((b: string) => b.trim()).filter(Boolean)
                : [],
            }
          : t
      );
      await api.engagement.updateLoyaltyProgram(tierEditTarget.program.id, { tiers: updatedTiers });
      success('Tier updated');
      setShowTierModal(false);
      setTierEditTarget(null);
      const prog = await api.engagement.listLoyaltyPrograms();
      setPrograms((prog as any).results || []);
    } catch {
      toastError('Could not update tier');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: '60px' }}>
      <Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} />
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Program Cards with Tiers */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '14px' }}>
        {programs.length === 0 && (
          <div style={{ ...cardStyle, color: 'var(--text-muted)', textAlign: 'center', padding: '48px' }}>
            No loyalty programs configured
          </div>
        )}
        {programs.map(prog => (
          <div key={prog.id} style={{ ...cardStyle, borderLeft: '3px solid var(--purple)', position: 'relative' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '14px' }}>
              <div>
                <h4 style={{ fontWeight: 700, fontSize: '14px', marginBottom: '4px' }}>{prog.name}</h4>
                <span style={{
                  fontSize: '10px', fontWeight: 700, padding: '2px 8px', borderRadius: '20px',
                  background: prog.is_active ? 'rgba(34,197,94,0.1)' : 'var(--cream2)',
                  color: prog.is_active ? 'var(--green)' : 'var(--text-muted)',
                }}>
                  {prog.is_active ? 'Active' : 'Inactive'}
                </span>
              </div>
              <button onClick={() => handleEdit(prog)}
                style={{ padding: '5px 10px', background: 'var(--cream2)', border: '1px solid var(--card-border)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}>
                Edit
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '14px', fontSize: '12px' }}>
              <div style={{ padding: '8px', background: 'rgba(200,64,10,0.06)', borderRadius: '6px' }}>
                <div style={{ color: 'var(--text-muted)', marginBottom: '2px' }}>Earn Rate</div>
                <div style={{ fontWeight: 700, color: 'var(--purple)' }}>{prog.points_per_currency || prog.earn_rate || '—'} pts/₹100</div>
              </div>
              <div style={{ padding: '8px', background: 'rgba(59,130,246,0.06)', borderRadius: '6px' }}>
                <div style={{ color: 'var(--text-muted)', marginBottom: '2px' }}>Redeem Rate</div>
                <div style={{ fontWeight: 700, color: 'var(--blue)' }}>₹{prog.redemption_rate || prog.redeem_rate || '—'}/pt</div>
              </div>
            </div>

            {/* Tier Cards */}
            <div style={{ marginTop: '12px' }}>
              <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '8px', textTransform: 'uppercase' }}>Tiers & Multipliers</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {(prog.tiers || [
                  { name: 'Bronze', min_points: 0, multiplier: 1.0 },
                  { name: 'Silver', min_points: 1000, multiplier: 1.25 },
                  { name: 'Gold', min_points: 5000, multiplier: 1.5 },
                  { name: 'Platinum', min_points: 15000, multiplier: 2.0 },
                ]).map((tier: any) => {
                  const key = (tier.name || '').toUpperCase() as TierKey;
                  const config = TIER_CONFIG[key] || TIER_CONFIG.BRONZE;
                  const Icon = config.icon;
                  return (
                    <div key={tier.name} 
                      onClick={() => handleEditTier(prog, tier)}
                      style={{ 
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between', 
                        padding: '8px 10px', background: config.bgColor, borderRadius: '6px',
                        cursor: 'pointer', border: '1px solid transparent',
                        transition: 'all 0.2s',
                      }}
                      onMouseEnter={e => { e.currentTarget.style.borderColor = config.color; }}
                      onMouseLeave={e => { e.currentTarget.style.borderColor = 'transparent'; }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Icon size={14} style={{ color: config.color }} />
                        <span style={{ fontWeight: 600, color: config.color, fontSize: '12px' }}>{tier.name}</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {(tier.min_points || 0).toLocaleString('en-IN')}+ pts
                        </span>
                        <span style={{ 
                          fontSize: '10px', fontWeight: 700, padding: '2px 6px', 
                          background: config.color, color: '#fff', borderRadius: '4px' 
                        }}>
                          {tier.multiplier || config.multiplier}x
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {prog.members_count !== undefined && (
              <div style={{ marginTop: '10px', paddingTop: '8px', borderTop: '1px solid rgba(0,0,0,0.06)', fontSize: '11px', color: 'var(--text-muted)' }}>
                Members: <strong style={{ color: 'var(--text-primary)' }}>{prog.members_count.toLocaleString('en-IN')}</strong>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Top Members */}
      {customers.length > 0 && (
        <div>
          <h3 style={{ fontSize: '14px', fontWeight: 700, marginBottom: '12px' }}>Top Members by Points</h3>
          <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>{['Customer', 'Tier', 'Points Balance', 'Lifetime Points', 'Multiplier', 'Joined'].map(h => <th key={h} style={th}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {customers.map(c => {
                  const tierKey = (c.tier || 'BRONZE').toUpperCase() as TierKey;
                  const tierConfig = TIER_CONFIG[tierKey] || TIER_CONFIG.BRONZE;
                  const TierIcon = tierConfig.icon;
                  return (
                    <tr key={c.id}>
                      <td style={{ ...td, fontWeight: 600 }}>
                        <div>{c.customer_name || `${c.first_name || ''} ${c.last_name || ''}`.trim()}</div>
                        {c.phone && <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{c.phone}</div>}
                      </td>
                      <td style={td}>
                        <span style={{ 
                          display: 'inline-flex', alignItems: 'center', gap: '4px',
                          fontSize: '11px', fontWeight: 700, padding: '3px 8px', 
                          borderRadius: '20px', background: tierConfig.bgColor, color: tierConfig.color 
                        }}>
                          <TierIcon size={10} />
                          {c.tier || 'BRONZE'}
                        </span>
                      </td>
                      <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 700 }}>{(c.points_balance || 0).toLocaleString('en-IN')}</td>
                      <td style={{ ...td, fontFamily: 'var(--mono)', color: 'var(--text-secondary)' }}>{(c.lifetime_points || 0).toLocaleString('en-IN')}</td>
                      <td style={td}>
                        <span style={{ fontSize: '11px', fontWeight: 700, color: tierConfig.color }}>
                          {c.multiplier || tierConfig.multiplier}x
                        </span>
                      </td>
                      <td style={{ ...td, fontSize: '12px', color: 'var(--text-muted)' }}>
                        {c.enrolled_at ? new Date(c.enrolled_at).toLocaleDateString('en-IN') : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Program Modal */}
      {editTarget && (
        <Modal title={`Edit Program — ${editTarget.name}`} onClose={() => setEditTarget(null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Program Name</label>
              <input type="text" value={editForm.name} onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))} style={inp} />
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Points per ₹100 spent</label>
              <input type="number" value={editForm.points_per_currency} onChange={e => setEditForm(f => ({ ...f, points_per_currency: e.target.value }))} style={inp} placeholder="e.g. 10" />
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Redemption Value (₹ per point)</label>
              <input type="number" value={editForm.redemption_rate} onChange={e => setEditForm(f => ({ ...f, redemption_rate: e.target.value }))} style={inp} placeholder="e.g. 0.25" step="0.01" />
            </div>
            <button onClick={handleSave} disabled={saving}
              style={{ ...btnPrimary, justifyContent: 'center' }}>
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </Modal>
      )}

      {/* Edit Tier Modal */}
      {showTierModal && tierEditTarget && (
        <Modal title={`Edit ${tierEditTarget.tier.name} Tier`} onClose={() => setShowTierModal(false)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px', background: 'var(--cream2)', borderRadius: '8px' }}>
              {(() => {
                const key = tierEditTarget.tier.name?.toUpperCase() as TierKey;
                const config = TIER_CONFIG[key] || TIER_CONFIG.BRONZE;
                const Icon = config.icon;
                return <Icon size={24} style={{ color: config.color }} />;
              })()}
              <div>
                <div style={{ fontWeight: 600, fontSize: '14px' }}>{tierEditTarget.tier.name}</div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Configure tier benefits</div>
              </div>
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Points Multiplier</label>
              <input type="number" step="0.25" value={tierForm.multiplier} onChange={e => setTierForm(f => ({ ...f, multiplier: e.target.value }))} style={inp} placeholder="e.g. 1.5" />
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>Points earned = Base rate × Multiplier</p>
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Minimum Points Required</label>
              <input type="number" value={tierForm.min_points} onChange={e => setTierForm(f => ({ ...f, min_points: e.target.value }))} style={inp} placeholder="e.g. 5000" />
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Benefits (comma-separated)</label>
              <input type="text" value={tierForm.benefits} onChange={e => setTierForm(f => ({ ...f, benefits: e.target.value }))} style={inp} placeholder="e.g. Free shipping, Early access" />
            </div>
            <button onClick={handleSaveTier} disabled={saving}
              style={{ ...btnPrimary, justifyContent: 'center' }}>
              {saving ? 'Saving...' : 'Save Tier Changes'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
};

// ─── Campaign Builder with Segments ───────────────────────────────────────────
const SEGMENT_TYPES = [
  { id: 'all_customers', label: 'All Customers', icon: Users, description: 'Every customer in your database' },
  { id: 'vip_customers', label: 'VIP Customers', icon: Crown, description: 'High-value customers (top 10%)' },
  { id: 'at_risk', label: 'At Risk', icon: Target, description: 'Customers with declining engagement' },
  { id: 'new_customers', label: 'New Customers', icon: Sparkles, description: 'First purchase within 30 days' },
  { id: 'inactive', label: 'Inactive (90d)', icon: Clock, description: 'No purchase in last 90 days' },
  { id: 'high_ltv', label: 'High LTV', icon: BarChart3, description: 'Lifetime value > ₹50,000' },
  { id: 'abandoned_cart', label: 'Abandoned Cart', icon: ShoppingCartIcon, description: 'Items in cart, no checkout' },
];

function ShoppingCartIcon(props: any) {
  return (
    <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="9" cy="21" r="1"/>
      <circle cx="20" cy="21" r="1"/>
      <path d="m1 1 4 4h16l-2 10H7L1 1z"/>
    </svg>
  );
}

const CHANNELS = [
  { id: 'EMAIL', label: 'Email', color: 'var(--blue)', icon: Mail },
  { id: 'SMS', label: 'SMS', color: '#14b8a6', icon: Send },
  { id: 'WHATSAPP', label: 'WhatsApp', color: 'var(--green)', icon: MessageIcon },
  { id: 'PUSH', label: 'Push Notification', color: 'var(--purple)', icon: BellIcon },
];

function MessageIcon(props: any) {
  return (
    <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>
    </svg>
  );
}

function BellIcon(props: any) {
  return (
    <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/>
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>
    </svg>
  );
}

// ─── Campaign Analytics Panel ─────────────────────────────────────────────────
function CampaignAnalyticsPanel({ campaignId }: { campaignId: string }) {
  const [analytics, setAnalytics] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    (api.engagement as any).getCampaignAnalytics(campaignId)
      .then((d: any) => setAnalytics(d))
      .catch(() => setAnalytics(null))
      .finally(() => setLoading(false));
  }, [campaignId]);

  if (loading) return (
    <div style={{ padding: '24px', display: 'flex', justifyContent: 'center' }}>
      <Loader2 size={18} className="animate-spin" style={{ color: 'var(--purple)' }} />
    </div>
  );

  if (!analytics) return (
    <div style={{ padding: '16px 20px', color: 'var(--text-muted)', fontSize: '13px' }}>
      Analytics not available for this campaign.
    </div>
  );

  const sent = analytics.sent || 0;
  const delivered = analytics.delivered || 0;
  const opened = analytics.opened || 0;
  const clicked = analytics.clicked || 0;
  const converted = analytics.converted || 0;
  const pct = (n: number) => sent > 0 ? Math.round((n / sent) * 100) : 0;

  const stages = [
    { label: 'Sent',      count: sent,      pct: 100,         color: 'var(--blue)' },
    { label: 'Delivered', count: delivered,  pct: pct(delivered), color: '#14b8a6' },
    { label: 'Opened',    count: opened,     pct: pct(opened),    color: 'var(--purple)' },
    { label: 'Clicked',   count: clicked,    pct: pct(clicked),   color: 'var(--purple)' },
    { label: 'Converted', count: converted,  pct: pct(converted), color: 'var(--green)' },
  ];

  const openRate = sent > 0 ? ((opened / sent) * 100).toFixed(1) : '0.0';
  const clickRate = sent > 0 ? ((clicked / sent) * 100).toFixed(1) : '0.0';
  const convRate = sent > 0 ? ((converted / sent) * 100).toFixed(1) : '0.0';
  const revenue = analytics.revenue_attributed_paise != null
    ? `₹${(analytics.revenue_attributed_paise / 100).toLocaleString('en-IN')}`
    : '—';

  return (
    <div style={{ padding: '16px 20px', background: 'rgba(0,0,0,0.015)', borderTop: '1px solid rgba(0,0,0,0.06)' }}>
      <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '14px', letterSpacing: '0.05em' }}>
        Campaign Analytics Funnel
      </div>

      {/* Funnel bars */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '9px', marginBottom: '16px' }}>
        {stages.map(s => (
          <div key={s.label}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px', fontSize: '12px' }}>
              <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{s.label}</span>
              <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--mono)' }}>
                {s.count.toLocaleString('en-IN')} ({s.pct}%)
              </span>
            </div>
            <div style={{ height: '8px', borderRadius: '4px', background: 'rgba(0,0,0,0.07)', overflow: 'hidden' }}>
              <div style={{
                height: '100%', borderRadius: '4px',
                width: `${s.pct}%`,
                background: s.color,
                transition: 'width 0.5s ease',
              }} />
            </div>
          </div>
        ))}
      </div>

      {/* Rate summary + revenue */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}>
        {[
          { label: 'Open Rate',       value: `${openRate}%`,  color: 'var(--purple)' },
          { label: 'Click Rate',      value: `${clickRate}%`, color: 'var(--purple)' },
          { label: 'Conversion Rate', value: `${convRate}%`,  color: 'var(--green)' },
          { label: 'Revenue Attributed', value: revenue,      color: 'var(--blue)' },
        ].map(m => (
          <div key={m.label} style={{ padding: '10px', background: 'var(--card-bg)', borderRadius: '8px', border: '1px solid var(--card-border)', textAlign: 'center' }}>
            <div style={{ fontSize: '15px', fontWeight: 700, color: m.color, fontFamily: 'var(--mono)' }}>{m.value}</div>
            <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px', fontWeight: 600 }}>{m.label}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

const CampaignsTab = () => {
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [scheduleTarget, setScheduleTarget] = useState<any | null>(null);
  const [scheduledAt, setScheduledAt] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { success, error: toastError } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    api.engagement.listCampaigns()
      .then(d => setCampaigns((d as any).results || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleSchedule = async () => {
    if (!scheduleTarget || !scheduledAt) return;
    setSaving(true);
    try {
      await api.engagement.scheduleCampaign(scheduleTarget.id, scheduledAt);
      success('Campaign scheduled');
      setScheduleTarget(null);
      load();
    } catch { toastError('Could not schedule campaign'); }
    finally { setSaving(false); }
  };

  const handlePause = async (id: string) => {
    try { await api.engagement.pauseCampaign(id); success('Campaign paused'); load(); }
    catch { toastError('Could not pause campaign'); }
  };

  const statusCfg: Record<string, { bg: string; color: string; pulse?: boolean }> = {
    DRAFT: { bg: 'var(--cream2)', color: 'var(--text-muted)' },
    SCHEDULED: { bg: 'rgba(59,130,246,0.1)', color: 'var(--blue)' },
    RUNNING: { bg: 'rgba(34,197,94,0.1)', color: 'var(--green)', pulse: true },
    PAUSED: { bg: 'rgba(245,158,11,0.1)', color: 'var(--amber)' },
    COMPLETED: { bg: 'rgba(34,197,94,0.08)', color: 'var(--green)' },
  };

  const typeCfg: Record<string, { bg: string; color: string }> = {
    EMAIL: { bg: 'rgba(59,130,246,0.1)', color: 'var(--blue)' },
    SMS: { bg: 'rgba(20,184,166,0.1)', color: '#14b8a6' },
    WHATSAPP: { bg: 'rgba(34,197,94,0.1)', color: 'var(--green)' },
    PUSH: { bg: 'rgba(200,64,10,0.1)', color: 'var(--purple)' },
  };

  const rate = (n: number, d: number) => d > 0 ? `${((n / d) * 100).toFixed(1)}%` : '—';

  const COL_COUNT = 10;

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '14px' }}>
        <button onClick={() => setShowCreate(true)} style={btnPrimary}>
          <Plus size={14} /> Create Campaign
        </button>
      </div>

      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>{['', 'Name', 'Type', 'Status', 'Segment', 'Audience', 'Sent', 'Open Rate', 'Click Rate', 'Action'].map(h => <th key={h} style={th}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={COL_COUNT} style={{ textAlign: 'center', padding: '48px' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} /></td></tr>}
            {!loading && campaigns.length === 0 && <tr><td colSpan={COL_COUNT} style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>No campaigns yet. Create your first campaign.</td></tr>}
            {!loading && campaigns.map(c => {
              const sCfg = statusCfg[c.status] || statusCfg.DRAFT;
              const tCfg = typeCfg[c.type] || typeCfg.EMAIL;
              const segmentLabel = SEGMENT_TYPES.find(s => s.id === c.segment)?.label || c.segment || 'All Customers';
              const isExpanded = expandedId === c.id;
              return (
                <>
                  <tr key={c.id} style={{ background: isExpanded ? 'rgba(200,64,10,0.02)' : undefined }}>
                    <td style={{ ...td, width: '36px', paddingRight: 0 }}>
                      <button
                        onClick={() => setExpandedId(isExpanded ? null : c.id)}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', padding: '2px' }}
                        title={isExpanded ? 'Collapse analytics' : 'Expand analytics'}
                      >
                        {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>
                    </td>
                    <td style={{ ...td, fontWeight: 600 }}>{c.name}</td>
                    <td style={td}><span style={{ fontSize: '10px', fontWeight: 700, padding: '3px 7px', borderRadius: '20px', background: tCfg.bg, color: tCfg.color }}>{c.type}</span></td>
                    <td style={td}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '20px', background: sCfg.bg, color: sCfg.color }}>
                        {sCfg.pulse && <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: 'var(--green)', display: 'inline-block' }} />}
                        {c.status}
                      </span>
                    </td>
                    <td style={{ ...td, fontSize: '12px', color: 'var(--text-secondary)' }}>{segmentLabel}</td>
                    <td style={{ ...td, color: 'var(--text-secondary)' }}>{c.audience_size?.toLocaleString('en-IN') || '—'}</td>
                    <td style={{ ...td, fontFamily: 'var(--mono)' }}>{(c.sent_count || 0).toLocaleString('en-IN')}</td>
                    <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 600 }}>{rate(c.opened_count || 0, c.sent_count || 0)}</td>
                    <td style={{ ...td, fontFamily: 'var(--mono)' }}>{rate(c.clicked_count || 0, c.sent_count || 0)}</td>
                    <td style={td}>
                      {c.status === 'DRAFT' && (
                        <button onClick={() => { setScheduleTarget(c); setScheduledAt(''); }}
                          style={{ padding: '5px 10px', background: 'rgba(59,130,246,0.1)', color: 'var(--blue)', border: '1px solid rgba(59,130,246,0.2)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}>
                          Schedule
                        </button>
                      )}
                      {c.status === 'RUNNING' && (
                        <button onClick={() => handlePause(c.id)}
                          style={{ padding: '5px 10px', background: 'rgba(245,158,11,0.1)', color: 'var(--amber)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}>
                          Pause
                        </button>
                      )}
                    </td>
                  </tr>
                  {isExpanded && (
                    <tr key={`${c.id}-analytics`}>
                      <td colSpan={COL_COUNT} style={{ padding: 0, border: 'none' }}>
                        <CampaignAnalyticsPanel campaignId={c.id} />
                      </td>
                    </tr>
                  )}
                </>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Schedule Modal */}
      {scheduleTarget && (
        <Modal title={`Schedule — ${scheduleTarget.name}`} onClose={() => setScheduleTarget(null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Schedule Date & Time</label>
              <input type="datetime-local" value={scheduledAt} onChange={e => setScheduledAt(e.target.value)}
                style={{ ...inp }} />
            </div>
            <button onClick={handleSchedule} disabled={!scheduledAt || saving}
              style={{ ...btnPrimary, justifyContent: 'center', opacity: scheduledAt ? 1 : 0.5 }}>
              {saving ? 'Scheduling...' : 'Confirm Schedule'}
            </button>
          </div>
        </Modal>
      )}

      {/* Campaign Builder — full 3-step wizard */}
      {showCreate && (
        <CampaignBuilder
          onClose={() => { setShowCreate(false); }}
          onCreated={load}
        />
      )}
    </>
  );
};

// ─── Automation Flows ─────────────────────────────────────────────────────────
const AutomationTab = () => {
  const [flows, setFlows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({ name: '', trigger: '', description: '' });
  const [saving, setSaving] = useState(false);
  const { error: toastError, success } = useToast();

  useEffect(() => {
    api.engagement.listAutomationFlows()
      .then(d => setFlows((d as any).results || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleToggle = async (id: string, currentActive: boolean) => {
    setFlows(prev => prev.map(f => f.id === id ? { ...f, is_active: !currentActive } : f));
    try {
      await api.engagement.toggleAutomationFlow(id, true);
    } catch {
      setFlows(prev => prev.map(f => f.id === id ? { ...f, is_active: currentActive } : f));
      toastError('Toggle failed');
    }
  };

  const handleCreate = async () => {
    if (!createForm.name || !createForm.trigger) return;
    setSaving(true);
    try {
      await api.engagement.createAutomationFlow(createForm);
      success('Flow created');
      setShowCreate(false);
      setCreateForm({ name: '', trigger: '', description: '' });
      const d = await api.engagement.listAutomationFlows();
      setFlows((d as any).results || []);
    } catch {
      toastError('Could not create flow');
    } finally {
      setSaving(false);
    }
  };

  const triggerOptions = [
    { value: 'order_delivered', label: 'Order Delivered', description: 'Trigger when an order is marked delivered' },
    { value: 'cart_abandoned', label: 'Cart Abandoned', description: 'Customer left items in cart for 1+ hours' },
    { value: 'customer_at_risk', label: 'Customer at Risk', description: 'No purchase in 60+ days' },
    { value: 'win_back', label: 'Win-Back (90d inactive)', description: 'Re-engage lapsed customers' },
    { value: 'first_purchase', label: 'First Purchase', description: 'Welcome new customers' },
    { value: 'birthday', label: 'Birthday', description: 'Send birthday wishes and offers' },
    { value: 'tier_upgrade', label: 'Tier Upgrade', description: 'Customer moved to higher tier' },
  ];

  const triggerLabel = Object.fromEntries(triggerOptions.map(o => [o.value, o.label]));

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '14px' }}>
        <button onClick={() => setShowCreate(true)} style={btnPrimary}>
          <Plus size={14} /> Add Flow
        </button>
      </div>

      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>{['Flow Name', 'Trigger Event', 'Description', 'Enrolled', 'Completed', 'Last Triggered', 'Active'].map(h => (
              <th key={h} style={{ ...th, textAlign: h === 'Active' ? 'center' : 'left' }}>{h}</th>
            ))}</tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={7} style={{ textAlign: 'center', padding: '48px' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} /></td></tr>}
            {!loading && flows.length === 0 && <tr><td colSpan={7} style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>No automation flows configured</td></tr>}
            {!loading && flows.map(flow => (
              <tr key={flow.id}>
                <td style={{ ...td, fontWeight: 600 }}>{flow.name}</td>
                <td style={td}>
                  <span style={{ fontSize: '11px', padding: '3px 8px', background: 'rgba(59,130,246,0.08)', color: 'var(--blue)', borderRadius: '20px', fontWeight: 600 }}>
                    {triggerLabel[flow.trigger] || flow.trigger || '—'}
                  </span>
                </td>
                <td style={{ ...td, fontSize: '12px', color: 'var(--text-secondary)', maxWidth: '200px' }}>
                  <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{flow.description || '—'}</div>
                </td>
                <td style={{ ...td, fontFamily: 'var(--mono)' }}>{(flow.enrolled_count || 0).toLocaleString('en-IN')}</td>
                <td style={{ ...td, fontFamily: 'var(--mono)' }}>{(flow.completed_count || 0).toLocaleString('en-IN')}</td>
                <td style={{ ...td, fontSize: '12px', color: 'var(--text-secondary)' }}>
                  {flow.last_triggered_at ? new Date(flow.last_triggered_at).toLocaleDateString('en-IN') : '—'}
                </td>
                <td style={{ ...td, textAlign: 'center' }}>
                  <label style={{ position: 'relative', display: 'inline-block', width: '36px', height: '20px', cursor: 'pointer' }}>
                    <input type="checkbox" checked={flow.is_active} onChange={() => handleToggle(flow.id, flow.is_active)} style={{ opacity: 0, width: 0, height: 0, position: 'absolute' }} />
                    <span style={{ position: 'absolute', inset: 0, borderRadius: '10px', transition: 'background 0.2s', background: flow.is_active ? 'var(--green)' : 'var(--cream3, #d1d5db)' }}>
                      <span style={{ position: 'absolute', top: '2px', left: flow.is_active ? '18px' : '2px', width: '16px', height: '16px', borderRadius: '50%', background: 'var(--bg)', boxShadow: '0 1px 3px rgba(0,0,0,0.2)', transition: 'left 0.2s' }} />
                    </span>
                  </label>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showCreate && (
        <Modal title="Add Automation Flow" onClose={() => setShowCreate(false)} width="480px">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Flow Name *</label>
              <input type="text" value={createForm.name} onChange={e => setCreateForm(f => ({ ...f, name: e.target.value }))} style={inp} placeholder="Post-purchase review request" />
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '8px' }}>Trigger Event *</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {triggerOptions.map(opt => (
                  <button
                    key={opt.value}
                    onClick={() => setCreateForm(f => ({ ...f, trigger: opt.value }))}
                    style={{
                      display: 'flex', flexDirection: 'column', alignItems: 'flex-start',
                      padding: '10px 12px', borderRadius: '8px', border: `2px solid ${createForm.trigger === opt.value ? 'var(--purple)' : 'var(--card-border)'}`,
                      background: createForm.trigger === opt.value ? 'rgba(200,64,10,0.05)' : 'var(--card-bg)',
                      cursor: 'pointer', textAlign: 'left',
                    }}
                  >
                    <span style={{ fontWeight: 600, fontSize: '13px' }}>{opt.label}</span>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{opt.description}</span>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Description</label>
              <textarea value={createForm.description} onChange={e => setCreateForm(f => ({ ...f, description: e.target.value }))} rows={2} style={{ ...inp, resize: 'none' }} placeholder="What does this flow do?" />
            </div>
            <button onClick={handleCreate} disabled={!createForm.name || !createForm.trigger || saving}
              style={{ ...btnPrimary, justifyContent: 'center', opacity: (!createForm.name || !createForm.trigger) ? 0.5 : 1 }}>
              {saving ? 'Creating...' : 'Create Flow'}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
};

// ─── Referrals ────────────────────────────────────────────────────────────────
const ReferralsTab = () => {
  const [codes, setCodes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({ 
    discount_percent: '', 
    expires_at: '', 
    max_uses: '',
    referrer_reward: '',
    referred_reward: '',
  });
  const [saving, setSaving] = useState(false);
  const { success, error: toastError } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    api.engagement.listReferralCodes()
      .then(d => setCodes((d as any).results || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleCreate = async () => {
    if (!createForm.discount_percent) return;
    setSaving(true);
    try {
      await api.engagement.createReferralCode({ 
        discount_percent: Number(createForm.discount_percent), 
        max_uses: createForm.max_uses ? Number(createForm.max_uses) : undefined,
        expires_at: createForm.expires_at || undefined,
        referrer_reward: createForm.referrer_reward ? Number(createForm.referrer_reward) : undefined,
        referred_reward: createForm.referred_reward ? Number(createForm.referred_reward) : undefined,
      });
      success('Referral code generated');
      setShowCreate(false);
      setCreateForm({ discount_percent: '', expires_at: '', max_uses: '', referrer_reward: '', referred_reward: '' });
      load();
    } catch {
      toastError('Could not generate code');
    } finally {
      setSaving(false);
    }
  };

  const isExpired = (d: string) => d && new Date(d) < new Date();

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '14px' }}>
        <button onClick={() => setShowCreate(true)} style={btnPrimary}>
          <Plus size={14} /> Generate Code
        </button>
      </div>

      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>{['Code', 'Discount %', 'Usage Count', 'Expires At', 'Referrer Reward', 'Referred Reward', 'Status'].map(h => <th key={h} style={th}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={7} style={{ textAlign: 'center', padding: '48px' }}><Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} /></td></tr>}
            {!loading && codes.length === 0 && <tr><td colSpan={7} style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>No referral codes yet</td></tr>}
            {!loading && codes.map(r => {
              const expired = isExpired(r.expires_at);
              const exhausted = r.max_uses && (r.usage_count || r.uses_count || 0) >= r.max_uses;
              return (
                <tr key={r.id}>
                  <td style={td}>
                    <span style={{ fontFamily: 'var(--mono)', fontSize: '13px', fontWeight: 700, letterSpacing: '0.05em', background: 'var(--cream2)', padding: '3px 8px', borderRadius: '6px' }}>
                      {r.code}
                    </span>
                  </td>
                  <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--purple)' }}>
                    {r.discount_percent ?? '—'}%
                  </td>
                  <td style={{ ...td, textAlign: 'center', fontFamily: 'var(--mono)', fontWeight: 600 }}>
                    {(r.usage_count || r.uses_count || 0)}{r.max_uses ? ` / ${r.max_uses}` : ''}
                  </td>
                  <td style={td}>
                    {r.expires_at ? (
                      <span style={{ fontSize: '12px', color: expired ? 'var(--red)' : 'var(--text-secondary)', fontWeight: expired ? 700 : 400 }}>
                        {new Date(r.expires_at).toLocaleDateString('en-IN')}
                        {expired && <span style={{ marginLeft: '6px', fontSize: '9px', fontWeight: 700, padding: '1px 5px', borderRadius: '4px', background: 'rgba(239,68,68,0.1)', color: 'var(--red)' }}>EXPIRED</span>}
                      </span>
                    ) : '—'}
                  </td>
                  <td style={{ ...td, fontFamily: 'var(--mono)' }}>{fmt(r.referrer_reward)}</td>
                  <td style={{ ...td, fontFamily: 'var(--mono)' }}>{fmt(r.referred_reward)}</td>
                  <td style={td}>
                    <span style={{ 
                      fontSize: '10px', fontWeight: 700, padding: '2px 8px', borderRadius: '20px',
                      background: expired || exhausted ? 'rgba(239,68,68,0.1)' : 'rgba(34,197,94,0.1)',
                      color: expired || exhausted ? 'var(--red)' : 'var(--green)'
                    }}>
                      {expired ? 'Expired' : exhausted ? 'Exhausted' : 'Active'}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {showCreate && (
        <Modal title="Generate Referral Code" onClose={() => setShowCreate(false)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Discount % *</label>
              <input type="number" value={createForm.discount_percent} onChange={e => setCreateForm(f => ({ ...f, discount_percent: e.target.value }))} style={inp} placeholder="e.g. 10" min="1" max="100" />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Referrer Reward (₹)</label>
                <input type="number" value={createForm.referrer_reward} onChange={e => setCreateForm(f => ({ ...f, referrer_reward: e.target.value }))} style={inp} placeholder="e.g. 100" />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Referred Reward (₹)</label>
                <input type="number" value={createForm.referred_reward} onChange={e => setCreateForm(f => ({ ...f, referred_reward: e.target.value }))} style={inp} placeholder="e.g. 50" />
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Expiry Date</label>
                <input type="date" value={createForm.expires_at} onChange={e => setCreateForm(f => ({ ...f, expires_at: e.target.value }))} style={inp} />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Max Uses (blank = unlimited)</label>
                <input type="number" value={createForm.max_uses} onChange={e => setCreateForm(f => ({ ...f, max_uses: e.target.value }))} style={inp} placeholder="Unlimited" min="1" />
              </div>
            </div>
            <button onClick={handleCreate} disabled={!createForm.discount_percent || saving}
              style={{ ...btnPrimary, justifyContent: 'center', opacity: createForm.discount_percent ? 1 : 0.5 }}>
              {saving ? 'Generating...' : 'Generate Code'}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
};

// ─── Templates Tab ────────────────────────────────────────────────────────────
const CHANNEL_OPTS = ['EMAIL', 'SMS', 'PUSH'] as const;
type TplChannel = typeof CHANNEL_OPTS[number];

const TEMPLATE_VARS = ['{{ customer_name }}', '{{ order_number }}', '{{ tracking_number }}'];

interface TemplateFormState {
  name: string;
  channel: TplChannel;
  subject: string;
  body: string;
}

function TemplateFormModal({
  initial,
  onClose,
  onSaved,
}: {
  initial?: any;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<TemplateFormState>({
    name: initial?.name || '',
    channel: initial?.channel || 'EMAIL',
    subject: initial?.subject || '',
    body: initial?.body || '',
  });
  const [saving, setSaving] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const { success, error: toastError } = useToast();

  const setField = <K extends keyof TemplateFormState>(k: K, v: TemplateFormState[K]) =>
    setForm(f => ({ ...f, [k]: v }));

  const insertVar = (variable: string) => {
    const ta = bodyRef.current;
    if (!ta) return;
    ta.focus();
    const start = ta.selectionStart ?? ta.value.length;
    const end = ta.selectionEnd ?? ta.value.length;
    const newVal = ta.value.slice(0, start) + variable + ta.value.slice(end);
    setField('body', newVal);
    // restore cursor after inserted text
    requestAnimationFrame(() => {
      ta.selectionStart = ta.selectionEnd = start + variable.length;
    });
  };

  const handleSave = async () => {
    if (!form.name || !form.body) return;
    setSaving(true);
    try {
      const payload: any = {
        name: form.name,
        channel: form.channel,
        body: form.body,
      };
      if (form.channel === 'EMAIL') payload.subject = form.subject;
      if (initial?.id) {
        await (api.engagement as any).updateTemplate(initial.id, payload);
        success('Template updated');
      } else {
        await (api.engagement as any).createTemplate(payload);
        success('Template created');
      }
      onSaved();
      onClose();
    } catch {
      toastError('Could not save template');
    } finally {
      setSaving(false);
    }
  };

  const channelBadgeColor: Record<TplChannel, string> = {
    EMAIL: 'var(--blue)',
    SMS: '#14b8a6',
    PUSH: 'var(--purple)',
  };

  return (
    <Modal
      title={initial ? `Edit Template — ${initial.name}` : 'New Template'}
      onClose={onClose}
      width="540px"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {/* Name */}
        <div>
          <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Template Name *</label>
          <input type="text" value={form.name} onChange={e => setField('name', e.target.value)} style={inp} placeholder="e.g. Welcome Email" />
        </div>

        {/* Channel */}
        <div>
          <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '8px' }}>Channel</label>
          <div style={{ display: 'flex', gap: '8px' }}>
            {CHANNEL_OPTS.map(ch => (
              <button
                key={ch}
                onClick={() => setField('channel', ch)}
                style={{
                  flex: 1, padding: '8px', borderRadius: '8px', cursor: 'pointer',
                  border: `2px solid ${form.channel === ch ? channelBadgeColor[ch] : 'var(--card-border)'}`,
                  background: form.channel === ch ? `${channelBadgeColor[ch]}14` : 'var(--card-bg)',
                  fontWeight: 700, fontSize: '12px',
                  color: form.channel === ch ? channelBadgeColor[ch] : 'var(--text-secondary)',
                }}
              >
                {ch}
              </button>
            ))}
          </div>
        </div>

        {/* Subject — email only */}
        {form.channel === 'EMAIL' && (
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Subject</label>
            <input type="text" value={form.subject} onChange={e => setField('subject', e.target.value)} style={inp} placeholder="Your order has been shipped!" />
          </div>
        )}

        {/* Body */}
        <div>
          <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>
            {form.channel === 'EMAIL' ? 'HTML Body' : 'Body (plain text)'}
          </label>
          {/* Variable chips */}
          <div style={{ display: 'flex', gap: '6px', marginBottom: '8px', flexWrap: 'wrap' }}>
            {TEMPLATE_VARS.map(v => (
              <button
                key={v}
                onClick={() => insertVar(v)}
                style={{
                  padding: '3px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: 600, cursor: 'pointer',
                  background: 'rgba(59,130,246,0.1)', color: 'var(--blue)',
                  border: '1px solid rgba(59,130,246,0.2)',
                }}
                title={`Insert ${v}`}
              >
                {v}
              </button>
            ))}
          </div>
          <textarea
            ref={bodyRef}
            value={form.body}
            onChange={e => setField('body', e.target.value)}
            rows={6}
            style={{ ...inp, resize: 'vertical', fontFamily: form.channel === 'EMAIL' ? 'var(--mono)' : 'inherit', fontSize: '12px' }}
            placeholder={form.channel === 'EMAIL' ? '<p>Hello {{ customer_name }},</p>' : 'Hello {{ customer_name }}, your order {{ order_number }} has been shipped!'}
          />
        </div>

        {/* Preview toggle */}
        {form.channel === 'EMAIL' && form.body && (
          <div>
            <button
              onClick={() => setShowPreview(p => !p)}
              style={{ ...btnSecondary, fontSize: '12px', padding: '6px 12px' }}
            >
              <Eye size={13} /> {showPreview ? 'Hide Preview' : 'Show Preview'}
            </button>
            {showPreview && (
              <div
                style={{ marginTop: '10px', padding: '14px', border: '1px solid var(--card-border)', borderRadius: '8px', background: 'var(--bg)', fontSize: '13px', lineHeight: 1.6, maxHeight: '200px', overflowY: 'auto' }}
                dangerouslySetInnerHTML={{ __html: form.body }}
              />
            )}
          </div>
        )}

        {/* Actions */}
        <div style={{ display: 'flex', gap: '8px', paddingTop: '4px' }}>
          <button onClick={onClose} style={{ ...btnSecondary, flex: 1, justifyContent: 'center' }}>Cancel</button>
          <button
            onClick={handleSave}
            disabled={saving || !form.name || !form.body}
            style={{ ...btnPrimary, flex: 1, justifyContent: 'center', opacity: !form.name || !form.body ? 0.5 : 1 }}
          >
            {saving ? 'Saving...' : initial ? 'Update Template' : 'Create Template'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

const TemplatesTab = () => {
  const [templates, setTemplates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editTarget, setEditTarget] = useState<any | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { success, error: toastError } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    (api.engagement as any).listTemplates()
      .then((d: any) => setTemplates(d.results || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await (api.engagement as any).deleteTemplate(deleteTarget.id);
      success('Template deleted');
      setDeleteTarget(null);
      load();
    } catch {
      toastError('Could not delete template');
    } finally {
      setDeleting(false);
    }
  };

  const channelStyle: Record<string, { bg: string; color: string }> = {
    EMAIL: { bg: 'rgba(59,130,246,0.1)', color: 'var(--blue)' },
    SMS:   { bg: 'rgba(20,184,166,0.1)', color: '#14b8a6' },
    PUSH:  { bg: 'rgba(200,64,10,0.1)', color: 'var(--purple)' },
  };

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '14px' }}>
        <button onClick={() => { setEditTarget(null); setShowForm(true); }} style={btnPrimary}>
          <Plus size={14} /> New Template
        </button>
      </div>

      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>{['Name', 'Channel', 'Subject', 'Created', 'Actions'].map(h => <th key={h} style={th}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {loading && (
              <tr><td colSpan={5} style={{ textAlign: 'center', padding: '48px' }}>
                <Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} />
              </td></tr>
            )}
            {!loading && templates.length === 0 && (
              <tr><td colSpan={5} style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>
                No templates yet. Create your first template.
              </td></tr>
            )}
            {!loading && templates.map(t => {
              const cStyle = channelStyle[t.channel] || channelStyle.EMAIL;
              return (
                <tr key={t.id}>
                  <td style={{ ...td, fontWeight: 600 }}>{t.name}</td>
                  <td style={td}>
                    <span style={{ fontSize: '10px', fontWeight: 700, padding: '3px 8px', borderRadius: '20px', background: cStyle.bg, color: cStyle.color }}>
                      {t.channel}
                    </span>
                  </td>
                  <td style={{ ...td, fontSize: '12px', color: 'var(--text-secondary)', maxWidth: '200px' }}>
                    <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {t.channel === 'EMAIL' ? (t.subject || '—') : '—'}
                    </div>
                  </td>
                  <td style={{ ...td, fontSize: '12px', color: 'var(--text-muted)' }}>
                    {t.created_at ? new Date(t.created_at).toLocaleDateString('en-IN') : '—'}
                  </td>
                  <td style={td}>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        onClick={() => { setEditTarget(t); setShowForm(true); }}
                        style={{ padding: '5px 10px', background: 'var(--cream2)', border: '1px solid var(--card-border)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                      >
                        <Edit2 size={11} /> Edit
                      </button>
                      <button
                        onClick={() => setDeleteTarget(t)}
                        style={{ padding: '5px 10px', background: 'rgba(239,68,68,0.07)', border: '1px solid rgba(239,68,68,0.15)', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer', color: 'var(--red)', display: 'flex', alignItems: 'center', gap: '4px' }}
                      >
                        <Trash2 size={11} /> Delete
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Template form modal */}
      {showForm && (
        <TemplateFormModal
          initial={editTarget}
          onClose={() => { setShowForm(false); setEditTarget(null); }}
          onSaved={load}
        />
      )}

      {/* Delete confirmation */}
      {deleteTarget && (
        <Modal title="Delete Template" onClose={() => setDeleteTarget(null)}>
          <p style={{ fontSize: '14px', color: 'var(--text-secondary)', marginBottom: '20px' }}>
            Are you sure you want to delete <strong>{deleteTarget.name}</strong>? This cannot be undone.
          </p>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={() => setDeleteTarget(null)} style={{ ...btnSecondary, flex: 1, justifyContent: 'center' }}>Cancel</button>
            <button
              onClick={handleDelete}
              disabled={deleting}
              style={{ flex: 1, padding: '8px 14px', background: 'var(--red, #ef4444)', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', justifyContent: 'center', display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <Trash2 size={13} /> {deleting ? 'Deleting...' : 'Delete'}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
};

// ─── Main ──────────────────────────────────────────────────────────────────────
export default function Engagement() {
  const [activeTab, setActiveTab] = useState<EngTab>('loyalty');

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'flex', gap: '4px', background: 'var(--card-bg)', borderRadius: '10px', padding: '4px', width: 'fit-content', boxShadow: 'var(--shadow)' }}>
        {TABS.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)} style={{
            display: 'flex', alignItems: 'center', gap: '6px',
            padding: '10px 18px', borderRadius: '8px', border: 'none', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
            background: activeTab === tab.id ? 'var(--purple)' : 'transparent',
            color: activeTab === tab.id ? '#fff' : 'var(--text-secondary)',
          }}>
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>
      {activeTab === 'loyalty' && <LoyaltyTab />}
      {activeTab === 'campaigns' && <CampaignsTab />}
      {activeTab === 'automation' && <AutomationTab />}
      {activeTab === 'referrals' && <ReferralsTab />}
      {activeTab === 'templates' && <TemplatesTab />}
    </div>
  );
}
