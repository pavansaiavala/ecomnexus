import React, { useState, useEffect, useCallback } from 'react';
import {
  Settings as SettingsIcon, CreditCard, Activity, Code, IndianRupee,
  History, Plus, Loader2, CheckCircle2, XCircle,
  Copy, Key, Globe, ArrowRight, Trash2, Check,
  AlertCircle, Search, Clock, User, Filter, Puzzle,
  Store, Tag, Truck, RotateCcw, Users, BarChart3,
  Link as LinkIcon, UserCheck, ShoppingBag, FileText, RefreshCw,
  Bell, Shield, ToggleLeft, Eye, EyeOff, Webhook,
  Terminal, ChevronDown, ChevronRight, Zap, X, Brain, Edit2, ShieldCheck,
  GitBranch, Workflow
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';
import SecurityTab from './SecurityTab';
import AuditTab from './AuditTab';
import AIDecisionsTab from './AIDecisionsTab';
import IntegrationsTab from './IntegrationsTab';
import NotificationsTab from './NotificationsTab';
import FeatureFlagsTab from './FeatureFlagsTab';
import PrivacyCenter from './PrivacyCenter';
import FlowsPage from '../flows/Flows';
import WorkflowsPage from '../workflows/Workflows';

type SettingsTab = 'finance' | 'workflows' | 'flows' | 'developers' | 'audit' | 'modules' | 'notifications' | 'security' | 'feature_flags' | 'ai_decisions' | 'integrations' | 'privacy';

const inp = {
  width: '100%', padding: '10px 12px', borderRadius: '8px',
  border: '1px solid var(--card-border)', fontSize: '13px',
  background: 'var(--card-bg)'
};

const cardStyle = {
  background: 'var(--card-bg)', border: '1px solid var(--card-border)',
  borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', padding: '20px'
};

const btnPrimary = {
  padding: '8px 14px', background: 'var(--grad-sun-veggie)', color: '#fff', border: 'none',
  borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
  display: 'flex', alignItems: 'center', gap: '6px',
};

const btnSecondary = {
  padding: '8px 14px', background: 'var(--card-bg)', border: '1px solid var(--card-border)',
  borderRadius: '8px', fontSize: '13px', color: 'var(--text-secondary)', cursor: 'pointer',
  display: 'flex', alignItems: 'center', gap: '6px',
};

// ─── Finance Settings Tab ─────────────────────────────────────────────────────
const FinanceTab = () => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const { success, error: toastError } = useToast();
  const [form, setForm] = useState({
    company_name: '', company_gstin: '', invoice_prefix: `INV-${new Date().getFullYear()}-`,
    next_invoice_number: '1001', default_currency: 'INR', fiscal_year_start: 'April',
    gst_enabled: true, gst_rate_cgst: '9', gst_rate_sgst: '9', gst_rate_igst: '18',
  });

  useEffect(() => {
    api.settings.get('finance').then((data: any) => {
      if (data && Object.keys(data).length > 0) {
        setForm(prev => ({ ...prev, ...data }));
      }
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.settings.set('finance', form);
      success('Finance settings saved');
    } catch (e: any) {
      toastError('Failed', e.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}><Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} /></div>;

  return (
    <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '800px' }}>
      <div style={cardStyle}>
        <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CreditCard size={18} style={{ color: 'var(--purple)' }} /> Company & Invoice
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '16px' }}>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Company Name</label>
            <input value={form.company_name} onChange={e => setForm({ ...form, company_name: e.target.value })} style={inp} placeholder="Nexus Commerce Pvt Ltd" />
          </div>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>GSTIN</label>
            <input value={form.company_gstin} onChange={e => setForm({ ...form, company_gstin: e.target.value })} style={inp} placeholder="29AABCT1332L1ZX" maxLength={15} />
          </div>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Invoice Prefix</label>
            <input value={form.invoice_prefix} onChange={e => setForm({ ...form, invoice_prefix: e.target.value })} style={inp} />
          </div>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Next Invoice #</label>
            <input type="number" value={form.next_invoice_number} onChange={e => setForm({ ...form, next_invoice_number: e.target.value })} style={inp} />
          </div>
        </div>
      </div>

      <div style={cardStyle}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
          <h3 style={{ fontSize: '14px', fontWeight: 600 }}>GST Configuration</h3>
          <button
            type="button"
            onClick={() => setForm({ ...form, gst_enabled: !form.gst_enabled })}
            style={{
              width: '44px', height: '24px', borderRadius: '12px', padding: '2px',
              background: form.gst_enabled ? 'var(--green)' : 'var(--text-muted)',
              border: 'none', cursor: 'pointer', transition: 'all 0.2s'
            }}
          >
            <div style={{
              width: '20px', height: '20px', borderRadius: '50%', background: 'var(--bg)',
              transform: form.gst_enabled ? 'translateX(20px)' : 'translateX(0)', transition: 'transform 0.2s'
            }} />
          </button>
        </div>
        {form.gst_enabled && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px' }}>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>CGST %</label>
              <input type="number" step="0.5" value={form.gst_rate_cgst} onChange={e => setForm({ ...form, gst_rate_cgst: e.target.value })} style={inp} />
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>SGST %</label>
              <input type="number" step="0.5" value={form.gst_rate_sgst} onChange={e => setForm({ ...form, gst_rate_sgst: e.target.value })} style={inp} />
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>IGST %</label>
              <input type="number" value={Number(form.gst_rate_cgst) + Number(form.gst_rate_sgst)} disabled style={{ ...inp, background: 'var(--cream2)' }} />
            </div>
          </div>
        )}
      </div>

      <button type="submit" disabled={saving} style={{
        padding: '12px 24px', background: 'var(--grad-sun-veggie)', color: '#fff', border: 'none',
        borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', display: 'flex',
        alignItems: 'center', gap: '8px', alignSelf: 'flex-start'
      }}>
        {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Save Settings
      </button>
    </form>
  );
};

// ─── Workflows Tab ────────────────────────────────────────────────────────────
const WorkflowsTab = () => {
  const [rules, setRules] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const { success, error: toastError } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.workflows.list().catch(() => ({ results: [] }));
      const list = (data as any).results ?? (Array.isArray(data) ? data : []);
      setRules(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleToggle = async (id: string, current: boolean) => {
    try {
      await api.workflows.update(id, { is_active: !current });
      success('Workflow rule updated');
      load();
    } catch { toastError('Failed to update rule'); }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button style={{
          padding: '10px 16px', background: 'var(--grad-sun-veggie)', color: '#fff', border: 'none',
          borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px'
        }} onClick={() => window.dispatchEvent(new CustomEvent('navigate', { detail: { view: 'workflows' } }))}><Plus size={14} /> New Rule</button>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}>
          <Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} />
        </div>
      ) : rules.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: 'center', padding: '48px' }}>
          <Activity size={40} style={{ color: 'var(--text-muted)', marginBottom: '12px', opacity: 0.5 }} />
          <p style={{ color: 'var(--text-muted)' }}>No workflow rules yet</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {rules.map(rule => {
            const isActive = rule.is_active ?? rule.isActive ?? false;
            return (
              <div key={rule.id} style={{ ...cardStyle, padding: '16px 20px', opacity: isActive ? 1 : 0.7 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{
                      width: '40px', height: '40px', borderRadius: '10px',
                      background: isActive ? 'rgba(200,64,10,0.1)' : 'var(--cream2)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center'
                    }}>
                      <Activity size={20} style={{ color: isActive ? 'var(--purple)' : 'var(--text-muted)' }} />
                    </div>
                    <div>
                      <h4 style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{rule.name}</h4>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                        <span style={{ fontSize: '11px', padding: '2px 8px', background: 'var(--cream2)', borderRadius: '4px' }}>{rule.trigger}</span>
                        <ArrowRight size={12} style={{ color: 'var(--text-muted)' }} />
                        <span style={{ fontSize: '11px', padding: '2px 8px', background: 'rgba(200,64,10,0.1)', color: 'var(--purple)', borderRadius: '4px' }}>{rule.action}</span>
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => handleToggle(rule.id, isActive)}
                    style={{
                      width: '44px', height: '24px', borderRadius: '12px', padding: '2px',
                      background: isActive ? 'var(--green)' : 'var(--text-muted)',
                      border: 'none', cursor: 'pointer'
                    }}
                  >
                    <div style={{
                      width: '20px', height: '20px', borderRadius: '50%', background: 'var(--bg)',
                      transform: isActive ? 'translateX(20px)' : 'translateX(0)', transition: 'transform 0.2s'
                    }} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// ─── Developers Tab ───────────────────────────────────────────────────────────
const WEBHOOK_EVENTS = [
  'order.created', 'order.updated', 'order.shipped', 'order.delivered', 'order.cancelled',
  'return.created', 'payment.received', 'inventory.low_stock',
  'customer.created', 'product.updated',
];

const DevelopersTab = () => {
  const [apiKeys, setApiKeys] = useState<any[]>([]);
  const [webhooks, setWebhooks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const { success, error: toastError } = useToast();

  // Generate Key modal state
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [keyName, setKeyName] = useState('');
  const [keyScopes, setKeyScopes] = useState<string[]>([]);
  const [keyExpiry, setKeyExpiry] = useState<'never' | '30d' | '90d' | '1y'>('never');
  const [keyCreating, setKeyCreating] = useState(false);
  const [newKeyValue, setNewKeyValue] = useState<string | null>(null);

  // Add / Edit Endpoint modal state
  const [showWebhookModal, setShowWebhookModal] = useState(false);
  const [editingWebhook, setEditingWebhook] = useState<any>(null);
  const [webhookName, setWebhookName] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookEvents, setWebhookEvents] = useState<string[]>([]);
  const [webhookCreating, setWebhookCreating] = useState(false);

  // Webhook Logs state
  const [selectedWebhook, setSelectedWebhook] = useState<any>(null);
  const [webhookLogs, setWebhookLogs] = useState<any[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [keysRes, whRes] = await Promise.all([
        api.developers.getApiKeys().catch(() => ({ results: [] })),
        api.developers.getWebhooks().catch(() => ({ results: [] })),
      ]);
      setApiKeys((keysRes as any).results ?? (Array.isArray(keysRes) ? keysRes : []));
      setWebhooks((whRes as any).results ?? (Array.isArray(whRes) ? whRes : []));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const computeExpiresAt = (expiry: 'never' | '30d' | '90d' | '1y'): string | null => {
    if (expiry === 'never') return null;
    const d = new Date();
    if (expiry === '30d') d.setDate(d.getDate() + 30);
    else if (expiry === '90d') d.setDate(d.getDate() + 90);
    else if (expiry === '1y') d.setFullYear(d.getFullYear() + 1);
    return d.toISOString();
  };

  const handleGenerateKey = async () => {
    if (!keyName.trim()) return;
    setKeyCreating(true);
    try {
      const payload: any = { name: keyName.trim(), scopes: keyScopes };
      const expires_at = computeExpiresAt(keyExpiry);
      if (expires_at) payload.expires_at = expires_at;
      const res = await api.developers.createApiKey(payload);
      setNewKeyValue((res as any).key || (res as any).token || null);
      success('API key created');
      load();
    } catch { toastError('Failed to create API key'); }
    finally { setKeyCreating(false); }
  };

  const openAddWebhook = () => {
    setEditingWebhook(null);
    setWebhookName('');
    setWebhookUrl('');
    setWebhookEvents([]);
    setShowWebhookModal(true);
  };

  const openEditWebhook = (w: any) => {
    setEditingWebhook(w);
    setWebhookName(w.name || '');
    setWebhookUrl(w.url || '');
    setWebhookEvents(w.events || w.event_types || []);
    setShowWebhookModal(true);
  };

  const handleAddWebhook = async () => {
    if (!webhookUrl.trim() || webhookEvents.length === 0) return;
    setWebhookCreating(true);
    try {
      if (editingWebhook) {
        await api.webhooks.update(editingWebhook.id, {
          url: webhookUrl.trim(),
          event_types: webhookEvents,
          name: webhookName.trim() || undefined,
        });
        success('Webhook endpoint updated');
      } else {
        await api.developers.createWebhook({
          url: webhookUrl.trim(),
          events: webhookEvents,
          name: webhookName.trim() || undefined,
        });
        success('Webhook endpoint added');
      }
      setShowWebhookModal(false);
      setEditingWebhook(null);
      setWebhookName('');
      setWebhookUrl('');
      setWebhookEvents([]);
      load();
    } catch { toastError(editingWebhook ? 'Failed to update webhook' : 'Failed to add webhook'); }
    finally { setWebhookCreating(false); }
  };

  const handleDeleteKey = async (id: string) => {
    if (!confirm('Are you sure you want to revoke this API key?')) return;
    try {
      await api.developers.deleteApiKey(id);
      success('API key revoked');
      load();
    } catch { toastError('Failed to revoke key'); }
  };

  const handleDeleteWebhook = async (id: string) => {
    if (!confirm('Are you sure you want to delete this webhook?')) return;
    try {
      await api.developers.deleteWebhook(id);
      success('Webhook deleted');
      load();
    } catch { toastError('Failed to delete webhook'); }
  };

  const loadWebhookLogs = async (webhook: any) => {
    setSelectedWebhook(webhook);
    setLoadingLogs(true);
    try {
      const data = await api.developers.getWebhookLogs(webhook.id, { page_size: 20 });
      setWebhookLogs((data as any).results || []);
    } catch {
      toastError('Failed to load logs');
      setWebhookLogs([]);
    } finally {
      setLoadingLogs(false);
    }
  };

  const toggleScope = (s: string) =>
    setKeyScopes(prev => prev.includes(s) ? prev.filter(x => x !== s) : [...prev, s]);

  const toggleEvent = (e: string) =>
    setWebhookEvents(prev => prev.includes(e) ? prev.filter(x => x !== e) : [...prev, e]);

  const modalBackdrop: React.CSSProperties = {
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 200,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  };
  const modalBox: React.CSSProperties = {
    background: 'var(--bg)', borderRadius: '12px', padding: '28px', width: '420px',
    boxShadow: '0 16px 48px rgba(0,0,0,0.18)', display: 'flex', flexDirection: 'column', gap: '16px',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>

      {/* Generate Key Modal */}
      {showKeyModal && (
        <div style={modalBackdrop} onClick={() => { if (!keyCreating) { setShowKeyModal(false); setNewKeyValue(null); setKeyName(''); setKeyScopes([]); setKeyExpiry('never'); } }}>
          <div style={modalBox} onClick={e => e.stopPropagation()}>
            <h3 style={{ fontSize: '15px', fontWeight: 700 }}>Generate New API Key</h3>
            {newKeyValue ? (
              <>
                <div style={{ 
                  padding: '12px', background: 'rgba(34,197,94,0.1)', borderRadius: '8px',
                  border: '1px solid var(--green)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                    <CheckCircle2 size={16} style={{ color: 'var(--green)' }} />
                    <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--green)' }}>Key Generated Successfully</span>
                  </div>
                  <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                    Copy this key now. For security reasons, it will only be shown once.
                  </p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'var(--cream2)', borderRadius: '8px', padding: '12px' }}>
                  <code style={{ flex: 1, fontSize: '12px', fontFamily: 'var(--mono)', wordBreak: 'break-all' }}>{newKeyValue}</code>
                  <button onClick={() => { navigator.clipboard.writeText(newKeyValue); success('Copied!'); }}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--purple)' }}>
                    <Copy size={16} />
                  </button>
                </div>
                <button onClick={() => { setShowKeyModal(false); setNewKeyValue(null); setKeyName(''); setKeyScopes([]); }}
                  style={{ ...btnPrimary, justifyContent: 'center' }}>
                  Done
                </button>
              </>
            ) : (
              <>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Key Name *</label>
                  <input value={keyName} onChange={e => setKeyName(e.target.value)} placeholder="e.g. Production Integration" style={inp} />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '8px' }}>Scopes</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 20px', padding: '12px', background: 'var(--cream2)', borderRadius: '8px' }}>
                    {([
                      'orders:read', 'orders:write',
                      'products:read', 'products:write',
                      'finance:read', 'customers:read',
                      'webhooks:read', 'inventory:read',
                    ] as const).map(s => (
                      <label key={s} style={{ display: 'flex', alignItems: 'center', gap: '7px', fontSize: '12px', cursor: 'pointer', padding: '3px 0' }}>
                        <input type="checkbox" checked={keyScopes.includes(s)} onChange={() => toggleScope(s)} style={{ flexShrink: 0 }} />
                        <code style={{ fontFamily: 'var(--mono)', fontSize: '11px', color: 'var(--text-primary)' }}>{s}</code>
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Expires In</label>
                  <select
                    value={keyExpiry}
                    onChange={e => setKeyExpiry(e.target.value as 'never' | '30d' | '90d' | '1y')}
                    style={{ ...inp, cursor: 'pointer' }}
                  >
                    <option value="never">Never</option>
                    <option value="30d">30 days</option>
                    <option value="90d">90 days</option>
                    <option value="1y">1 year</option>
                  </select>
                </div>
                <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                  <button onClick={() => { setShowKeyModal(false); setKeyName(''); setKeyScopes([]); setKeyExpiry('never'); }}
                    style={{ padding: '9px 16px', background: 'var(--cream)', border: '1px solid var(--card-border)', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>
                    Cancel
                  </button>
                  <button onClick={handleGenerateKey} disabled={keyCreating || !keyName.trim()}
                    style={{ ...btnPrimary, opacity: keyName.trim() ? 1 : 0.5 }}>
                    {keyCreating && <Loader2 size={13} className="animate-spin" />} Generate
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit Webhook Modal */}
      {showWebhookModal && (
        <div style={modalBackdrop} onClick={() => { if (!webhookCreating) { setShowWebhookModal(false); setEditingWebhook(null); setWebhookUrl(''); setWebhookEvents([]); setWebhookName(''); } }}>
          <div style={{ ...modalBox, width: '520px' }} onClick={e => e.stopPropagation()}>
            <h3 style={{ fontSize: '15px', fontWeight: 700 }}>{editingWebhook ? 'Edit Webhook Endpoint' : 'Add Webhook Endpoint'}</h3>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Endpoint Name</label>
              <input value={webhookName} onChange={e => setWebhookName(e.target.value)} placeholder="e.g. Production Webhook" style={inp} />
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Endpoint URL *</label>
              <input value={webhookUrl} onChange={e => setWebhookUrl(e.target.value)} placeholder="https://your-server.com/webhook" style={inp} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                <label style={{ fontSize: '12px', fontWeight: 600 }}>Event Types * <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 400 }}>({webhookEvents.length} selected)</span></label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button type="button" onClick={() => setWebhookEvents([...WEBHOOK_EVENTS])}
                    style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '4px', background: 'var(--cream2)', border: '1px solid var(--card-border)', cursor: 'pointer' }}>
                    All
                  </button>
                  <button type="button" onClick={() => setWebhookEvents([])}
                    style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '4px', background: 'var(--cream2)', border: '1px solid var(--card-border)', cursor: 'pointer' }}>
                    None
                  </button>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 16px', padding: '12px', background: 'var(--cream2)', borderRadius: '8px' }}>
                {WEBHOOK_EVENTS.map(ev => (
                  <label key={ev} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', cursor: 'pointer', padding: '5px 0' }}>
                    <input type="checkbox" checked={webhookEvents.includes(ev)} onChange={() => toggleEvent(ev)} style={{ flexShrink: 0 }} />
                    <code style={{ fontFamily: 'var(--mono)', fontSize: '11px', color: 'var(--text-primary)' }}>{ev}</code>
                  </label>
                ))}
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button onClick={() => { setShowWebhookModal(false); setEditingWebhook(null); setWebhookUrl(''); setWebhookEvents([]); setWebhookName(''); }}
                style={{ padding: '9px 16px', background: 'var(--cream)', border: '1px solid var(--card-border)', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>
                Cancel
              </button>
              <button onClick={handleAddWebhook} disabled={webhookCreating || !webhookUrl.trim() || webhookEvents.length === 0}
                style={{ ...btnPrimary, opacity: webhookUrl.trim() && webhookEvents.length > 0 ? 1 : 0.5 }}>
                {webhookCreating && <Loader2 size={13} className="animate-spin" />}
                {editingWebhook ? 'Save Changes' : 'Add Endpoint'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* API Keys */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
          <h3 style={{ fontSize: '14px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Key size={18} style={{ color: 'var(--purple)' }} /> API Keys
          </h3>
          <button onClick={() => { setShowKeyModal(true); setNewKeyValue(null); }} style={btnPrimary}>
            <Plus size={13} /> Generate New Key
          </button>
        </div>
        {loading ? <Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} /> : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {apiKeys.length === 0 && <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>No API keys yet</p>}
            {apiKeys.map((k: any) => {
              const expiresAt = k.expires_at ? new Date(k.expires_at) : null;
              const now = new Date();
              const msUntilExpiry = expiresAt ? expiresAt.getTime() - now.getTime() : null;
              const isExpiringSoon = msUntilExpiry !== null && msUntilExpiry > 0 && msUntilExpiry < 7 * 24 * 60 * 60 * 1000;
              const isExpired = msUntilExpiry !== null && msUntilExpiry <= 0;
              return (
                <div key={k.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px', background: 'var(--cream2)', borderRadius: '8px' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <p style={{ fontWeight: 600, fontSize: '13px', margin: 0 }}>{k.name}</p>
                      {isExpiringSoon && (
                        <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 7px', borderRadius: '20px', background: 'rgba(245,158,11,0.12)', color: '#b45309', border: '1px solid rgba(245,158,11,0.3)' }}>
                          Expiring Soon
                        </span>
                      )}
                      {isExpired && (
                        <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 7px', borderRadius: '20px', background: 'rgba(239,68,68,0.1)', color: 'var(--red)', border: '1px solid rgba(239,68,68,0.25)' }}>
                          Expired
                        </span>
                      )}
                    </div>
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'var(--mono)', margin: '2px 0 0' }}>{k.key_prefix ?? k.keyPrefix}••••••••</p>
                    <div style={{ display: 'flex', gap: '12px', marginTop: '4px' }}>
                      <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: 0 }}>
                        Created {k.created_at ? new Date(k.created_at).toLocaleDateString('en-IN') : '—'}
                      </p>
                      <p style={{ fontSize: '11px', color: isExpiringSoon ? '#b45309' : 'var(--text-muted)', margin: 0 }}>
                        Expires {expiresAt ? expiresAt.toLocaleDateString('en-IN') : 'Never'}
                      </p>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <span style={{ fontSize: '11px', padding: '3px 10px', background: 'var(--cream2)', borderRadius: '20px' }}>
                      {Array.isArray(k.scopes) && k.scopes.length > 0 ? k.scopes.join(', ') : (k.permissions ?? '—')}
                    </span>
                    <button
                      onClick={() => handleDeleteKey(k.id)}
                      aria-label="Delete API key"
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--red)', padding: '4px' }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Webhooks */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
          <h3 style={{ fontSize: '14px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Webhook size={18} style={{ color: 'var(--purple)' }} /> Webhooks
          </h3>
          <button onClick={openAddWebhook} style={btnSecondary}>
            <Plus size={13} /> Add Endpoint
          </button>
        </div>
        {loading ? <Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} /> : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {webhooks.length === 0 && <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>No webhooks yet</p>}
            {webhooks.map((w: any) => {
              const isActive = w.is_active ?? w.isActive ?? true;
              const isExpanded = selectedWebhook?.id === w.id;
              return (
                <div key={w.id} style={{ border: '1px solid var(--card-border)', borderRadius: '8px', overflow: 'hidden' }}>
                  <div style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <span style={{ 
                      width: '8px', height: '8px', borderRadius: '50%', 
                      background: isActive ? 'var(--green)' : 'var(--text-muted)', 
                      flexShrink: 0 
                    }} />
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontWeight: 600, fontSize: '13px' }}>{w.name || 'Untitled Webhook'}</span>
                        {!isActive && <span style={{ fontSize: '10px', padding: '2px 6px', background: 'var(--cream2)', borderRadius: '4px', color: 'var(--text-muted)' }}>Inactive</span>}
                      </div>
                      <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'var(--mono)', marginTop: '2px' }}>{w.url}</p>
                    </div>
                    <button
                      onClick={() => openEditWebhook(w)}
                      style={{ ...btnSecondary, padding: '6px 12px', fontSize: '11px' }}
                      title="Edit events"
                    >
                      <Edit2 size={13} /> Edit
                    </button>
                    <button
                      onClick={() => isExpanded ? setSelectedWebhook(null) : loadWebhookLogs(w)}
                      style={{ ...btnSecondary, padding: '6px 12px', fontSize: '11px' }}
                    >
                      {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      Logs
                    </button>
                    <button
                      onClick={() => handleDeleteWebhook(w.id)}
                      aria-label="Delete webhook endpoint"
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--red)', padding: '4px' }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                  
                  {w.events?.length > 0 && !isExpanded && (
                    <div style={{ padding: '8px 16px', background: 'var(--cream2)', borderTop: '1px solid var(--card-border)' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                        {w.events.slice(0, 4).map((ev: string) => (
                          <span key={ev} style={{ fontSize: '10px', fontFamily: 'var(--mono)', padding: '2px 7px', borderRadius: '4px', background: 'var(--card-bg)', color: 'var(--text-muted)' }}>{ev}</span>
                        ))}
                        {w.events.length > 4 && <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>+{w.events.length - 4} more</span>}
                      </div>
                    </div>
                  )}

                  {/* Webhook Logs */}
                  {isExpanded && (
                    <div style={{ borderTop: '1px solid var(--card-border)', background: 'var(--cream2)' }}>
                      {loadingLogs ? (
                        <div style={{ padding: '24px', textAlign: 'center' }}>
                          <Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} />
                        </div>
                      ) : webhookLogs.length === 0 ? (
                        <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-muted)' }}>
                          <p style={{ fontSize: '13px' }}>No delivery logs yet</p>
                        </div>
                      ) : (
                        <div style={{ maxHeight: '300px', overflowY: 'auto' }}>
                          {webhookLogs.map((log: any) => (
                            <div key={log.id} style={{ padding: '12px 16px', borderBottom: '1px solid var(--card-border)' }}>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                  <span style={{ 
                                    fontSize: '10px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px',
                                    background: log.status_code >= 200 && log.status_code < 300 ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)',
                                    color: log.status_code >= 200 && log.status_code < 300 ? 'var(--green)' : 'var(--red)',
                                  }}>
                                    {log.status_code}
                                  </span>
                                  <code style={{ fontSize: '11px', fontFamily: 'var(--mono)' }}>{log.event_type}</code>
                                </div>
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                  {new Date(log.created_at).toLocaleString('en-IN')}
                                </span>
                              </div>
                              {log.error_message && (
                                <p style={{ fontSize: '11px', color: 'var(--red)', marginTop: '4px' }}>{log.error_message}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Documentation Card */}
      <div style={{ ...cardStyle, background: 'rgba(59,130,246,0.05)', borderColor: 'rgba(59,130,246,0.2)' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
          <div style={{ 
            width: '40px', height: '40px', borderRadius: '10px', 
            background: 'rgba(59,130,246,0.15)', 
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            flexShrink: 0,
          }}>
            <Terminal size={20} style={{ color: 'var(--blue)' }} />
          </div>
          <div>
            <h4 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '4px' }}>API Documentation</h4>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '12px' }}>
              Explore our REST API documentation to integrate with your systems.
            </p>
            <a 
              href="/api/docs" 
              target="_blank" 
              rel="noreferrer"
              style={{ 
                display: 'inline-flex', alignItems: 'center', gap: '6px',
                fontSize: '13px', fontWeight: 600, color: 'var(--blue)', textDecoration: 'none'
              }}
            >
              View Documentation <ArrowRight size={14} />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};

// ─── Modules Tab ──────────────────────────────────────────────────────────────
const ModulesTab = () => {
  const modules = [
    { id: 'storefront', label: 'Storefront (B2C)', icon: Store, category: 'Sales', description: 'B2C product catalogue and channel management' },
    { id: 'b2b', label: 'B2B Orders', icon: ShoppingBag, category: 'Sales', description: 'B2B portal and purchase orders' },
    { id: 'customers', label: 'Customers', icon: UserCheck, category: 'Sales', description: 'Customer profiles and segmentation' },
    { id: 'logistics', label: 'Logistics', icon: Truck, category: 'Operations', description: 'Carriers, shipments, manifests', required: true },
    { id: 'returns', label: 'Returns & QC', icon: RotateCcw, category: 'Operations', description: 'Return requests and QC grading' },
    { id: 'vendors', label: 'Vendors', icon: Users, category: 'Operations', description: 'Vendor management' },
    { id: 'reports', label: 'Reports', icon: BarChart3, category: 'Analytics', description: 'Analytics and exports' },
    { id: 'integrations', label: 'Integrations', icon: LinkIcon, category: 'Integrations', description: 'Marketplace connectors' },
  ];

  const [enabled, setEnabled] = useState<Set<string>>(new Set(modules.map(m => m.id)));

  const toggle = (id: string) => {
    const next = new Set(enabled);
    next.has(id) ? next.delete(id) : next.add(id);
    setEnabled(next);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '600px' }}>
      <div style={{ ...cardStyle, background: 'rgba(200,64,10,0.05)', borderColor: 'rgba(200,64,10,0.2)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <Puzzle size={20} style={{ color: 'var(--purple)' }} />
          <p style={{ fontSize: '13px', color: 'var(--text-primary)' }}>
            <strong>{enabled.size} modules active</strong>. Core modules are always enabled.
          </p>
        </div>
      </div>

      {['Sales', 'Operations', 'Analytics', 'Integrations'].map(cat => (
        <div key={cat}>
          <h4 style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: '12px' }}>{cat}</h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {modules.filter(m => m.category === cat).map(mod => {
              const isOn = enabled.has(mod.id);
              const Icon = mod.icon;
              return (
                <div
                  key={mod.id}
                  onClick={() => !mod.required && toggle(mod.id)}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '16px', borderRadius: '10px', cursor: mod.required ? 'default' : 'pointer',
                    background: isOn ? 'var(--card-bg)' : 'var(--cream2)',
                    border: `1px solid ${isOn ? 'var(--card-border)' : 'transparent'}`,
                    opacity: mod.required ? 0.7 : 1
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{
                      width: '36px', height: '36px', borderRadius: '8px',
                      background: isOn ? 'rgba(200,64,10,0.1)' : 'var(--cream3)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center'
                    }}>
                      <Icon size={18} style={{ color: isOn ? 'var(--purple)' : 'var(--text-muted)' }} />
                    </div>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontWeight: 600, color: isOn ? 'var(--text-primary)' : 'var(--text-muted)' }}>{mod.label}</span>
                        {mod.required && <span style={{ fontSize: '10px', padding: '2px 6px', background: 'var(--cream2)', borderRadius: '4px' }}>Required</span>}
                      </div>
                      <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>{mod.description}</p>
                    </div>
                  </div>
                  <div style={{
                    width: '44px', height: '24px', borderRadius: '12px', padding: '2px',
                    background: isOn ? 'var(--grad-sun-veggie)' : 'var(--text-muted)',
                  }}>
                    <div style={{
                      width: '20px', height: '20px', borderRadius: '50%', background: 'var(--bg)',
                      transform: isOn ? 'translateX(20px)' : 'translateX(0)', transition: 'transform 0.2s'
                    }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
};

// ─── Main component ───────────────────────────────────────────────────────────
type NavGroup = { title: string; items: { id: SettingsTab; label: string; icon: React.ReactNode }[] };

export default function Settings() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('finance');

  const navGroups: NavGroup[] = [
    {
      title: 'General',
      items: [
        { id: 'finance',       label: 'Finance',        icon: <IndianRupee size={15} /> },
        { id: 'modules',       label: 'Modules',        icon: <Puzzle size={15} /> },
        { id: 'notifications', label: 'Notifications',  icon: <Bell size={15} /> },
      ],
    },
    {
      title: 'Automation',
      items: [
        { id: 'flows',     label: 'Order Flows',     icon: <GitBranch size={15} /> },
        { id: 'workflows', label: 'Workflow Rules',  icon: <Workflow size={15} /> },
      ],
    },
    {
      title: 'Integrations',
      items: [
        { id: 'integrations', label: 'Integrations', icon: <LinkIcon size={15} /> },
      ],
    },
    {
      title: 'Developer',
      items: [
        { id: 'developers', label: 'API & Webhooks', icon: <Code size={15} /> },
      ],
    },
    {
      title: 'Security & Privacy',
      items: [
        { id: 'security',      label: 'Security',       icon: <Shield size={15} /> },
        { id: 'ai_decisions',  label: 'AI Decisions',   icon: <Brain size={15} /> },
        { id: 'privacy',       label: 'Privacy Center', icon: <ShieldCheck size={15} /> },
        { id: 'feature_flags', label: 'Feature Flags',  icon: <ToggleLeft size={15} /> },
      ],
    },
    {
      title: 'Audit',
      items: [
        { id: 'audit', label: 'Audit Logs', icon: <History size={15} /> },
      ],
    },
  ];

  const activeLabel = navGroups.flatMap(g => g.items).find(i => i.id === activeTab)?.label ?? 'Settings';

  return (
    <div className="animate-fade-in" style={{ display: 'flex', gap: '0', height: 'calc(100vh - 120px)', background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', overflow: 'hidden' }}>

      {/* ── Left sidebar nav ── */}
      <nav style={{
        width: '220px', flexShrink: 0,
        borderRight: '1px solid var(--card-border)',
        overflowY: 'auto',
        padding: '16px 0',
        display: 'flex', flexDirection: 'column', gap: '4px',
        background: 'var(--cream2)',
      }}>
        {/* Settings header */}
        <div style={{ padding: '4px 16px 12px', display: 'flex', alignItems: 'center', gap: '8px', borderBottom: '1px solid var(--card-border)', marginBottom: '8px' }}>
          <SettingsIcon size={15} style={{ color: 'var(--purple)', flexShrink: 0 }} />
          <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>Settings</span>
        </div>

        {navGroups.map(group => (
          <div key={group.title} style={{ marginBottom: '4px' }}>
            <div style={{ padding: '6px 16px 4px', fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>
              {group.title}
            </div>
            {group.items.map(item => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '9px',
                    width: '100%', padding: '8px 16px', border: 'none',
                    background: isActive ? 'var(--card-bg)' : 'transparent',
                    color: isActive ? 'var(--purple)' : 'var(--text-secondary)',
                    fontSize: '13px', fontWeight: isActive ? 600 : 500,
                    cursor: 'pointer', textAlign: 'left', borderRadius: '0',
                    borderLeft: `3px solid ${isActive ? 'var(--purple)' : 'transparent'}`,
                    transition: 'all 0.1s',
                  }}
                  onMouseEnter={e => { if (!isActive) e.currentTarget.style.background = 'rgba(0,0,0,0.03)'; }}
                  onMouseLeave={e => { if (!isActive) e.currentTarget.style.background = 'transparent'; }}
                >
                  <span style={{ color: isActive ? 'var(--purple)' : 'var(--text-muted)', flexShrink: 0 }}>{item.icon}</span>
                  {item.label}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* ── Content area ── */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '28px 32px', minWidth: 0 }}>
        <h2 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '20px', color: 'var(--text-primary)' }}>{activeLabel}</h2>

        {activeTab === 'finance'       && <FinanceTab />}
        {activeTab === 'workflows'     && <WorkflowsPage />}
        {activeTab === 'flows'         && <FlowsPage />}
        {activeTab === 'developers'    && <DevelopersTab />}
        {activeTab === 'audit'         && <AuditTab />}
        {activeTab === 'modules'       && <ModulesTab />}
        {activeTab === 'notifications' && <NotificationsTab />}
        {activeTab === 'security'      && <SecurityTab />}
        {activeTab === 'feature_flags' && <FeatureFlagsTab />}
        {activeTab === 'ai_decisions'  && <AIDecisionsTab />}
        {activeTab === 'integrations'  && <IntegrationsTab />}
        {activeTab === 'privacy'       && <PrivacyCenter />}
      </div>
    </div>
  );
}
