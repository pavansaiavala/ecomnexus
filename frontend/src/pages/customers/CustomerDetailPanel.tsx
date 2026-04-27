import { useState, useEffect } from 'react';
import { X, Loader2, Trash2, Send, ShieldOff } from 'lucide-react';
import api from '../../services/api';
import { formatCurrency } from '../../utils/formatters';
import { useToast } from '../../contexts/ToastContext';

// ─── Types ─────────────────────────────────────────────────────────────────────

interface CustomerDetailPanelProps {
  customer: any;
  onClose: () => void;
  onUpdate: (updated: any) => void;
}

// ─── RFM badge map ─────────────────────────────────────────────────────────────

const RFM_CLASS: Record<string, string> = {
  CHAMPION: 'badge-pending',
  LOYAL:    'badge-delivered',
  AT_RISK:  'badge-cancelled',
  NEW:      'badge-confirmed',
  DORMANT:  'badge-processing',
};

const ORDER_STATUS_CLASS: Record<string, string> = {
  DELIVERED:  'badge-delivered',
  CANCELLED:  'badge-cancelled',
  PROCESSING: 'badge-processing',
  CONFIRMED:  'badge-confirmed',
  PENDING:    'badge-pending',
};

// ─── Order History Tab ─────────────────────────────────────────────────────────

function OrderHistoryTab({ customerId }: { customerId: string }) {
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api.orders.list({ customer_id: customerId, page_size: 20 })
      .then((d: any) => setOrders(d.results || []))
      .catch(() => setOrders([]))
      .finally(() => setLoading(false));
  }, [customerId]);

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}>
        <Loader2 size={20} className="animate-spin" style={{ color: 'var(--accent)' }} />
      </div>
    );
  }

  if (orders.length === 0) {
    return <div className="nx-table-state">No orders yet</div>;
  }

  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="data-table" style={{ fontSize: 13 }}>
        <thead>
          <tr>
            <th>Order #</th>
            <th>Date</th>
            <th>Status</th>
            <th style={{ textAlign: 'right' }}>Amount</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((o: any) => {
            const statusClass = ORDER_STATUS_CLASS[o.status] || 'badge-pending';
            return (
              <tr key={o.id}>
                <td style={{ fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--accent-dark)', fontSize: 12 }}>
                  {o.order_number}
                </td>
                <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                  {o.placed_at ? new Date(o.placed_at).toLocaleDateString('en-IN') : '—'}
                </td>
                <td>
                  <span className={`badge ${statusClass}`}>
                    <span className="badge-dot" />{o.status}
                  </span>
                </td>
                <td className="amount">{formatCurrency(o.grand_total || 0)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── Loyalty Tab ───────────────────────────────────────────────────────────────

function LoyaltyTab({ customer }: { customer: any }) {
  const tier = customer.loyalty_tier || '—';
  const points = (customer.loyalty_points || 0).toLocaleString('en-IN');
  const ltv = customer.lifetime_value_paise != null
    ? formatCurrency(customer.lifetime_value_paise / 100)
    : formatCurrency(customer.total_spent || 0);

  const tierColor: Record<string, string> = {
    GOLD: 'var(--lemon)',
    SILVER: '#9ca3af',
    PLATINUM: '#64748b',
    BRONZE: '#d97706',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <div style={{ background: 'var(--accent-soft)', borderRadius: 10, padding: 16 }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Points Balance</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--accent-dark)' }}>{points}</div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>pts</div>
        </div>
        <div style={{ background: 'var(--bg-secondary)', borderRadius: 10, padding: 16 }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Current Tier</div>
          <div style={{
            fontSize: 18,
            fontWeight: 800,
            color: tierColor[tier] || 'var(--text)',
          }}>{tier}</div>
        </div>
      </div>
      <div style={{ background: 'var(--bg-secondary)', borderRadius: 10, padding: 14 }}>
        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Lifetime Value</div>
        <div style={{ fontSize: 20, fontWeight: 700 }}>{ltv}</div>
      </div>
    </div>
  );
}

// ─── Notes Tab ────────────────────────────────────────────────────────────────

function NotesTab({ customerId }: { customerId: string }) {
  const [notes, setNotes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [noteText, setNoteText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const { success, error: toastError } = useToast();

  const loadNotes = () => {
    setLoading(true);
    api.customers.getNotes(customerId)
      .then((d: any) => setNotes(d.results || d || []))
      .catch(() => setNotes([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadNotes(); }, [customerId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAddNote = async () => {
    if (!noteText.trim()) return;
    setSubmitting(true);
    try {
      await api.customers.addNote(customerId, { text: noteText.trim() });
      setNoteText('');
      success('Note added');
      loadNotes();
    } catch {
      toastError('Failed to add note');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (noteId: string) => {
    setDeletingId(noteId);
    try {
      await api.customers.deleteNote(noteId);
      setNotes(prev => prev.filter((n: any) => String(n.id) !== noteId));
      success('Note deleted');
    } catch {
      toastError('Failed to delete note');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Add note */}
      <div style={{ background: 'var(--bg-secondary)', borderRadius: 10, padding: 14 }}>
        <label className="nx-label" style={{ marginBottom: 8, display: 'block' }}>Add Note</label>
        <textarea
          value={noteText}
          onChange={e => setNoteText(e.target.value)}
          placeholder="Type a note about this customer…"
          rows={3}
          className="nx-input"
          style={{ width: '100%', resize: 'vertical', boxSizing: 'border-box' }}
          onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleAddNote(); }}
        />
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
          <button
            onClick={handleAddNote}
            disabled={submitting || !noteText.trim()}
            className="nx-btn nx-btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            {submitting ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
            {submitting ? 'Saving…' : 'Add Note'}
          </button>
        </div>
      </div>

      {/* Notes list */}
      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 30 }}>
          <Loader2 size={18} className="animate-spin" style={{ color: 'var(--accent)' }} />
        </div>
      ) : notes.length === 0 ? (
        <div className="nx-table-state" style={{ padding: 20 }}>No notes yet</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {notes.map((note: any) => (
            <div key={note.id} style={{
              background: 'var(--bg-secondary)',
              borderRadius: 10,
              padding: 14,
              border: '1px solid var(--border-light)',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, flex: 1 }}>{note.text}</p>
                <button
                  onClick={() => handleDelete(String(note.id))}
                  disabled={deletingId === String(note.id)}
                  className="icon-btn"
                  style={{ flexShrink: 0, color: 'var(--red)' }}
                  title="Delete note"
                >
                  {deletingId === String(note.id)
                    ? <Loader2 size={13} className="animate-spin" />
                    : <Trash2 size={13} />}
                </button>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 6, fontSize: 11, color: 'var(--text-muted)' }}>
                {note.author_name && <span>{note.author_name}</span>}
                {note.author_name && note.created_at && <span>·</span>}
                {note.created_at && (
                  <span>{new Date(note.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── CustomerDetailPanel ───────────────────────────────────────────────────────

type PanelTab = 'overview' | 'orders' | 'loyalty' | 'notes';

export default function CustomerDetailPanel({ customer, onClose, onUpdate }: CustomerDetailPanelProps) {
  const [activeTab, setActiveTab] = useState<PanelTab>('overview');
  const [blocking, setBlocking] = useState(false);
  const [confirmState, setConfirmState] = useState<{ title: string; message: string; onConfirm: () => void } | null>(null);
  const { success, error: toastError } = useToast();

  const c = customer;
  const fullName = `${c.first_name || ''} ${c.last_name || ''}`.trim() || 'Customer';
  const initials = fullName.split(' ').map((n: string) => n[0]).join('').toUpperCase().slice(0, 2);
  const rfmClass = RFM_CLASS[c.rfm_segment] || 'badge-pending';
  const ltv = c.lifetime_value_paise != null
    ? formatCurrency(c.lifetime_value_paise / 100)
    : formatCurrency(c.total_spent || 0);

  const TABS: { value: PanelTab; label: string }[] = [
    { value: 'overview', label: 'Overview' },
    { value: 'orders',   label: 'Orders' },
    { value: 'loyalty',  label: 'Loyalty' },
    { value: 'notes',    label: 'Notes' },
  ];

  const handleBlock = () => {
    setConfirmState({
      title: 'Block Customer',
      message: `Block ${fullName}? They will not be able to place orders.`,
      onConfirm: async () => {
        setConfirmState(null);
        setBlocking(true);
        try {
          const updated = await api.customers.update(String(c.id), { is_blocked: true });
          success(`${fullName} has been blocked`);
          onUpdate(updated);
        } catch {
          toastError('Failed to block customer');
        } finally {
          setBlocking(false);
        }
      },
    });
  };

  return (
    <>
      {/* Backdrop */}
      <div
        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 49 }}
        onClick={onClose}
      />

      {/* Panel */}
      <div style={{
        position: 'fixed',
        top: 0,
        right: 0,
        width: 480,
        height: '100vh',
        background: 'var(--bg)',
        borderLeft: '1px solid var(--border)',
        zIndex: 50,
        display: 'flex',
        flexDirection: 'column',
        boxShadow: 'var(--shadow-lg)',
        overflowY: 'hidden',
      }}>

        {/* Header — purple gradient */}
        <div style={{
          padding: '20px 24px 16px',
          background: 'linear-gradient(135deg, var(--accent-dark) 0%, var(--accent) 100%)',
          color: '#fff',
          flexShrink: 0,
        }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
            {/* Avatar */}
            <div style={{
              width: 48,
              height: 48,
              borderRadius: '50%',
              background: 'rgba(255,255,255,0.2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: 16,
              color: '#fff',
              flexShrink: 0,
              border: '2px solid rgba(255,255,255,0.3)',
            }}>
              {initials}
            </div>

            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 700, fontSize: 16 }}>{fullName}</span>
                {c.rfm_segment && (
                  <span className={`badge ${rfmClass}`} style={{ background: 'rgba(255,255,255,0.15)', color: '#fff', border: '1px solid rgba(255,255,255,0.3)' }}>
                    <span className="badge-dot" />{c.rfm_segment.replace(/_/g, ' ')}
                  </span>
                )}
                {c.is_blocked && (
                  <span className="badge badge-cancelled">
                    <span className="badge-dot" />BLOCKED
                  </span>
                )}
              </div>
              {c.email && (
                <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.8)', marginTop: 3 }}>{c.email}</div>
              )}
              {c.phone && (
                <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.7)', marginTop: 1 }}>{c.phone}</div>
              )}
            </div>

            <button onClick={onClose} className="icon-btn" style={{ color: '#fff', flexShrink: 0 }}>
              <X size={16} />
            </button>
          </div>

          {/* LTV pill */}
          <div style={{ marginTop: 12, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ background: 'rgba(255,255,255,0.15)', borderRadius: 8, padding: '4px 12px', fontSize: 12 }}>
              <span style={{ opacity: 0.8 }}>Lifetime Value · </span>
              <span style={{ fontWeight: 700 }}>{ltv}</span>
            </div>
            {c.loyalty_tier && (
              <div style={{ background: 'rgba(255,255,255,0.15)', borderRadius: 8, padding: '4px 12px', fontSize: 12 }}>
                <span style={{ opacity: 0.8 }}>Tier · </span>
                <span style={{ fontWeight: 700 }}>{c.loyalty_tier}</span>
              </div>
            )}
          </div>
        </div>

        {/* Tab bar */}
        <div style={{ display: 'flex', borderBottom: '1px solid var(--border-light)', padding: '0 16px', flexShrink: 0, background: 'var(--bg)' }}>
          {TABS.map(t => (
            <button
              key={t.value}
              onClick={() => setActiveTab(t.value)}
              style={{
                padding: '12px 14px',
                border: 'none',
                background: 'none',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                color: activeTab === t.value ? 'var(--accent-dark)' : 'var(--text-secondary)',
                borderBottom: `2px solid ${activeTab === t.value ? 'var(--accent)' : 'transparent'}`,
                marginBottom: -1,
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab content */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px' }}>
          {activeTab === 'overview' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                {[
                  { label: 'Total Orders', value: c.total_orders ?? 0 },
                  { label: 'Total Spent', value: formatCurrency(c.total_spent || 0) },
                  { label: 'Avg Order Value', value: formatCurrency(c.total_orders ? (c.total_spent / c.total_orders) : 0) },
                  { label: 'Loyalty Points', value: `${(c.loyalty_points || 0).toLocaleString('en-IN')} pts` },
                  { label: 'Member Since', value: c.created_at ? new Date(c.created_at).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : '—' },
                  { label: 'Last Order', value: c.last_order_at ? new Date(c.last_order_at).toLocaleDateString('en-IN') : '—' },
                ].map((s, i) => (
                  <div key={i} style={{ background: 'var(--bg-secondary)', borderRadius: 10, padding: 14 }}>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>{s.label}</div>
                    <div style={{ fontSize: 16, fontWeight: 700 }}>{s.value}</div>
                  </div>
                ))}
              </div>

              {c.company_name && (
                <div style={{ background: 'var(--bg-secondary)', borderRadius: 10, padding: 14 }}>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Company</div>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>{c.company_name}</div>
                  {c.gstin && <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2, fontFamily: 'var(--mono)' }}>GSTIN: {c.gstin}</div>}
                </div>
              )}

              {c.tags?.length > 0 && (
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 8 }}>Tags</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {c.tags.map((tag: string) => <span key={tag} className="pill">{tag}</span>)}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'orders' && <OrderHistoryTab customerId={String(c.id)} />}
          {activeTab === 'loyalty' && <LoyaltyTab customer={c} />}
          {activeTab === 'notes' && <NotesTab customerId={String(c.id)} />}
        </div>

        {/* Actions row */}
        <div style={{
          padding: '14px 24px',
          borderTop: '1px solid var(--border-light)',
          flexShrink: 0,
          background: 'var(--bg)',
          display: 'flex',
          gap: 10,
          alignItems: 'center',
        }}>
          <button
            onClick={handleBlock}
            disabled={blocking || c.is_blocked}
            className="nx-btn"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              color: c.is_blocked ? 'var(--text-muted)' : 'var(--red)',
              borderColor: c.is_blocked ? 'var(--border-light)' : 'var(--red)',
              opacity: c.is_blocked ? 0.6 : 1,
            }}
          >
            {blocking ? <Loader2 size={13} className="animate-spin" /> : <ShieldOff size={13} />}
            {c.is_blocked ? 'Already Blocked' : 'Block Customer'}
          </button>
          <button onClick={onClose} className="nx-btn" style={{ marginLeft: 'auto' }}>Close</button>
        </div>

        {confirmState && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', zIndex: 1000 }}>
            <div role="dialog" aria-modal={true} style={{ background: 'var(--bg)', borderRadius: '16px', width: '100%', maxWidth: '360px', textAlign: 'center', padding: '24px' }}>
              <h3 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '8px' }}>{confirmState.title}</h3>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '24px' }}>{confirmState.message}</p>
              <div style={{ display: 'flex', gap: '12px' }}>
                <button onClick={() => setConfirmState(null)} style={{ flex: 1, padding: '9px 16px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg)', cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}>Cancel</button>
                <button onClick={confirmState.onConfirm} style={{ flex: 1, padding: '9px 16px', borderRadius: '8px', border: 'none', background: 'var(--red)', color: '#fff', cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}>Confirm</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
