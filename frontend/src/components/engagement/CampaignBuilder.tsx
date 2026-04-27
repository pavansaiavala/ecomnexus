import { useState, useEffect, useCallback } from 'react';
import {
  Loader2, Users, Crown, Clock, BarChart3, Target, Sparkles,
  Mail, Send, Check, Calendar, Eye, FileText,
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

// ─── Types ─────────────────────────────────────────────────────────────────────

type Channel = 'EMAIL' | 'SMS' | 'WHATSAPP' | 'PUSH';
type SegmentId =
  | 'all_customers'
  | 'by_tier'
  | 'by_last_order'
  | 'by_total_spend'
  | 'by_location'
  | 'churn_risk'
  | 'new_customers';

interface SegmentParams {
  tier?: string;
  operator?: string;
  date?: string;
  amount?: string;
  state?: string;
  pincode?: string;
  threshold?: string;
  days?: string;
}

interface CampaignBuilderProps {
  onClose: () => void;
  onCreated: () => void;
}

// ─── Constants ─────────────────────────────────────────────────────────────────

const CHANNELS: { id: Channel; label: string; color: string; description: string }[] = [
  { id: 'EMAIL',    label: 'Email',             color: 'var(--blue)',   description: 'Rich HTML emails' },
  { id: 'SMS',      label: 'SMS',               color: '#14b8a6',       description: 'Short text messages' },
  { id: 'WHATSAPP', label: 'WhatsApp',          color: 'var(--green)',  description: 'WhatsApp messages' },
  { id: 'PUSH',     label: 'Push Notification', color: 'var(--purple)', description: 'App push alerts' },
];

const LOYALTY_TIERS = ['BRONZE', 'SILVER', 'GOLD', 'PLATINUM'];

interface SegmentDef {
  id: SegmentId;
  label: string;
  description: string;
  icon: React.ElementType;
  params: (keyof SegmentParams)[];
}

const SEGMENTS: SegmentDef[] = [
  {
    id: 'all_customers',
    label: 'All Customers',
    description: 'Every customer in your database',
    icon: Users,
    params: [],
  },
  {
    id: 'by_tier',
    label: 'By Loyalty Tier',
    description: 'Filter by Bronze / Silver / Gold / Platinum',
    icon: Crown,
    params: ['tier'],
  },
  {
    id: 'by_last_order',
    label: 'Last Order Date',
    description: 'Customers whose last order was before/after a date',
    icon: Calendar,
    params: ['operator', 'date'],
  },
  {
    id: 'by_total_spend',
    label: 'Total Lifetime Spend',
    description: 'Filter by total amount spent',
    icon: BarChart3,
    params: ['operator', 'amount'],
  },
  {
    id: 'by_location',
    label: 'By State / Pincode',
    description: 'Target a specific region',
    icon: Target,
    params: ['state', 'pincode'],
  },
  {
    id: 'churn_risk',
    label: 'Churn Risk (AI)',
    description: 'AI-predicted customers likely to leave',
    icon: Sparkles,
    params: ['threshold'],
  },
  {
    id: 'new_customers',
    label: 'New Customers (last N days)',
    description: 'Customers who signed up recently',
    icon: Clock,
    params: ['days'],
  },
];

const SAMPLE_TEMPLATES: { id: string; name: string; preview: string }[] = [
  { id: 'welcome',       name: 'Welcome',          preview: 'Hi {first_name}, welcome to our store! 🎉' },
  { id: 'sale',          name: 'Flash Sale',        preview: "Don't miss our sale — {discount}% off everything!" },
  { id: 'winback',       name: 'Win-Back',          preview: "We miss you, {first_name}! Here's ₹{amount} back." },
  { id: 'loyalty_upgrade', name: 'Tier Upgrade',   preview: 'Congrats! You\'ve reached {tier} tier. Enjoy {multiplier}x points!' },
  { id: 'custom',        name: 'Custom Message',    preview: '' },
];

// ─── Helpers ───────────────────────────────────────────────────────────────────

const inp: React.CSSProperties = {
  width: '100%', padding: '9px 12px', borderRadius: '8px',
  border: '1px solid var(--card-border)', fontSize: '13px',
  background: 'var(--card-bg)', color: 'var(--text-primary)',
  boxSizing: 'border-box',
};

const label12: React.CSSProperties = {
  fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px',
  color: 'var(--text-primary)',
};

const stepDot = (active: boolean, done: boolean): React.CSSProperties => ({
  width: '28px', height: '28px', borderRadius: '50%', flexShrink: 0,
  background: done ? 'var(--green)' : active ? 'var(--purple)' : 'var(--cream2)',
  color: done || active ? '#fff' : 'var(--text-muted)',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  fontSize: '12px', fontWeight: 700,
});

// ─── CampaignBuilder ──────────────────────────────────────────────────────────

export default function CampaignBuilder({ onClose, onCreated }: CampaignBuilderProps) {
  const [step, setStep] = useState(1);

  // Step 1
  const [name, setName]       = useState('');
  const [channel, setChannel] = useState<Channel>('EMAIL');
  const [subject, setSubject] = useState('');

  // A/B Test
  const [abEnabled, setAbEnabled]           = useState(false);
  const [abSubjectA, setAbSubjectA]         = useState('');
  const [abSubjectB, setAbSubjectB]         = useState('');
  const [abSplitPct, setAbSplitPct]         = useState(20);
  const [abWinnerMetric, setAbWinnerMetric] = useState<'OPEN_RATE' | 'CLICK_RATE' | 'CONVERSION'>('OPEN_RATE');
  const [abSendAfter, setAbSendAfter]       = useState(24);

  // Step 2
  const [segmentId, setSegmentId]         = useState<SegmentId>('all_customers');
  const [segmentParams, setSegmentParams] = useState<SegmentParams>({});
  const [reachCount, setReachCount]       = useState<number | null>(null);
  const [loadingReach, setLoadingReach]   = useState(false);

  // Step 3
  const [templateId, setTemplateId]   = useState('welcome');
  const [message, setMessage]         = useState('');
  const [scheduleMode, setScheduleMode] = useState<'now' | 'later'>('now');
  const [scheduledAt, setScheduledAt] = useState('');

  const [saving, setSaving] = useState(false);
  const { success, error: toastError } = useToast();

  // ─── Fetch estimated reach ────────────────────────────────────────────────

  const fetchReach = useCallback(async () => {
    setLoadingReach(true);
    setReachCount(null);
    try {
      const params: Record<string, unknown> = { page_size: 1, segment: segmentId };
      if (segmentId === 'by_tier' && segmentParams.tier)           params.tier = segmentParams.tier;
      if (segmentId === 'new_customers' && segmentParams.days)     params.days = segmentParams.days;
      if (segmentId === 'by_location' && segmentParams.state)      params.state = segmentParams.state;
      if (segmentId === 'churn_risk' && segmentParams.threshold)   params.churn_threshold = segmentParams.threshold;
      const res: any = await api.customers.list(params as any).catch(() => null);
      if (res?.count != null) setReachCount(res.count);
      else setReachCount(null);
    } finally {
      setLoadingReach(false);
    }
  }, [segmentId, segmentParams]);

  useEffect(() => {
    if (step === 2) fetchReach();
  }, [step, fetchReach]);

  // ─── Sync template preview ────────────────────────────────────────────────

  useEffect(() => {
    const tpl = SAMPLE_TEMPLATES.find(t => t.id === templateId);
    if (tpl && tpl.id !== 'custom' && !message) {
      setMessage(tpl.preview);
    }
  }, [templateId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Submit ───────────────────────────────────────────────────────────────

  const handleSubmit = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      await api.engagement.createCampaign({
        name: name.trim(),
        type: channel,
        subject: subject.trim() || undefined,
        message,
        segment: segmentId,
        segment_params: segmentParams,
        scheduled_at: scheduleMode === 'later' && scheduledAt ? scheduledAt : null,
        ...(abEnabled ? {
          ab_test: {
            subject_a: abSubjectA,
            subject_b: abSubjectB,
            split_percent: abSplitPct,
            winner_metric: abWinnerMetric,
            send_winner_after_hours: abSendAfter,
          },
        } : {}),
      });
      success(scheduleMode === 'later' ? 'Campaign scheduled!' : 'Campaign sent!');
      onCreated();
      onClose();
    } catch {
      toastError('Could not create campaign');
    } finally {
      setSaving(false);
    }
  };

  // ─── Segment param editor ─────────────────────────────────────────────────

  const segDef = SEGMENTS.find(s => s.id === segmentId)!;
  const setParam = (k: keyof SegmentParams, v: string) =>
    setSegmentParams(p => ({ ...p, [k]: v }));

  function SegmentParamEditor() {
    if (segDef.params.length === 0) return null;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '12px', padding: '12px', background: 'var(--cream2)', borderRadius: '8px' }}>
        {segDef.params.includes('tier') && (
          <div>
            <label style={label12}>Loyalty Tier</label>
            <select value={segmentParams.tier || ''} onChange={e => setParam('tier', e.target.value)} style={inp}>
              <option value="">Select tier...</option>
              {LOYALTY_TIERS.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
        )}
        {segDef.params.includes('operator') && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            <div>
              <label style={label12}>Operator</label>
              <select value={segmentParams.operator || ''} onChange={e => setParam('operator', e.target.value)} style={inp}>
                <option value="">Select...</option>
                <option value="before">Before</option>
                <option value="after">After</option>
                <option value="gte">≥ Amount</option>
                <option value="lte">≤ Amount</option>
              </select>
            </div>
            {segDef.params.includes('date') && (
              <div>
                <label style={label12}>Date</label>
                <input type="date" value={segmentParams.date || ''} onChange={e => setParam('date', e.target.value)} style={inp} />
              </div>
            )}
            {segDef.params.includes('amount') && (
              <div>
                <label style={label12}>Amount (₹)</label>
                <input type="number" value={segmentParams.amount || ''} onChange={e => setParam('amount', e.target.value)} style={inp} placeholder="50000" />
              </div>
            )}
          </div>
        )}
        {segDef.params.includes('state') && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            <div>
              <label style={label12}>State</label>
              <input type="text" value={segmentParams.state || ''} onChange={e => setParam('state', e.target.value)} style={inp} placeholder="Maharashtra" />
            </div>
            <div>
              <label style={label12}>Pincode (optional)</label>
              <input type="text" value={segmentParams.pincode || ''} onChange={e => setParam('pincode', e.target.value)} style={inp} placeholder="400001" />
            </div>
          </div>
        )}
        {segDef.params.includes('threshold') && (
          <div>
            <label style={label12}>Churn Risk Threshold (%)</label>
            <input type="number" min="0" max="100" value={segmentParams.threshold || ''} onChange={e => setParam('threshold', e.target.value)} style={inp} placeholder="60" />
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>Customers with churn risk ≥ this value</p>
          </div>
        )}
        {segDef.params.includes('days') && (
          <div>
            <label style={label12}>Number of Days</label>
            <input type="number" min="1" value={segmentParams.days || ''} onChange={e => setParam('days', e.target.value)} style={inp} placeholder="30" />
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>Customers who signed up in the last N days</p>
          </div>
        )}
      </div>
    );
  }

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ background: 'var(--bg)', borderRadius: 'var(--radius)', width: '580px', maxWidth: '96vw', maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 24px 64px rgba(0,0,0,0.22)', display: 'flex', flexDirection: 'column' }}>

        {/* Header */}
        <div style={{ padding: '20px 24px 16px', borderBottom: '1px solid rgba(0,0,0,0.07)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <div>
            <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>Create Campaign</h3>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>3-step wizard</p>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: 'var(--text-muted)', lineHeight: 1 }}>×</button>
        </div>

        {/* Step indicator */}
        <div style={{ padding: '16px 24px', borderBottom: '1px solid rgba(0,0,0,0.05)', display: 'flex', alignItems: 'center', gap: '0', flexShrink: 0 }}>
          {(['Setup', 'Audience', 'Content & Schedule'] as const).map((label, i) => {
            const s = i + 1;
            const done = step > s;
            const active = step === s;
            return (
              <div key={s} style={{ display: 'flex', alignItems: 'center', flex: s < 3 ? '1' : undefined }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <div style={stepDot(active, done)}>
                    {done ? <Check size={14} /> : s}
                  </div>
                  <span style={{ fontSize: '12px', fontWeight: active ? 700 : 500, color: active ? 'var(--text-primary)' : 'var(--text-muted)', whiteSpace: 'nowrap' }}>{label}</span>
                </div>
                {s < 3 && <div style={{ flex: 1, height: '2px', background: done ? 'var(--green)' : 'var(--cream2)', margin: '0 10px' }} />}
              </div>
            );
          })}
        </div>

        {/* Body */}
        <div style={{ padding: '20px 24px', flex: 1, overflowY: 'auto' }}>

          {/* ── Step 1: Campaign name, channel, subject ── */}
          {step === 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={label12}>Campaign Name *</label>
                <input
                  type="text"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  style={inp}
                  placeholder="Summer Sale Blast"
                  autoFocus
                />
              </div>

              <div>
                <label style={label12}>Channel</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px' }}>
                  {CHANNELS.map(ch => {
                    const selected = channel === ch.id;
                    return (
                      <button
                        key={ch.id}
                        onClick={() => setChannel(ch.id)}
                        style={{
                          display: 'flex', alignItems: 'center', gap: '10px',
                          padding: '11px 14px', borderRadius: '8px', textAlign: 'left', cursor: 'pointer',
                          border: `2px solid ${selected ? ch.color : 'var(--card-border)'}`,
                          background: selected ? `${ch.color}12` : 'var(--card-bg)',
                          transition: 'all 0.15s',
                        }}
                      >
                        <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: selected ? ch.color : 'var(--cream2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          <Mail size={16} style={{ color: selected ? '#fff' : ch.color }} />
                        </div>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '13px', color: selected ? ch.color : 'var(--text-primary)' }}>{ch.label}</div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{ch.description}</div>
                        </div>
                        {selected && <Check size={14} style={{ color: ch.color, marginLeft: 'auto' }} />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {channel === 'EMAIL' && (
                <div>
                  <label style={label12}>Email Subject Line</label>
                  <input
                    type="text"
                    value={subject}
                    onChange={e => setSubject(e.target.value)}
                    style={inp}
                    placeholder="Don't miss our exclusive offer!"
                  />
                </div>
              )}

              {/* A/B Test Section */}
              <div style={{ borderTop: '1px solid var(--card-border)', paddingTop: '16px' }}>
                {/* Toggle row */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: abEnabled ? '16px' : 0 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '13px' }}>Enable A/B Test</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                      Split your audience and auto-send the winning variant
                    </div>
                  </div>
                  <label style={{ position: 'relative', display: 'inline-block', width: '40px', height: '22px', cursor: 'pointer', flexShrink: 0 }}>
                    <input
                      type="checkbox"
                      checked={abEnabled}
                      onChange={e => setAbEnabled(e.target.checked)}
                      style={{ opacity: 0, width: 0, height: 0, position: 'absolute' }}
                    />
                    <span style={{
                      position: 'absolute', inset: 0, borderRadius: '11px',
                      background: abEnabled ? 'var(--purple)' : 'var(--cream3, #d1d5db)',
                      transition: 'background 0.2s',
                    }}>
                      <span style={{
                        position: 'absolute', top: '3px',
                        left: abEnabled ? '20px' : '3px',
                        width: '16px', height: '16px', borderRadius: '50%',
                        background: 'var(--bg)', boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                        transition: 'left 0.2s',
                      }} />
                    </span>
                  </label>
                </div>

                {abEnabled && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', padding: '14px', background: 'rgba(200,64,10,0.04)', borderRadius: '10px', border: '1px solid rgba(200,64,10,0.15)' }}>
                    {/* Subject A & B — only for EMAIL */}
                    {channel === 'EMAIL' && (
                      <>
                        <div>
                          <label style={label12}>Variant A Subject</label>
                          <input
                            type="text"
                            value={abSubjectA}
                            onChange={e => setAbSubjectA(e.target.value)}
                            style={inp}
                            placeholder="Don't miss our exclusive offer!"
                          />
                        </div>
                        <div>
                          <label style={label12}>Variant B Subject</label>
                          <input
                            type="text"
                            value={abSubjectB}
                            onChange={e => setAbSubjectB(e.target.value)}
                            style={inp}
                            placeholder="Your special deal is waiting 🎁"
                          />
                        </div>
                      </>
                    )}

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                      {/* Split % */}
                      <div>
                        <label style={label12}>Split % (Variant B)</label>
                        <input
                          type="number"
                          min={1}
                          max={50}
                          value={abSplitPct}
                          onChange={e => setAbSplitPct(Math.min(50, Math.max(1, Number(e.target.value))))}
                          style={inp}
                        />
                        <p style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '3px' }}>
                          1–50% of audience gets Variant B
                        </p>
                      </div>

                      {/* Auto-send after */}
                      <div>
                        <label style={label12}>Auto-send Winner After (hrs)</label>
                        <input
                          type="number"
                          min={1}
                          value={abSendAfter}
                          onChange={e => setAbSendAfter(Math.max(1, Number(e.target.value)))}
                          style={inp}
                        />
                      </div>
                    </div>

                    {/* Winner metric */}
                    <div>
                      <label style={label12}>Winner Metric</label>
                      <select
                        value={abWinnerMetric}
                        onChange={e => setAbWinnerMetric(e.target.value as typeof abWinnerMetric)}
                        style={inp}
                      >
                        <option value="OPEN_RATE">Open Rate</option>
                        <option value="CLICK_RATE">Click Rate</option>
                        <option value="CONVERSION">Conversion</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ── Step 2: Audience segment ── */}
          {step === 2 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                <span style={{ fontSize: '13px', fontWeight: 600 }}>Select Audience Segment</span>
                {/* Estimated reach */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
                  <Users size={12} style={{ color: 'var(--text-muted)' }} />
                  {loadingReach ? (
                    <Loader2 size={12} className="animate-spin" style={{ color: 'var(--purple)' }} />
                  ) : reachCount != null ? (
                    <span style={{ fontWeight: 700, color: 'var(--purple)' }}>
                      ~{reachCount.toLocaleString('en-IN')} recipients
                    </span>
                  ) : (
                    <span style={{ color: 'var(--text-muted)' }}>—</span>
                  )}
                  <button
                    onClick={fetchReach}
                    style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '5px', background: 'var(--cream2)', border: '1px solid var(--card-border)', cursor: 'pointer', color: 'var(--text-secondary)' }}
                  >
                    Refresh
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {SEGMENTS.map(seg => {
                  const Icon = seg.icon;
                  const selected = segmentId === seg.id;
                  return (
                    <button
                      key={seg.id}
                      onClick={() => { setSegmentId(seg.id); setSegmentParams({}); }}
                      style={{
                        display: 'flex', alignItems: 'center', gap: '12px',
                        padding: '10px 12px', borderRadius: '8px', textAlign: 'left', cursor: 'pointer',
                        border: `2px solid ${selected ? 'var(--purple)' : 'var(--card-border)'}`,
                        background: selected ? 'rgba(200,64,10,0.05)' : 'var(--card-bg)',
                        transition: 'all 0.15s',
                      }}
                    >
                      <div style={{ width: '34px', height: '34px', borderRadius: '8px', background: selected ? 'var(--purple)' : 'var(--cream2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <Icon size={16} style={{ color: selected ? '#fff' : 'var(--text-muted)' }} />
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 600, fontSize: '13px' }}>{seg.label}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{seg.description}</div>
                      </div>
                      {selected && <Check size={14} style={{ color: 'var(--purple)', flexShrink: 0 }} />}
                    </button>
                  );
                })}
              </div>

              <SegmentParamEditor />
            </div>
          )}

          {/* ── Step 3: Template + preview + schedule ── */}
          {step === 3 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>

              {/* Template selector */}
              <div>
                <label style={label12}>Template</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '6px' }}>
                  {SAMPLE_TEMPLATES.map(tpl => {
                    const sel = templateId === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        onClick={() => {
                          setTemplateId(tpl.id);
                          if (tpl.id !== 'custom') setMessage(tpl.preview);
                        }}
                        style={{
                          display: 'flex', alignItems: 'center', gap: '8px',
                          padding: '9px 12px', borderRadius: '7px', textAlign: 'left', cursor: 'pointer',
                          border: `2px solid ${sel ? 'var(--purple)' : 'var(--card-border)'}`,
                          background: sel ? 'rgba(200,64,10,0.05)' : 'var(--card-bg)',
                        }}
                      >
                        <FileText size={13} style={{ color: sel ? 'var(--purple)' : 'var(--text-muted)', flexShrink: 0 }} />
                        <span style={{ fontWeight: 600, fontSize: '12px', color: sel ? 'var(--purple)' : 'var(--text-primary)' }}>{tpl.name}</span>
                        {sel && <Check size={12} style={{ color: 'var(--purple)', marginLeft: 'auto' }} />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Message / preview */}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <label style={{ ...label12, marginBottom: 0 }}>Message Content</label>
                  <span style={{ fontSize: '10px', padding: '2px 6px', background: 'rgba(59,130,246,0.1)', color: 'var(--blue)', borderRadius: '4px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '3px' }}>
                    <Eye size={10} /> Preview
                  </span>
                </div>
                <textarea
                  value={message}
                  onChange={e => setMessage(e.target.value)}
                  rows={5}
                  style={{ ...inp, resize: 'vertical', lineHeight: 1.6 }}
                  placeholder="Your campaign message..."
                />
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Variables: {'{first_name}'} {'{last_name}'} {'{points_balance}'} {'{tier}'} {'{discount}'}
                </p>
              </div>

              {/* Summary card */}
              <div style={{ padding: '12px', background: 'var(--cream2)', borderRadius: '8px', fontSize: '12px' }}>
                <div style={{ fontWeight: 700, marginBottom: '8px', textTransform: 'uppercase', fontSize: '11px', color: 'var(--text-muted)' }}>Campaign Summary</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                  {[
                    ['Name', name || 'Untitled'],
                    ['Channel', CHANNELS.find(c => c.id === channel)?.label || channel],
                    ['Segment', SEGMENTS.find(s => s.id === segmentId)?.label || segmentId],
                    ...(channel === 'EMAIL' && subject ? [['Subject', subject]] : []),
                    ...(reachCount != null ? [['Est. Reach', `~${reachCount.toLocaleString('en-IN')} recipients`]] : []),
                  ].map(([k, v]) => (
                    <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                      <span style={{ color: 'var(--text-muted)' }}>{k}:</span>
                      <span style={{ fontWeight: 600, textAlign: 'right' }}>{v}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Schedule */}
              <div>
                <label style={label12}>Delivery</label>
                <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
                  {(['now', 'later'] as const).map(mode => (
                    <button
                      key={mode}
                      onClick={() => setScheduleMode(mode)}
                      style={{
                        flex: 1, padding: '9px', borderRadius: '8px', cursor: 'pointer', fontWeight: 600, fontSize: '13px',
                        border: `2px solid ${scheduleMode === mode ? 'var(--purple)' : 'var(--card-border)'}`,
                        background: scheduleMode === mode ? 'rgba(200,64,10,0.07)' : 'var(--card-bg)',
                        color: scheduleMode === mode ? 'var(--purple)' : 'var(--text-secondary)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                      }}
                    >
                      {mode === 'now' ? <Send size={13} /> : <Calendar size={13} />}
                      {mode === 'now' ? 'Send Now' : 'Schedule'}
                    </button>
                  ))}
                </div>

                {scheduleMode === 'later' && (
                  <input
                    type="datetime-local"
                    value={scheduledAt}
                    onChange={e => setScheduledAt(e.target.value)}
                    style={inp}
                    min={new Date().toISOString().slice(0, 16)}
                  />
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer navigation */}
        <div style={{ padding: '16px 24px', borderTop: '1px solid rgba(0,0,0,0.07)', display: 'flex', justifyContent: 'space-between', gap: '8px', flexShrink: 0 }}>
          <button
            onClick={() => step > 1 ? setStep(s => s - 1) : onClose()}
            style={{
              padding: '10px 18px', borderRadius: '8px', border: '1px solid var(--card-border)',
              background: 'var(--card-bg)', color: 'var(--text-secondary)', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
            }}
          >
            {step > 1 ? 'Back' : 'Cancel'}
          </button>

          {step < 3 ? (
            <button
              onClick={() => setStep(s => s + 1)}
              disabled={step === 1 && !name.trim()}
              style={{
                padding: '10px 20px', borderRadius: '8px', border: 'none',
                background: 'var(--purple)', color: '#fff', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
                opacity: step === 1 && !name.trim() ? 0.5 : 1,
                display: 'flex', alignItems: 'center', gap: '6px',
              }}
            >
              Next
            </button>
          ) : (
            <button
              onClick={handleSubmit}
              disabled={saving || !name.trim() || (scheduleMode === 'later' && !scheduledAt)}
              style={{
                padding: '10px 20px', borderRadius: '8px', border: 'none',
                background: 'var(--purple)', color: '#fff', fontSize: '13px', fontWeight: 700, cursor: 'pointer',
                opacity: saving || !name.trim() ? 0.5 : 1,
                display: 'flex', alignItems: 'center', gap: '7px',
              }}
            >
              {saving
                ? <><Loader2 size={14} className="animate-spin" /> Saving...</>
                : scheduleMode === 'later'
                  ? <><Calendar size={14} /> Schedule Campaign</>
                  : <><Send size={14} /> Send Now</>
              }
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
