import React, { useState, useEffect, useCallback } from 'react';
import {
  Bell, Plus, Edit2, Loader2, RefreshCw, X, Check, Zap, Eye,
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

const cardStyle = {
  background: 'var(--card-bg)', border: '1px solid var(--card-border)',
  borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', padding: '20px',
};

const btnPrimary = {
  padding: '8px 14px', background: 'var(--orange)', color: '#fff', border: 'none',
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
  border: '1px solid var(--card-border)', fontSize: '13px',
  background: 'var(--card-bg)', boxSizing: 'border-box' as const,
};

const CHANNELS = [
  { id: 'EMAIL',    label: 'Email',     bg: 'rgba(59,130,246,0.1)',  color: 'var(--blue)' },
  { id: 'SMS',      label: 'SMS',       bg: 'rgba(20,184,166,0.1)',  color: '#14b8a6' },
  { id: 'WHATSAPP', label: 'WhatsApp',  bg: 'rgba(34,197,94,0.1)',   color: 'var(--green)' },
  { id: 'PUSH',     label: 'Push',      bg: 'rgba(139,92,246,0.1)',  color: 'var(--purple)' },
];

const EVENT_TYPES = [
  'ORDER_CONFIRMED', 'ORDER_SHIPPED', 'ORDER_DELIVERED', 'ORDER_CANCELLED',
  'PAYMENT_RECEIVED', 'PAYMENT_FAILED', 'REFUND_PROCESSED',
  'RETURN_INITIATED', 'RETURN_APPROVED', 'RETURN_RECEIVED',
  'ABANDONED_CART', 'WELCOME', 'PASSWORD_RESET',
];

const SAMPLE_DATA: Record<string, string> = {
  customer_name: 'Priya Sharma',
  order_number: 'ORD-2024-001234',
  tracking_url: 'https://track.example.com/AWB123456789',
  order_total: '₹1,499',
  delivery_date: '18 Apr 2026',
  store_name: 'Nexus Store',
};

const VARIABLES = ['{{customer_name}}', '{{order_number}}', '{{tracking_url}}', '{{order_total}}', '{{delivery_date}}', '{{store_name}}'];

const renderPreview = (body: string) =>
  body.replace(/\{\{(\w+)\}\}/g, (_, key) => SAMPLE_DATA[key] || `[${key}]`);

const EMPTY_FORM = {
  name: '', channel: 'EMAIL', event: '', subject: '', body: '', is_active: true,
};

const NotificationsTab = () => {
  const [templates, setTemplates] = useState<any[]>([]);
  const [deliveryLogs, setDeliveryLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const { success, error: toastError } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [tRes, lRes] = await Promise.all([
        api.notifications.listTemplates({ page_size: 100 }).catch(() => ({ results: [] })),
        api.notifications.getDeliveryLogs({ page_size: 10 }).catch(() => ({ results: [] })),
      ]);
      setTemplates((tRes as any).results ?? []);
      setDeliveryLogs((lRes as any).results ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM });
    setShowPreview(false);
    setShowModal(true);
  };

  const openEdit = (t: any) => {
    setEditing(t);
    setForm({
      name: t.name || '',
      channel: t.channel || 'EMAIL',
      event: t.event || t.event_type || '',
      subject: t.subject || '',
      body: t.body || '',
      is_active: t.is_active ?? true,
    });
    setShowPreview(false);
    setShowModal(true);
  };

  const handleSave = async () => {
    if (!form.name || !form.event) return;
    setSaving(true);
    try {
      if (editing) {
        await api.notifications.updateTemplate(editing.id, form);
        success('Template updated');
      } else {
        await api.notifications.createTemplate(form);
        success('Template created');
      }
      setShowModal(false);
      load();
    } catch {
      toastError('Failed to save template');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (t: any) => {
    try {
      await api.notifications.updateTemplate(t.id, { is_active: !t.is_active });
      success(t.is_active ? 'Template disabled' : 'Template enabled');
      load();
    } catch {
      toastError('Failed to update template');
    }
  };

  // Group templates by event type
  const byEvent = templates.reduce<Record<string, any[]>>((acc, t) => {
    const key = t.event || t.event_type || 'Other';
    (acc[key] = acc[key] ?? []).push(t);
    return acc;
  }, {});

  const channelStyle = (ch: string) => {
    const c = CHANNELS.find((x) => x.id === ch);
    return c ? { bg: c.bg, color: c.color } : { bg: 'var(--cream2)', color: 'var(--text-muted)' };
  };

  const th = {
    padding: '10px 16px', textAlign: 'left' as const, fontSize: '11px',
    fontWeight: 600, textTransform: 'uppercase' as const, color: 'var(--text-muted)',
    background: 'var(--cream2)',
  };
  const td = { padding: '12px 16px', fontSize: '13px', borderBottom: '1px solid rgba(0,0,0,0.04)' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Notification Templates</h3>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button onClick={load} style={btnSecondary}><RefreshCw size={13} /> Refresh</button>
          <button onClick={openCreate} style={btnPrimary}><Plus size={14} /> Create Template</button>
        </div>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '48px' }}>
          <Loader2 size={24} className="animate-spin" style={{ color: 'var(--orange)' }} />
        </div>
      ) : templates.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>
          <Bell size={40} style={{ marginBottom: '12px', opacity: 0.4 }} />
          <p>No notification templates configured</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {Object.entries(byEvent).map(([event, items]) => (
            <div key={event}>
              <h4 style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: '8px' }}>
                {event.replace(/_/g, ' ')}
              </h4>
              <div style={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', overflow: 'hidden' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={th}>Name</th>
                      <th style={th}>Channel</th>
                      <th style={th}>Status</th>
                      <th style={{ ...th, textAlign: 'center' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((t: any) => {
                      const cs = channelStyle(t.channel);
                      return (
                        <tr key={t.id}>
                          <td style={{ ...td, fontWeight: 600 }}>{t.name}</td>
                          <td style={td}>
                            <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '20px', background: cs.bg, color: cs.color }}>
                              {t.channel}
                            </span>
                          </td>
                          <td style={td}>
                            <button
                              onClick={() => handleToggle(t)}
                              style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '12px', fontWeight: 600, color: t.is_active ? 'var(--green)' : 'var(--text-muted)', padding: 0 }}
                            >
                              {t.is_active ? '● Active' : '○ Inactive'}
                            </button>
                          </td>
                          <td style={{ ...td, textAlign: 'center' }}>
                            <button onClick={() => openEdit(t)} style={{ ...btnSecondary, padding: '4px 10px', fontSize: '11px', display: 'inline-flex' }}>
                              <Edit2 size={12} /> Edit
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Recent Delivery Logs */}
      {deliveryLogs.length > 0 && (
        <div style={cardStyle}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
            <h4 style={{ fontSize: '14px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Zap size={16} style={{ color: 'var(--orange)' }} /> Recent Delivery Logs
            </h4>
            <button onClick={load} style={{ ...btnSecondary, padding: '6px 12px', fontSize: '11px' }}>
              <RefreshCw size={12} /> Refresh
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {deliveryLogs.slice(0, 5).map((log: any) => (
              <div key={log.id} style={{ padding: '12px', background: 'var(--cream2)', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: log.status === 'delivered' ? 'var(--green)' : log.status === 'failed' ? 'var(--red)' : 'var(--amber)', flexShrink: 0 }} />
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 600 }}>{log.template_name || log.event_type}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{log.recipient}</div>
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <span style={{
                    fontSize: '10px', fontWeight: 700, padding: '2px 8px', borderRadius: '20px',
                    background: log.status === 'delivered' ? 'rgba(34,197,94,0.1)' : log.status === 'failed' ? 'rgba(239,68,68,0.1)' : 'rgba(245,158,11,0.1)',
                    color: log.status === 'delivered' ? 'var(--green)' : log.status === 'failed' ? 'var(--red)' : 'var(--amber)',
                  }}>
                    {log.status}
                  </span>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                    {log.created_at ? new Date(log.created_at).toLocaleString('en-IN') : '—'}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Edit / Create Modal */}
      {showModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: '#fff', borderRadius: 'var(--radius)', padding: '24px', width: '620px', maxWidth: '96vw', maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
              <h3 style={{ fontSize: '16px', fontWeight: 700 }}>{editing ? 'Edit Template' : 'Create Template'}</h3>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={() => setShowPreview(!showPreview)}
                  style={{ ...btnSecondary, padding: '6px 12px', fontSize: '12px' }}
                >
                  <Eye size={14} /> {showPreview ? 'Editor' : 'Preview'}
                </button>
                <button onClick={() => setShowModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}>
                  <X size={20} />
                </button>
              </div>
            </div>

            {showPreview ? (
              /* Preview pane */
              <div>
                <div style={{ marginBottom: '12px', padding: '10px 14px', background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.25)', borderRadius: '8px', fontSize: '12px', color: 'var(--text-secondary)' }}>
                  Preview uses sample data: {Object.entries(SAMPLE_DATA).map(([k, v]) => `{{${k}}} = "${v}"`).join(', ')}
                </div>
                {form.channel === 'EMAIL' && form.subject && (
                  <div style={{ marginBottom: '12px' }}>
                    <p style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>SUBJECT</p>
                    <p style={{ fontSize: '14px', fontWeight: 600 }}>{renderPreview(form.subject)}</p>
                  </div>
                )}
                <div style={{ padding: '16px', background: 'var(--cream2)', borderRadius: '8px', fontSize: '13px', lineHeight: 1.6, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                  {renderPreview(form.body) || <span style={{ color: 'var(--text-muted)' }}>No body content yet</span>}
                </div>
              </div>
            ) : (
              /* Editor */
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Template Name *</label>
                  <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} style={inp} placeholder="e.g. Order Confirmation — Email" />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Channel *</label>
                    <select value={form.channel} onChange={(e) => setForm((f) => ({ ...f, channel: e.target.value }))} style={inp}>
                      {CHANNELS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Event Type *</label>
                    <select value={form.event} onChange={(e) => setForm((f) => ({ ...f, event: e.target.value }))} style={inp}>
                      <option value="">Select event...</option>
                      {EVENT_TYPES.map((e) => <option key={e} value={e}>{e.replace(/_/g, ' ')}</option>)}
                    </select>
                  </div>
                </div>

                {form.channel === 'EMAIL' && (
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Subject Line</label>
                    <input value={form.subject} onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))} style={inp} placeholder="Your order {{order_number}} is confirmed!" />
                  </div>
                )}

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>
                    {form.channel === 'EMAIL' ? 'Body (HTML supported)' : 'Message'}
                  </label>
                  <textarea
                    value={form.body}
                    onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
                    rows={7}
                    style={{ ...inp, resize: 'vertical', fontFamily: form.channel === 'EMAIL' ? 'var(--mono)' : 'inherit', fontSize: '13px' }}
                    placeholder={form.channel === 'EMAIL'
                      ? '<p>Hi {{customer_name}}, your order {{order_number}} has been confirmed!</p>'
                      : 'Hi {{customer_name}}, your order {{order_number}} is confirmed. Track: {{tracking_url}}'}
                  />
                  <div style={{ marginTop: '6px', display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                    {VARIABLES.map((v) => (
                      <button
                        key={v}
                        onClick={() => setForm((f) => ({ ...f, body: f.body + v }))}
                        style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '4px', background: 'var(--cream2)', border: '1px solid var(--card-border)', cursor: 'pointer', fontFamily: 'var(--mono)', color: 'var(--blue)' }}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                  <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>Click a variable to insert it, or type directly.</p>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <input type="checkbox" id="tpl_active" checked={form.is_active} onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))} />
                  <label htmlFor="tpl_active" style={{ fontSize: '13px', cursor: 'pointer' }}>Template is active</label>
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: '8px', marginTop: '20px' }}>
              <button onClick={() => setShowModal(false)} style={{ ...btnSecondary, flex: 1, justifyContent: 'center' }}>Cancel</button>
              <button
                onClick={handleSave}
                disabled={!form.name || !form.event || saving}
                style={{ ...btnPrimary, flex: 1, justifyContent: 'center', opacity: form.name && form.event ? 1 : 0.5 }}
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                Save Template
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default NotificationsTab;
