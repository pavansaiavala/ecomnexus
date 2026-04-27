import { useState, useEffect, useCallback } from 'react';
import { Loader2, ChevronRight, AlertTriangle, CheckCircle2, ArrowUpCircle, RefreshCw, Sparkles, X, Bot, UserCheck, AlertCircle, ThumbsUp, ThumbsDown, Clock, FileText, Package, CreditCard, RotateCcw, MessageSquare, ShoppingBag, StickyNote, ChevronDown, Plus } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';
import type { Ticket } from '../../types';
import { VerdictAIBadge } from '../../components/ui/AIBadge';

type TicketFilter = 'all' | 'open' | 'pending_ai' | 'resolved' | 'escalated';

const FILTER_TABS: { id: TicketFilter; label: string }[] = [
  { id: 'all',        label: 'All' },
  { id: 'open',       label: 'Open' },
  { id: 'pending_ai', label: 'Pending AI Review' },
  { id: 'resolved',   label: 'Resolved' },
  { id: 'escalated',  label: 'Escalated' },
];

const AI_CATEGORIES = [
  { id: 'refund_request', label: 'Refund Request', icon: CreditCard, color: 'var(--red)' },
  { id: 'delivery_issue', label: 'Delivery Issue', icon: Package, color: 'var(--purple)' },
  { id: 'wrong_item', label: 'Wrong Item', icon: AlertCircle, color: 'var(--amber)' },
  { id: 'product_quality', label: 'Product Quality', icon: ThumbsDown, color: 'var(--purple)' },
  { id: 'payment_problem', label: 'Payment Problem', icon: CreditCard, color: 'var(--blue)' },
  { id: 'order_cancellation', label: 'Order Cancellation', icon: X, color: 'var(--text-muted)' },
  { id: 'exchange_request', label: 'Exchange Request', icon: RotateCcw, color: 'var(--teal)' },
  { id: 'account_issue', label: 'Account Issue', icon: UserCheck, color: 'var(--indigo)' },
  { id: 'general_inquiry', label: 'General Inquiry', icon: MessageSquare, color: 'var(--cyan)' },
  { id: 'other', label: 'Other', icon: FileText, color: 'var(--text-muted)' },
];

const AI_VERDICTS = [
  { id: 'approve_refund', label: 'Approve Refund', description: 'Customer eligible for full refund', color: 'var(--green)', action: 'refund' },
  { id: 'partial_refund', label: 'Partial Refund', description: 'Offer partial refund based on issue', color: 'var(--amber)', action: 'partial_refund' },
  { id: 'replace_item', label: 'Replace Item', description: 'Send replacement product', color: 'var(--blue)', action: 'replace' },
  { id: 'request_info', label: 'Request Info', description: 'Need more information from customer', color: 'var(--purple)', action: 'request_info' },
  { id: 'reject', label: 'Reject Request', description: 'Request does not meet policy criteria', color: 'var(--red)', action: 'reject' },
  { id: 'escalate', label: 'Escalate to Human', description: 'Complex case requires manual review', color: 'var(--purple)', action: 'escalate' },
];

const priorityCfg: Record<string, { color: string; bg: string; label: string }> = {
  LOW:      { color: 'var(--text-muted)', bg: 'var(--cream2)',              label: 'Low' },
  MEDIUM:   { color: 'var(--amber)',      bg: 'rgba(245,158,11,0.1)',        label: 'Medium' },
  HIGH:     { color: 'var(--purple)',     bg: 'rgba(200,64,10,0.1)',        label: 'High' },
  URGENT:   { color: 'var(--red)',        bg: 'rgba(239,68,68,0.1)',         label: 'Urgent' },
  CRITICAL: { color: 'var(--red)',        bg: 'rgba(239,68,68,0.15)',        label: 'Critical' },
};

const statusCfg: Record<string, { color: string; bg: string }> = {
  OPEN:        { color: 'var(--blue)',       bg: 'rgba(59,130,246,0.1)' },
  IN_PROGRESS: { color: 'var(--purple)',     bg: 'rgba(200,64,10,0.1)' },
  RESOLVED:    { color: 'var(--green)',      bg: 'rgba(34,197,94,0.1)' },
  CLOSED:      { color: 'var(--text-muted)', bg: 'var(--cream2)' },
  ESCALATED:   { color: 'var(--red)',        bg: 'rgba(239,68,68,0.1)' },
};

function StatusBadge({ status }: { status: string }) {
  const cfg = statusCfg[status] || statusCfg.OPEN;
  return (
    <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 7px', borderRadius: '20px', background: cfg.bg, color: cfg.color, whiteSpace: 'nowrap' }}>
      {status.replace('_', ' ')}
    </span>
  );
}

function PriorityBadge({ priority }: { priority: string }) {
  const cfg = priorityCfg[priority] || priorityCfg.MEDIUM;
  return (
    <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 7px', borderRadius: '20px', background: cfg.bg, color: cfg.color }}>
      {cfg.label}
    </span>
  );
}

function confidenceColor(pct: number) {
  if (pct >= 80) return 'var(--green)';
  if (pct >= 50) return 'var(--amber)';
  return 'var(--red)';
}

function ConfidenceBadge({ value }: { value: number | null | undefined }) {
  if (value == null) return <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>—</span>;
  const color = confidenceColor(value);
  return (
    <span style={{ fontSize: '11px', fontWeight: 700, color, fontFamily: 'var(--mono)' }}>
      {value.toFixed(0)}%
    </span>
  );
}

function ConfidenceBar({ value }: { value: number | null | undefined }) {
  if (value == null) return null;
  const color = confidenceColor(value);
  return (
    <div style={{ marginTop: '6px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px', fontSize: '11px' }}>
        <span style={{ color: 'var(--text-muted)' }}>AI Confidence</span>
        <span style={{ fontWeight: 700, color }}>{value.toFixed(0)}%</span>
      </div>
      <div style={{ width: '100%', height: '6px', background: 'var(--cream2)', borderRadius: '3px', overflow: 'hidden' }}>
        <div style={{ width: `${Math.min(100, value)}%`, height: '100%', background: color, borderRadius: '3px', transition: 'width 0.4s ease' }} />
      </div>
    </div>
  );
}

// ─── Purple AI Verdict Banner — spec-compliant (Sprint 7) ─────────────────────
function AIVerdictBanner({
  verdict,
  confidence,
  reasoning,
  onConfirm,
  onOverride,
  loading,
}: {
  verdict: string;
  confidence: number;
  reasoning: string;
  onConfirm: () => void;
  onOverride: () => void;
  loading: boolean;
}) {
  const verdictConfig = AI_VERDICTS.find(v => v.id === verdict) || AI_VERDICTS[5];
  const [overrideOpen, setOverrideOpen] = useState(false);

  return (
    <div style={{
      padding: '14px', margin: '0 0 4px',
      background: 'rgba(200,64,10,0.05)',
      border: '1px solid rgba(200,64,10,0.2)',
      borderRadius: '10px',
    }}>
      {/* Header row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
        <VerdictAIBadge label="Zeron Verdict" confidence={confidence} model="ZERON" size="sm" />
        <span style={{ fontSize: '13px', fontWeight: 700, color: verdictConfig.color }}>
          Suggested: {verdictConfig.label}
        </span>
      </div>

      {/* Rationale */}
      <p style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.55, marginBottom: '12px', marginTop: 0 }}>
        {reasoning}
      </p>

      {/* Action buttons */}
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        <button
          onClick={onConfirm}
          disabled={loading}
          style={{
            flex: 1, minWidth: '140px', padding: '9px 12px',
            background: 'rgba(200,64,10,0.9)', color: '#fff',
            border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600,
            cursor: loading ? 'not-allowed' : 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
            opacity: loading ? 0.6 : 1,
          }}
        >
          {loading ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
          ✓ Confirm AI Verdict
        </button>

        {/* Override dropdown trigger */}
        <div style={{ position: 'relative' }}>
          <button
            onClick={() => setOverrideOpen(o => !o)}
            disabled={loading}
            style={{
              padding: '9px 12px', background: 'var(--bg)', color: 'var(--purple)',
              border: '1px solid rgba(200,64,10,0.35)', borderRadius: '8px',
              fontSize: '13px', fontWeight: 600, cursor: 'pointer',
              display: 'flex', alignItems: 'center', gap: '5px',
              opacity: loading ? 0.6 : 1,
            }}
          >
            Override <ChevronDown size={13} />
          </button>
          {overrideOpen && (
            <div style={{
              position: 'absolute', top: '100%', right: 0, marginTop: '4px', zIndex: 50,
              background: 'var(--bg)', border: '1px solid var(--card-border)', borderRadius: '8px',
              boxShadow: '0 8px 24px rgba(0,0,0,0.12)', minWidth: '180px', overflow: 'hidden',
            }}>
              {AI_VERDICTS.map(v => (
                <button
                  key={v.id}
                  onClick={() => { setOverrideOpen(false); onOverride(); }}
                  style={{
                    display: 'block', width: '100%', textAlign: 'left',
                    padding: '9px 14px', fontSize: '12px', fontWeight: 600,
                    color: v.color, background: 'transparent', border: 'none', cursor: 'pointer',
                    borderBottom: '1px solid rgba(0,0,0,0.04)',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.background = `${v.color}10`; }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
                >
                  {v.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Customer Timeline ─────────────────────────────────────────────────────────
function CustomerTimeline({ customerId }: { customerId: string | number }) {
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!customerId) return;
    Promise.all([
      api.orders.list({ customer: customerId, page_size: 5 }).catch(() => ({ results: [] })),
      api.tickets.list({ customer: customerId, page_size: 5 }).catch(() => ({ results: [] })),
    ]).then(([orders, tickets]) => {
      const orderEvents = ((orders as any).results || []).map((o: any) => ({
        type: 'order', id: o.id, label: `Order ${o.order_number || `#${o.id}`}`,
        detail: `₹${Number(o.total_amount || 0).toLocaleString('en-IN')} · ${o.status}`,
        date: o.created_at, icon: 'order',
      }));
      const ticketEvents = ((tickets as any).results || []).map((t: any) => ({
        type: 'ticket', id: t.id, label: t.subject || `Ticket #${t.id}`,
        detail: t.status,
        date: t.created_at, icon: 'ticket',
      }));
      const all = [...orderEvents, ...ticketEvents].sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
      );
      setEvents(all);
    }).finally(() => setLoading(false));
  }, [customerId]);

  if (loading) return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: '16px' }}>
      <Loader2 size={14} className="animate-spin" style={{ color: 'var(--purple)' }} />
    </div>
  );
  if (events.length === 0) return (
    <p style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center', padding: '12px 0' }}>No interactions found</p>
  );

  const iconFor = (type: string) => {
    if (type === 'order') return <ShoppingBag size={12} style={{ color: 'var(--blue)' }} />;
    if (type === 'ticket') return <MessageSquare size={12} style={{ color: 'var(--purple)' }} />;
    return <StickyNote size={12} style={{ color: 'var(--text-muted)' }} />;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0' }}>
      {events.map((ev, i) => (
        <div key={`${ev.type}-${ev.id}`} style={{ display: 'flex', gap: '10px', paddingBottom: i < events.length - 1 ? '10px' : '0' }}>
          {/* Timeline line */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0 }}>
            <div style={{ width: '24px', height: '24px', borderRadius: '50%', background: 'var(--cream2)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--card-border)' }}>
              {iconFor(ev.type)}
            </div>
            {i < events.length - 1 && <div style={{ width: '1px', flex: 1, background: 'rgba(0,0,0,0.07)', marginTop: '3px' }} />}
          </div>
          {/* Content */}
          <div style={{ flex: 1, paddingTop: '3px' }}>
            <div style={{ fontSize: '12px', fontWeight: 600 }}>{ev.label}</div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', gap: '8px' }}>
              <span>{ev.detail}</span>
              <span>·</span>
              <span>{new Date(ev.date).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Override Modal ────────────────────────────────────────────────────────────
function OverrideModal({ 
  onClose, 
  onSubmit, 
  loading 
}: { 
  onClose: () => void;
  onSubmit: (category: string, verdict: string, reason: string) => void;
  loading: boolean;
}) {
  const [category, setCategory] = useState('');
  const [verdict, setVerdict] = useState('');
  const [reason, setReason] = useState('');

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div role="dialog" aria-modal={true} style={{ background: 'var(--bg)', borderRadius: 'var(--radius)', padding: '24px', width: '440px', maxWidth: '94vw', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Override AI Verdict</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: 'var(--text-muted)' }}>×</button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '8px' }}>Reclassify Category</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '180px', overflowY: 'auto' }}>
              {AI_CATEGORIES.map(cat => (
                <button
                  key={cat.id}
                  onClick={() => setCategory(cat.id)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '10px',
                    padding: '8px 10px', borderRadius: '6px',
                    border: `2px solid ${category === cat.id ? cat.color : 'transparent'}`,
                    background: category === cat.id ? `${cat.color}10` : 'var(--cream2)',
                    cursor: 'pointer', textAlign: 'left',
                  }}
                >
                  <cat.icon size={14} style={{ color: cat.color }} />
                  <span style={{ fontSize: '12px', fontWeight: 600 }}>{cat.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '8px' }}>Your Verdict</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              {AI_VERDICTS.map(v => (
                <button
                  key={v.id}
                  onClick={() => setVerdict(v.id)}
                  style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'flex-start',
                    padding: '8px 10px', borderRadius: '6px',
                    border: `2px solid ${verdict === v.id ? v.color : 'transparent'}`,
                    background: verdict === v.id ? `${v.color}10` : 'var(--cream2)',
                    cursor: 'pointer', textAlign: 'left',
                  }}
                >
                  <span style={{ fontSize: '12px', fontWeight: 600, color: v.color }}>{v.label}</span>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{v.description}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Reason for Override</label>
            <textarea 
              value={reason} 
              onChange={e => setReason(e.target.value)}
              rows={2}
              style={{ 
                width: '100%', padding: '10px 12px', borderRadius: '8px',
                border: '1px solid var(--card-border)', fontSize: '13px', resize: 'none',
              }}
              placeholder="Why are you overriding the AI?"
            />
          </div>

          <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
            <button 
              onClick={onClose}
              style={{
                flex: 1, padding: '10px', background: 'var(--cream2)', border: '1px solid var(--card-border)',
                borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
              }}
            >
              Cancel
            </button>
            <button 
              onClick={() => onSubmit(category, verdict, reason)}
              disabled={!category || !verdict || loading}
              style={{
                flex: 1, padding: '10px', background: 'var(--purple)', color: '#fff',
                border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600,
                cursor: 'pointer', opacity: category && verdict ? 1 : 0.5,
              }}
            >
              {loading ? <Loader2 size={14} className="animate-spin" style={{ marginRight: '6px' }} /> : null}
              Apply Override
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── New Ticket Modal ─────────────────────────────────────────────────────────
function NewTicketModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: () => void;
}) {
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('MEDIUM');
  const [category, setCategory] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [loading, setLoading] = useState(false);
  const { success, error: toastError } = useToast();

  const handleSubmit = async () => {
    if (!subject.trim()) return;
    setLoading(true);
    try {
      await api.tickets.create({
        subject: subject.trim(),
        description: description.trim(),
        priority,
        ...(category && { ai_category: category }),
        ...(orderNumber.trim() && { order_number: orderNumber.trim() }),
      });
      success('Ticket created successfully');
      onCreated();
      onClose();
    } catch {
      toastError('Failed to create ticket');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 9000,
      background: 'rgba(15,10,30,0.28)', backdropFilter: 'blur(3px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      <div style={{
        background: 'var(--bg)', borderRadius: 'var(--radius)', padding: '28px',
        width: '500px', maxWidth: '94vw', maxHeight: 'calc(100vh - 48px)',
        boxShadow: '0 20px 60px rgba(0,0,0,0.18)', display: 'flex', flexDirection: 'column', gap: '18px',
        overflowY: 'auto',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>New Ticket</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: 'var(--text-muted)', lineHeight: 1 }}>×</button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Subject <span style={{ color: 'var(--red)' }}>*</span></label>
            <input
              value={subject}
              onChange={e => setSubject(e.target.value)}
              placeholder="Brief description of the issue"
              style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px', boxSizing: 'border-box' }}
            />
          </div>

          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Description</label>
            <textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              rows={4}
              placeholder="Detailed description of the issue..."
              style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px', resize: 'vertical', boxSizing: 'border-box' }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Priority</label>
              <select
                value={priority}
                onChange={e => setPriority(e.target.value)}
                style={{ width: '100%', padding: '9px 10px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px', background: 'var(--bg)' }}
              >
                {Object.entries({ LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High', URGENT: 'Urgent', CRITICAL: 'Critical' }).map(([val, label]) => (
                  <option key={val} value={val}>{label}</option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Category</label>
              <select
                value={category}
                onChange={e => setCategory(e.target.value)}
                style={{ width: '100%', padding: '9px 10px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px', background: 'var(--bg)', color: category ? 'var(--text-primary)' : 'var(--text-muted)' }}
              >
                <option value="">Select category...</option>
                {AI_CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Order Number <span style={{ fontSize: '11px', fontWeight: 400, color: 'var(--text-muted)' }}>(optional)</span></label>
            <input
              value={orderNumber}
              onChange={e => setOrderNumber(e.target.value)}
              placeholder="e.g. ORD-12345"
              style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px', boxSizing: 'border-box' }}
            />
          </div>
        </div>

        <div style={{ display: 'flex', gap: '8px', paddingTop: '4px' }}>
          <button
            onClick={onClose}
            style={{ flex: 1, padding: '10px', background: 'var(--cream2)', border: '1px solid var(--card-border)', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={!subject.trim() || loading}
            style={{
              flex: 1, padding: '10px', background: 'var(--purple)', color: '#fff',
              border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600,
              cursor: subject.trim() && !loading ? 'pointer' : 'not-allowed',
              opacity: subject.trim() && !loading ? 1 : 0.5,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
            }}
          >
            {loading ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
            Create Ticket
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Tickets() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<TicketFilter>('open');
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [overrideCategory, setOverrideCategory] = useState('');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [aiVerdict, setAiVerdict] = useState<any>(null);
  const [loadingVerdict, setLoadingVerdict] = useState(false);
  const [showOverrideModal, setShowOverrideModal] = useState(false);
  const [showNewTicket, setShowNewTicket] = useState(false);
  const { success, error: toastError } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    const params: Record<string, unknown> = { page_size: 50 };
    if (filter === 'open')       params.status = 'OPEN,IN_PROGRESS';
    if (filter === 'pending_ai') params.has_ai_suggestion = true;
    if (filter === 'resolved')   params.status = 'RESOLVED,CLOSED';
    if (filter === 'escalated')  params.status = 'ESCALATED';
    api.tickets.list(params)
      .then((d: any) => setTickets(d.results || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  // Fetch AI verdict when ticket is selected
  useEffect(() => {
    if (selectedTicket) {
      const updated = tickets.find(t => t.id === selectedTicket.id);
      if (updated) setSelectedTicket(updated);
      
      // Load AI verdict
      setLoadingVerdict(true);
      api.tickets.getAIVerdict(String(selectedTicket.id))
        .then((data: any) => setAiVerdict(data))
        .catch(() => setAiVerdict(null))
        .finally(() => setLoadingVerdict(false));
    } else {
      setAiVerdict(null);
    }
  }, [selectedTicket?.id, tickets]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleConfirmAI = async (ticket: Ticket) => {
    setActionLoading('confirm');
    try {
      // POST /tickets/ai-overrides/ {override: false}
      await api.tickets.confirmVerdict(String(ticket.id));
      success('AI verdict confirmed — ticket resolved');
      setTickets(prev => prev.map(t => t.id === ticket.id ? { ...t, status: 'RESOLVED' as any } : t));
      setSelectedTicket(prev => prev ? { ...prev, status: 'RESOLVED' as any } : prev);
      setAiVerdict(null);
    } catch {
      toastError('Could not confirm AI verdict');
    } finally {
      setActionLoading(null);
    }
  };

  const handleOverrideAI = async (category: string, verdict: string, reason: string) => {
    if (!selectedTicket) return;
    setActionLoading('override');
    try {
      // POST /tickets/ai-overrides/ {override: true, action: verdict}
      await api.tickets.overrideVerdict(String(selectedTicket.id), verdict, reason);
      success('AI verdict overridden — ticket updated');
      setTickets(prev => prev.map(t => t.id === selectedTicket.id ? {
        ...t,
        ai_category: category as any,
        status: 'IN_PROGRESS' as any,
      } : t));
      setSelectedTicket(prev => prev ? {
        ...prev,
        ai_category: category as any,
        status: 'IN_PROGRESS' as any,
      } : prev);
      setShowOverrideModal(false);
      setAiVerdict(null);
    } catch {
      toastError('Override failed');
    } finally {
      setActionLoading(null);
    }
  };

  const handleEscalate = async (ticket: Ticket) => {
    if (!confirm('Escalate this ticket to a senior agent?')) return;
    setActionLoading('escalate');
    try {
      await api.tickets.escalate(String(ticket.id));
      success('Ticket escalated');
      setTickets(prev => prev.map(t => t.id === ticket.id ? { ...t, status: 'ESCALATED' as any } : t));
      setSelectedTicket(prev => prev ? { ...prev, status: 'ESCALATED' as any } : prev);
    } catch {
      toastError('Could not escalate ticket');
    } finally {
      setActionLoading(null);
    }
  };

  const isActionable = selectedTicket &&
    !(['CLOSED', 'RESOLVED', 'ESCALATED'] as string[]).includes(selectedTicket.status as string);

  const ticketAny = selectedTicket as any;

  const getConfidence = (t: any): number | null => {
    const raw = t?.ai_confidence ?? t?.ai_score ?? t?.confidence ?? null;
    return raw != null ? Number(raw) : null;
  };

  const getAICategoryConfig = (category: string) => {
    return AI_CATEGORIES.find(c => c.id === category) || AI_CATEGORIES[AI_CATEGORIES.length - 1];
  };

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '0', height: 'calc(100vh - 120px)' }}>
      {/* Filter bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', flexShrink: 0 }}>
        <div style={{ display: 'flex', gap: '4px', background: 'var(--card-bg)', borderRadius: '10px', padding: '4px', boxShadow: 'var(--shadow)' }}>
          {FILTER_TABS.map(tab => (
            <button key={tab.id} onClick={() => setFilter(tab.id)} style={{
              padding: '8px 14px', borderRadius: '8px', border: 'none', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
              background: filter === tab.id ? 'var(--purple)' : 'transparent',
              color: filter === tab.id ? '#fff' : 'var(--text-secondary)',
            }}>{tab.label}</button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button onClick={load} style={{ padding: '8px 14px', background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '8px', fontSize: '13px', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', boxShadow: 'var(--shadow)' }}>
            <RefreshCw size={13} /> Refresh
          </button>
          <button onClick={() => setShowNewTicket(true)} style={{ padding: '8px 16px', background: 'var(--purple)', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', boxShadow: 'var(--shadow)' }}>
            <Plus size={13} /> New Ticket
          </button>
        </div>
      </div>

      {/* Two-panel layout */}
      <div style={{ display: 'grid', gridTemplateColumns: selectedTicket ? '1fr 480px' : '1fr', gap: '16px', flex: 1, minHeight: 0 }}>

        {/* Left: ticket list table */}
        <div style={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', overflow: 'auto', display: 'flex', flexDirection: 'column' }}>
          {loading ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: '60px' }}>
              <Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} />
            </div>
          ) : tickets.length === 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flex: 1, padding: '60px', color: 'var(--text-muted)', gap: '8px' }}>
              <CheckCircle2 size={32} style={{ opacity: 0.3 }} />
              <p>No tickets in this view</p>
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead style={{ position: 'sticky', top: 0, zIndex: 1 }}>
                <tr>
                  {['ID', 'Subject', 'AI Category', 'Confidence', 'Status', 'Created'].map(h => (
                    <th key={h} style={{ padding: '11px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)', background: 'var(--cream2)', whiteSpace: 'nowrap' }}>{h}</th>
                  ))}
                  <th style={{ padding: '11px 16px', background: 'var(--cream2)', width: '28px' }} />
                </tr>
              </thead>
              <tbody>
                {tickets.map(t => {
                  const tAny = t as any;
                  const conf = getConfidence(tAny);
                  const isSelected = selectedTicket?.id === t.id;
                  const hasAI = tAny.ai_category || tAny.ai_classification;
                  const categoryConfig = hasAI ? getAICategoryConfig(tAny.ai_category || tAny.ai_classification) : null;
                  
                  return (
                    <tr
                      key={t.id}
                      onClick={() => setSelectedTicket(isSelected ? null : t)}
                      style={{
                        cursor: 'pointer',
                        borderBottom: '1px solid rgba(0,0,0,0.04)',
                        background: isSelected ? 'rgba(200,64,10,0.04)' : 'transparent',
                        borderLeft: `3px solid ${isSelected ? 'var(--purple)' : hasAI ? 'var(--blue)' : 'transparent'}`,
                        transition: 'background 0.1s',
                      }}
                      onMouseEnter={e => { if (!isSelected) e.currentTarget.style.background = 'rgba(0,0,0,0.015)'; }}
                      onMouseLeave={e => { if (!isSelected) e.currentTarget.style.background = 'transparent'; }}
                    >
                      <td style={{ padding: '12px 16px', fontFamily: 'var(--mono)', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                        {tAny.ticket_number || `#${t.id}`}
                      </td>
                      <td style={{ padding: '12px 16px', maxWidth: '220px' }}>
                        <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.subject}</div>
                        {t.priority && <PriorityBadge priority={t.priority} />}
                      </td>
                      <td style={{ padding: '12px 16px' }}>
                        {categoryConfig ? (
                          <span style={{ 
                            display: 'inline-flex', alignItems: 'center', gap: '4px',
                            fontSize: '10px', padding: '2px 8px', 
                            background: `${categoryConfig.color}15`, color: categoryConfig.color, 
                            borderRadius: '20px', fontWeight: 600 
                          }}>
                            <categoryConfig.icon size={10} />
                            {categoryConfig.label}
                          </span>
                        ) : <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>—</span>}
                      </td>
                      <td style={{ padding: '12px 16px' }}>
                        <ConfidenceBadge value={conf} />
                      </td>
                      <td style={{ padding: '12px 16px', whiteSpace: 'nowrap' }}>
                        <StatusBadge status={t.status} />
                      </td>
                      <td style={{ padding: '12px 16px', fontSize: '12px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                        {new Date(t.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
                      </td>
                      <td style={{ padding: '12px 8px' }}>
                        <ChevronRight size={14} style={{ color: 'var(--text-muted)', opacity: isSelected ? 1 : 0.4 }} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Right: slide-over detail panel */}
        {selectedTicket && (
          <div style={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>

            {/* Panel header */}
            <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(0,0,0,0.06)', flexShrink: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                <span style={{ fontFamily: 'var(--mono)', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                  {ticketAny.ticket_number || `#${selectedTicket.id}`}
                </span>
                <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                  <StatusBadge status={selectedTicket.status} />
                  <PriorityBadge priority={selectedTicket.priority || 'MEDIUM'} />
                  <button onClick={() => setSelectedTicket(null)} style={{ marginLeft: '4px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '18px', lineHeight: 1 }}>×</button>
                </div>
              </div>
              <h3 style={{ fontSize: '14px', fontWeight: 700, lineHeight: 1.4, margin: 0 }}>{selectedTicket.subject}</h3>
              {ticketAny.order_number && (
                <div
                  onClick={() => window.dispatchEvent(new CustomEvent('navigate', { detail: { view: 'orders', search: ticketAny.order_number } }))}
                  style={{ fontSize: '12px', color: 'var(--blue)', marginTop: '6px', cursor: 'pointer', fontFamily: 'var(--mono)' }}
                >
                  Order: {ticketAny.order_number} ↗
                </div>
              )}
            </div>

            {/* Customer strip */}
            {selectedTicket.customer && (
              <div style={{ padding: '10px 20px', borderBottom: '1px solid rgba(0,0,0,0.05)', display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
                <div style={{ width: '30px', height: '30px', borderRadius: '50%', background: 'var(--cream2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '11px', flexShrink: 0 }}>
                  {(selectedTicket.customer as any).first_name?.[0]}{(selectedTicket.customer as any).last_name?.[0]}
                </div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '12px' }}>
                    {(selectedTicket.customer as any).first_name} {(selectedTicket.customer as any).last_name}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{(selectedTicket.customer as any).phone}</div>
                </div>
              </div>
            )}

            {/* Scrollable body */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>

              {/* AI Verdict Banner */}
              {isActionable && aiVerdict && (
                <AIVerdictBanner
                  verdict={aiVerdict.verdict}
                  confidence={aiVerdict.confidence || 0}
                  reasoning={aiVerdict.reasoning || aiVerdict.suggestion || 'AI analyzed this ticket and recommends the above action.'}
                  onConfirm={() => handleConfirmAI(selectedTicket)}
                  onOverride={() => setShowOverrideModal(true)}
                  loading={actionLoading === 'confirm'}
                />
              )}

              {isActionable && loadingVerdict && (
                <div style={{ 
                  padding: '20px', background: 'var(--cream2)', borderRadius: '12px',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px',
                }}>
                  <Loader2 size={16} className="animate-spin" style={{ color: 'var(--purple)' }} />
                  <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>AI is analyzing this ticket...</span>
                </div>
              )}

              {/* Description */}
              <div>
                <div style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '6px', letterSpacing: '0.06em' }}>Description</div>
                <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.6, margin: 0 }}>
                  {selectedTicket.description || 'No description provided.'}
                </p>
              </div>

              {/* AI Classification (if exists but no verdict) */}
              {(ticketAny.ai_category || ticketAny.ai_classification) && !aiVerdict && (
                <div style={{ padding: '12px', background: 'rgba(59,130,246,0.04)', borderRadius: '8px', border: '1px solid rgba(59,130,246,0.12)' }}>
                  <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--blue)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.06em' }}>AI Classification</div>
                  {(ticketAny.ai_category || ticketAny.ai_classification) && (
                    <div style={{ marginBottom: '6px' }}>
                      <span style={{ fontSize: '13px', fontWeight: 600 }}>{ticketAny.ai_category || ticketAny.ai_classification}</span>
                    </div>
                  )}
                  <ConfidenceBar value={getConfidence(ticketAny)} />
                  {ticketAny.ai_suggestion && (
                    <p style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.5, marginTop: '8px', marginBottom: 0 }}>
                      {ticketAny.ai_suggestion}
                    </p>
                  )}
                </div>
              )}

              {/* Resolution (if any) */}
              {ticketAny.resolution && (
                <div style={{ padding: '12px', background: 'rgba(34,197,94,0.05)', borderRadius: '8px', border: '1px solid rgba(34,197,94,0.15)' }}>
                  <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--green)', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Resolution</div>
                  <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>{ticketAny.resolution}</p>
                </div>
              )}

              {/* Meta */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '12px' }}>
                <div style={{ padding: '8px', background: 'var(--cream2)', borderRadius: '6px' }}>
                  <div style={{ color: 'var(--text-muted)', marginBottom: '2px' }}>Created</div>
                  <div style={{ fontWeight: 600 }}>{new Date(selectedTicket.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</div>
                </div>
                {ticketAny.ticket_type && (
                  <div style={{ padding: '8px', background: 'var(--cream2)', borderRadius: '6px' }}>
                    <div style={{ color: 'var(--text-muted)', marginBottom: '2px' }}>Type</div>
                    <div style={{ fontWeight: 600 }}>{ticketAny.ticket_type || ticketAny.type}</div>
                  </div>
                )}
              </div>

              {/* Customer Timeline */}
              {selectedTicket.customer && (
                <div>
                  <div style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '10px', letterSpacing: '0.06em' }}>
                    Customer Timeline
                  </div>
                  <CustomerTimeline customerId={(selectedTicket.customer as any).id} />
                </div>
              )}
            </div>

            {/* Action footer */}
            {isActionable && (
              <div style={{ padding: '14px 20px', borderTop: '1px solid rgba(0,0,0,0.06)', display: 'flex', flexDirection: 'column', gap: '8px', flexShrink: 0 }}>

                {/* Manual Override Dropdown (fallback) */}
                <div style={{ display: 'flex', gap: '6px' }}>
                  <select
                    value={overrideCategory}
                    onChange={e => setOverrideCategory(e.target.value)}
                    style={{ flex: 1, padding: '9px 10px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '12px', background: 'var(--bg)', color: overrideCategory ? 'var(--text-primary)' : 'var(--text-muted)' }}
                  >
                    <option value="">Manual Classification...</option>
                    {AI_CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </select>
                  <button
                    onClick={() => handleOverrideAI(overrideCategory, 'escalate', 'Manual classification')}
                    disabled={!overrideCategory || actionLoading !== null}
                    style={{ padding: '9px 14px', background: overrideCategory ? 'rgba(200,64,10,0.1)' : 'var(--cream2)', color: overrideCategory ? 'var(--purple)' : 'var(--text-muted)', border: `1px solid ${overrideCategory ? 'rgba(200,64,10,0.2)' : 'var(--card-border)'}`, borderRadius: '8px', fontSize: '12px', fontWeight: 600, cursor: overrideCategory ? 'pointer' : 'default' }}
                  >
                    {actionLoading === 'override' ? <Loader2 size={13} className="animate-spin" /> : 'Apply'}
                  </button>
                </div>

                {/* Escalate */}
                <button
                  onClick={() => handleEscalate(selectedTicket)}
                  disabled={actionLoading !== null}
                  style={{ padding: '10px', background: 'var(--bg)', color: 'var(--red)', border: '1px solid rgba(239,68,68,0.25)', borderRadius: '8px', fontWeight: 600, fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', opacity: actionLoading ? 0.6 : 1 }}
                >
                  {actionLoading === 'escalate' ? <Loader2 size={14} className="animate-spin" /> : <ArrowUpCircle size={14} />}
                  Escalate to Senior Agent
                </button>
              </div>
            )}

            {/* Closed / resolved banner */}
            {!isActionable && selectedTicket && (
              <div style={{ padding: '14px 20px', borderTop: '1px solid rgba(0,0,0,0.06)', flexShrink: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 14px', background: 'var(--cream2)', borderRadius: '8px', fontSize: '12px', color: 'var(--text-muted)' }}>
                  <AlertTriangle size={14} />
                  This ticket is {selectedTicket.status.toLowerCase()} — no further actions available
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Override Modal */}
      {showOverrideModal && (
        <OverrideModal
          onClose={() => setShowOverrideModal(false)}
          onSubmit={handleOverrideAI}
          loading={actionLoading === 'override'}
        />
      )}

      {/* New Ticket Modal */}
      {showNewTicket && (
        <NewTicketModal
          onClose={() => setShowNewTicket(false)}
          onCreated={load}
        />
      )}
    </div>
  );
}
