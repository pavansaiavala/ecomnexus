import { useState, useEffect, useCallback } from 'react';
import {
  Loader2, RefreshCw, Store, IndianRupee, Users, ShoppingBag,
  Plus, X, ArrowDownCircle, ArrowUpCircle, Lock,
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';
import POSTerminal from './POSTerminal';

// ─── Types ──────────────────────────────────────────────────────

interface POSSession {
  id: string;
  terminal_name?: string;
  cashier_name?: string;
  opened_at?: string;
  closed_at?: string | null;
  status?: 'OPEN' | 'CLOSED' | 'RECONCILED';
  total_sales?: number;
  transaction_count?: number;
  opening_float?: number;
  closing_float?: number;
}

interface ClickCollectOrder {
  id: string;
  order_number: string;
  customer_name?: string;
  items_count?: number;
  pickup_deadline?: string;
  status?: string;
}

type Tab = 'sessions' | 'active' | 'clickcollect';

// ─── OpenSessionModal ────────────────────────────────────────────

interface OpenSessionModalProps {
  onClose: () => void;
  onCreated: (session: POSSession) => void;
}

function OpenSessionModal({ onClose, onCreated }: OpenSessionModalProps) {
  const toast = useToast();
  const [form, setForm] = useState({ terminal_name: '', opening_float: '' });
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const paise = Math.round(parseFloat(form.opening_float || '0') * 100);
      const session: any = await api.pos.createSession({
        terminal_name: form.terminal_name,
        cash_opening_paise: paise,
      });
      toast.success('Session opened successfully');
      onCreated(session);
    } catch (err: any) {
      const errMsg = err?.response?.data?.error?.message || err?.message || 'Failed to open session';
      toast.error(errMsg);
    } finally {
      setSaving(false);
    }
  };

  const field = (label: string, key: keyof typeof form, type = 'text', placeholder = '') => (
    <div>
      <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>{label}</label>
      <input
        type={type}
        value={form[key]}
        onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
        placeholder={placeholder}
        style={{ width: '100%', padding: '8px 12px', border: '1px solid var(--border-light)', borderRadius: '8px', fontSize: '13px', background: 'var(--bg)', color: 'var(--text-primary)', boxSizing: 'border-box' }}
      />
    </div>
  );

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,10,30,0.28)', backdropFilter: 'blur(3px)', zIndex: 9000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div role="dialog" aria-modal={true} style={{ background: 'var(--bg)', borderRadius: '16px', padding: '28px', width: '420px', maxWidth: '95vw' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)' }}>Open New Session</div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}><X size={18} /></button>
        </div>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {field('Terminal / Store Name', 'terminal_name', 'text', 'e.g. Counter 1')}
          {field('Opening Float (₹)', 'opening_float', 'number', '0.00')}
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '4px' }}>
            <button type="button" onClick={onClose} className="nx-btn" disabled={saving}>Cancel</button>
            <button type="submit" className="nx-btn primary" disabled={saving}>
              {saving ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
              Open Session
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── CashMovementModal ───────────────────────────────────────────

interface CashMovementModalProps {
  sessionId: string;
  onClose: () => void;
}

function CashMovementModal({ sessionId, onClose }: CashMovementModalProps) {
  const toast = useToast();
  const [form, setForm] = useState({ amount: '', type: 'IN' as 'IN' | 'OUT', reason: '' });
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const paise = Math.round(parseFloat(form.amount || '0') * 100);
      await api.pos.cashMovement(sessionId, { amount_paise: paise, type: form.type, reason: form.reason });
      toast.success(`Cash ${form.type === 'IN' ? 'in' : 'out'} recorded`);
      onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to record cash movement');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,10,30,0.28)', backdropFilter: 'blur(3px)', zIndex: 9000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div role="dialog" aria-modal={true} style={{ background: 'var(--bg)', borderRadius: '16px', padding: '28px', width: '380px', maxWidth: '95vw' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <div style={{ fontSize: '16px', fontWeight: 700 }}>Cash Movement</div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}><X size={18} /></button>
        </div>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Type</label>
            <div style={{ display: 'flex', gap: '10px' }}>
              {(['IN', 'OUT'] as const).map(t => (
                <button key={t} type="button" onClick={() => setForm(f => ({ ...f, type: t }))}
                  style={{ flex: 1, padding: '8px', borderRadius: '8px', border: '2px solid', fontSize: '13px', fontWeight: 600, cursor: 'pointer', background: form.type === t ? (t === 'IN' ? 'var(--green-light)' : 'var(--red-light)') : 'var(--bg-secondary)', borderColor: form.type === t ? (t === 'IN' ? 'var(--green-dark)' : 'var(--red-dark)') : 'var(--border-light)', color: form.type === t ? (t === 'IN' ? 'var(--green-dark)' : 'var(--red-dark)') : 'var(--text-secondary)' }}>
                  {t === 'IN' ? 'Cash In' : 'Cash Out'}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Amount (₹)</label>
            <input type="number" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} placeholder="0.00" required
              style={{ width: '100%', padding: '8px 12px', border: '1px solid var(--border-light)', borderRadius: '8px', fontSize: '13px', background: 'var(--bg)', color: 'var(--text-primary)', boxSizing: 'border-box' }} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Reason</label>
            <input type="text" value={form.reason} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} placeholder="e.g. Petty cash" required
              style={{ width: '100%', padding: '8px 12px', border: '1px solid var(--border-light)', borderRadius: '8px', fontSize: '13px', background: 'var(--bg)', color: 'var(--text-primary)', boxSizing: 'border-box' }} />
          </div>
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '4px' }}>
            <button type="button" onClick={onClose} className="nx-btn" disabled={saving}>Cancel</button>
            <button type="submit" className="nx-btn primary" disabled={saving}>
              {saving ? <Loader2 size={13} className="animate-spin" /> : null} Confirm
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── CloseSessionModal ───────────────────────────────────────────

interface CloseSessionModalProps {
  session: POSSession;
  onClose: () => void;
  onClosed: () => void;
}

function CloseSessionModal({ session, onClose, onClosed }: CloseSessionModalProps) {
  const toast = useToast();
  const [form, setForm] = useState({ closing_float: '', notes: '' });
  const [saving, setSaving] = useState(false);

  const expectedCash = (session.opening_float || 0) + (session.total_sales || 0);
  const enteredFloat = parseFloat(form.closing_float || '0') || 0;
  const variance = enteredFloat - expectedCash / 100;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const paise = Math.round(enteredFloat * 100);
      await api.pos.closeSession(session.id, { cash_closing_paise: paise, notes: form.notes });
      toast.success('Session closed successfully');
      onClosed();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to close session');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,10,30,0.28)', backdropFilter: 'blur(3px)', zIndex: 9000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div role="dialog" aria-modal={true} style={{ background: 'var(--bg)', borderRadius: '16px', padding: '28px', width: '400px', maxWidth: '95vw' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <div style={{ fontSize: '16px', fontWeight: 700 }}>Close Session</div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}><X size={18} /></button>
        </div>
        <div style={{ background: 'var(--bg-secondary)', borderRadius: '10px', padding: '14px', marginBottom: '16px', fontSize: '13px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
            <span style={{ color: 'var(--text-muted)' }}>Expected cash</span>
            <span style={{ fontWeight: 600 }}>₹{(expectedCash / 100).toFixed(2)}</span>
          </div>
          {form.closing_float && (
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Variance</span>
              <span style={{ fontWeight: 700, color: variance === 0 ? 'var(--green-dark)' : variance > 0 ? 'var(--green-dark)' : 'var(--red-dark)' }}>
                {variance >= 0 ? '+' : ''}₹{variance.toFixed(2)}
              </span>
            </div>
          )}
        </div>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Closing Float (₹)</label>
            <input type="number" value={form.closing_float} onChange={e => setForm(f => ({ ...f, closing_float: e.target.value }))} placeholder="0.00" required
              style={{ width: '100%', padding: '8px 12px', border: '1px solid var(--border-light)', borderRadius: '8px', fontSize: '13px', background: 'var(--bg)', color: 'var(--text-primary)', boxSizing: 'border-box' }} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Notes</label>
            <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2}
              style={{ width: '100%', padding: '8px 12px', border: '1px solid var(--border-light)', borderRadius: '8px', fontSize: '13px', background: 'var(--bg)', color: 'var(--text-primary)', boxSizing: 'border-box', resize: 'vertical' }} />
          </div>
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '4px' }}>
            <button type="button" onClick={onClose} className="nx-btn" disabled={saving}>Cancel</button>
            <button type="submit" className="nx-btn" style={{ background: 'var(--red-light)', color: 'var(--red-dark)', border: '1px solid var(--red-light)' }} disabled={saving}>
              {saving ? <Loader2 size={13} className="animate-spin" /> : <Lock size={13} />} Close Session
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── ClickCollectTab ─────────────────────────────────────────────

function ClickCollectTab() {
  const toast = useToast();
  const [orders, setOrders] = useState<ClickCollectOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [pickingUp, setPickingUp] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await api.pos.listClickCollect({ status: 'READY_FOR_PICKUP' });
      setOrders(res.results || res || []);
    } catch {
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handlePickup = async (id: string) => {
    setPickingUp(id);
    try {
      await api.pos.markPickedUp(id);
      toast.success('Order marked as picked up');
      load();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to mark picked up');
    } finally {
      setPickingUp(null);
    }
  };

  if (loading) return (
    <div style={{ padding: '24px' }}>
      {[0, 1, 2].map(i => <div key={i} className="nx-skeleton" style={{ height: '48px', borderRadius: '8px', marginBottom: '8px' }} />)}
    </div>
  );

  if (orders.length === 0) return (
    <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
      <ShoppingBag size={36} style={{ opacity: 0.3, margin: '0 auto 10px' }} />
      <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>No orders ready for pickup</div>
      <div style={{ fontSize: '12px', marginTop: '4px' }}>Click & Collect orders awaiting customer pickup will appear here</div>
    </div>
  );

  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-light)' }}>
          {['Order #', 'Customer', 'Items', 'Pickup Deadline', ''].map(h => (
            <th key={h} style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {orders.map(o => (
          <tr key={o.id} style={{ borderBottom: '1px solid var(--border-light)' }}>
            <td style={{ padding: '13px 16px', fontSize: '13px', fontWeight: 600 }}>{o.order_number}</td>
            <td style={{ padding: '13px 16px', fontSize: '13px', color: 'var(--text-secondary)' }}>{o.customer_name || '—'}</td>
            <td style={{ padding: '13px 16px', fontSize: '13px' }}>{o.items_count ?? '—'}</td>
            <td style={{ padding: '13px 16px', fontSize: '12px', color: 'var(--text-muted)' }}>
              {o.pickup_deadline ? new Date(o.pickup_deadline).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }) : '—'}
            </td>
            <td style={{ padding: '13px 16px' }}>
              <button className="nx-btn primary" onClick={() => handlePickup(o.id)} disabled={pickingUp === o.id}
                style={{ fontSize: '12px', padding: '5px 12px' }}>
                {pickingUp === o.id ? <Loader2 size={12} className="animate-spin" /> : null} Mark Picked Up
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ─── Main POS Page ───────────────────────────────────────────────

export default function POS() {
  const toast = useToast();
  const [sessions, setSessions] = useState<POSSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeSession, setActiveSession] = useState<POSSession | null>(null);
  const [tab, setTab] = useState<Tab>('sessions');

  // Modal state
  const [showOpenModal, setShowOpenModal] = useState(false);
  const [showCashModal, setShowCashModal] = useState(false);
  const [showCloseModal, setShowCloseModal] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await api.pos.listSessions();
      const all: POSSession[] = res.results || res || [];
      setSessions(all);
      const open = all.find(s => s.status === 'OPEN') || null;
      setActiveSession(open);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load POS sessions');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openCount = sessions.filter(s => s.status === 'OPEN').length;
  const closedCount = sessions.filter(s => s.status === 'CLOSED' || s.status === 'RECONCILED').length;
  const totalSales = sessions.reduce((sum, s) => sum + (s.total_sales || 0), 0);
  const txCount = sessions.reduce((sum, s) => sum + (s.transaction_count || 0), 0);

  const handleSessionCreated = (session: POSSession) => {
    setActiveSession(session);
    setShowOpenModal(false);
    setTab('active');
    load();
  };

  const handleSessionClosed = () => {
    setShowCloseModal(false);
    setActiveSession(null);
    setTab('sessions');
    load();
  };

  const TAB_STYLE = (active: boolean): React.CSSProperties => ({
    padding: '8px 18px',
    fontSize: '13px',
    fontWeight: 600,
    borderRadius: '8px',
    border: 'none',
    cursor: 'pointer',
    background: active ? 'var(--accent)' : 'transparent',
    color: active ? '#fff' : 'var(--text-secondary)',
    transition: 'all 0.15s',
  });

  return (
    <div className="animate-fade-in" style={{ padding: '24px 28px 40px' }}>
      <div className="nx-page-head">
        <div>
          <div className="nx-page-title">Point of Sale</div>
          <div className="nx-page-sub">Manage POS terminal sessions, cash reconciliation and in-store sales</div>
        </div>
        <div className="nx-page-actions">
          <button className="nx-btn" onClick={load}><RefreshCw size={13} /> Refresh</button>
          {!activeSession && (
            <button className="nx-btn primary" onClick={() => setShowOpenModal(true)}>
              <Plus size={13} /> Open New Session
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="nx-kpi-grid">
        {[
          { label: 'Open Sessions', value: openCount, icon: Store, tone: 'green' },
          { label: 'Closed Today', value: closedCount, icon: Users, tone: 'blue' },
          { label: 'Total Sales', value: `₹${(totalSales / 100).toLocaleString('en-IN')}`, icon: IndianRupee, tone: 'purple' },
          { label: 'Transactions', value: txCount, icon: ShoppingBag, tone: 'lemon' },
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

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '6px', marginBottom: '20px', background: 'var(--bg-secondary)', padding: '6px', borderRadius: '12px', width: 'fit-content' }}>
        <button style={TAB_STYLE(tab === 'sessions')} onClick={() => setTab('sessions')}>Sessions</button>
        <button style={TAB_STYLE(tab === 'active')} onClick={() => setTab('active')}>
          Active Session{activeSession ? ` — ${activeSession.terminal_name || 'Terminal'}` : ''}
        </button>
        <button style={TAB_STYLE(tab === 'clickcollect')} onClick={() => setTab('clickcollect')}>Click &amp; Collect</button>
      </div>

      {/* Sessions Tab */}
      {tab === 'sessions' && (
        <div className="nx-card">
          <div className="nx-card-head">
            <div>
              <div className="nx-card-title">POS Sessions</div>
              <div className="nx-card-sub">Terminal activity and cash reconciliation</div>
            </div>
          </div>
          <div className="nx-card-body p0">
            {loading ? (
              <div style={{ padding: '24px' }}>
                {[0, 1, 2].map(i => (
                  <div key={i} className="nx-skeleton" style={{ height: '48px', borderRadius: '8px', marginBottom: '8px' }} />
                ))}
              </div>
            ) : sessions.length === 0 ? (
              <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
                <Store size={36} style={{ opacity: 0.3, margin: '0 auto 10px' }} />
                <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>No POS sessions yet</div>
                <div style={{ fontSize: '12px', marginTop: '4px' }}>Open a terminal to start recording in-store sales</div>
                <button className="nx-btn primary" style={{ marginTop: '14px' }} onClick={() => setShowOpenModal(true)}>
                  <Plus size={13} /> Open First Session
                </button>
              </div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-light)' }}>
                    {['Terminal', 'Cashier', 'Opened', 'Closed', 'Status', 'Sales', 'Transactions'].map(h => (
                      <th key={h} style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sessions.map(s => {
                    const isOpen = s.status === 'OPEN';
                    const tone = isOpen ? 'green' : s.status === 'RECONCILED' ? 'purple' : 'blue';
                    return (
                      <tr key={s.id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                        <td style={{ padding: '13px 16px', fontSize: '13px', fontWeight: 600 }}>{s.terminal_name || '—'}</td>
                        <td style={{ padding: '13px 16px', fontSize: '13px', color: 'var(--text-secondary)' }}>{s.cashier_name || '—'}</td>
                        <td style={{ padding: '13px 16px', fontSize: '12px', color: 'var(--text-muted)' }}>{s.opened_at ? new Date(s.opened_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }) : '—'}</td>
                        <td style={{ padding: '13px 16px', fontSize: '12px', color: 'var(--text-muted)' }}>{s.closed_at ? new Date(s.closed_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }) : '—'}</td>
                        <td style={{ padding: '13px 16px' }}>
                          <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 9px', borderRadius: '20px', background: `var(--${tone}-light)`, color: `var(--${tone}-dark)` }}>{s.status || 'UNKNOWN'}</span>
                        </td>
                        <td style={{ padding: '13px 16px', fontSize: '13px', fontFamily: 'var(--mono)', fontWeight: 600 }}>₹{((s.total_sales || 0) / 100).toLocaleString('en-IN')}</td>
                        <td style={{ padding: '13px 16px', fontSize: '13px' }}>{s.transaction_count || 0}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Active Session Tab */}
      {tab === 'active' && (
        <>
          {!activeSession ? (
            <div className="nx-card">
              <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
                <Store size={36} style={{ opacity: 0.3, margin: '0 auto 10px' }} />
                <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>No active session</div>
                <div style={{ fontSize: '12px', marginTop: '4px' }}>Open a session to start selling</div>
                <button className="nx-btn primary" style={{ marginTop: '14px' }} onClick={() => setShowOpenModal(true)}>
                  <Plus size={13} /> Open New Session
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Session Info Bar */}
              <div className="nx-card" style={{ marginBottom: '16px' }}>
                <div style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                  <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Terminal</div>
                      <div style={{ fontSize: '14px', fontWeight: 700 }}>{activeSession.terminal_name || '—'}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Cashier</div>
                      <div style={{ fontSize: '14px', fontWeight: 700 }}>{activeSession.cashier_name || '—'}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Opened</div>
                      <div style={{ fontSize: '13px' }}>{activeSession.opened_at ? new Date(activeSession.opened_at).toLocaleString('en-IN', { timeStyle: 'short', dateStyle: 'short' }) : '—'}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Sales Total</div>
                      <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--green-dark)' }}>₹{((activeSession.total_sales || 0) / 100).toLocaleString('en-IN')}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button className="nx-btn" onClick={() => setShowCashModal(true)}>
                      <ArrowDownCircle size={13} /> Cash In
                    </button>
                    <button className="nx-btn" onClick={() => setShowCashModal(true)}>
                      <ArrowUpCircle size={13} /> Cash Out
                    </button>
                    <button className="nx-btn" style={{ color: 'var(--red-dark)', borderColor: 'var(--red-light)' }} onClick={() => setShowCloseModal(true)}>
                      <Lock size={13} /> Close Session
                    </button>
                  </div>
                </div>
              </div>
              {/* POS Terminal */}
              <POSTerminal session={activeSession} onSaleComplete={load} />
            </>
          )}
        </>
      )}

      {/* Click & Collect Tab */}
      {tab === 'clickcollect' && (
        <div className="nx-card">
          <div className="nx-card-head">
            <div>
              <div className="nx-card-title">Click &amp; Collect</div>
              <div className="nx-card-sub">Orders ready for in-store pickup</div>
            </div>
          </div>
          <div className="nx-card-body p0">
            <ClickCollectTab />
          </div>
        </div>
      )}

      {/* Modals */}
      {showOpenModal && (
        <OpenSessionModal onClose={() => setShowOpenModal(false)} onCreated={handleSessionCreated} />
      )}
      {showCashModal && activeSession && (
        <CashMovementModal sessionId={activeSession.id} onClose={() => setShowCashModal(false)} />
      )}
      {showCloseModal && activeSession && (
        <CloseSessionModal session={activeSession} onClose={() => setShowCloseModal(false)} onClosed={handleSessionClosed} />
      )}
    </div>
  );
}
