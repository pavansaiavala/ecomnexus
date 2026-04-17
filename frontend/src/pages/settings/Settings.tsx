import React, { useState, useEffect, useCallback } from 'react';
import {
  Settings as SettingsIcon, CreditCard, Activity, Code,
  History, Plus, Loader2, CheckCircle2, XCircle,
  Copy, Key, Globe, ArrowRight, Trash2, Check,
  AlertCircle, Search, Clock, User, Filter, Puzzle,
  Store, Tag, Truck, RotateCcw, Users, BarChart3,
  Link as LinkIcon, UserCheck, ShoppingBag, FileText, RefreshCw
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

type SettingsTab = 'finance' | 'workflows' | 'developers' | 'audit' | 'modules';

const inp = { 
  width: '100%', padding: '10px 12px', borderRadius: '8px', 
  border: '1px solid var(--card-border)', fontSize: '13px',
  background: 'var(--card-bg)'
};

const cardStyle = { 
  background: 'var(--card-bg)', border: '1px solid var(--card-border)', 
  borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', padding: '20px' 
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
      await api.settings.save('finance', form);
      success('Finance settings saved');
    } catch (e: any) {
      toastError('Failed', e.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}><Loader2 size={24} className="animate-spin" style={{ color: 'var(--orange)' }} /></div>;

  return (
    <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '800px' }}>
      <div style={cardStyle}>
        <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CreditCard size={18} style={{ color: 'var(--orange)' }} /> Company & Invoice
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
              width: '20px', height: '20px', borderRadius: '50%', background: '#fff',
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
              <input type="number" value={Number(form.gst_rate_cgst) + Number(form.gst_rate_sgst)} disabled style={{ ...inp, background: 'var(--cream-2)' }} />
            </div>
          </div>
        )}
      </div>

      <button type="submit" disabled={saving} style={{
        padding: '12px 24px', background: 'var(--orange)', color: '#fff', border: 'none',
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
      const data = await api.workflows.getRules().catch(() => []);
      setRules(Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleToggle = async (id: string, current: boolean) => {
    try {
      await api.workflows.toggleRule(id, !current);
      load();
    } catch { }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button style={{
          padding: '10px 16px', background: 'var(--orange)', color: '#fff', border: 'none',
          borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px'
        }}><Plus size={14} /> New Rule</button>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}>
          <Loader2 size={24} className="animate-spin" style={{ color: 'var(--orange)' }} />
        </div>
      ) : rules.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: 'center', padding: '48px' }}>
          <Activity size={40} style={{ color: 'var(--text-muted)', marginBottom: '12px', opacity: 0.5 }} />
          <p style={{ color: 'var(--text-muted)' }}>No workflow rules yet</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {rules.map(rule => (
            <div key={rule.id} style={{ ...cardStyle, padding: '16px 20px', opacity: rule.isActive ? 1 : 0.7 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div style={{ 
                    width: '40px', height: '40px', borderRadius: '10px', 
                    background: rule.isActive ? 'rgba(255,107,53,0.1)' : 'var(--cream-2)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center'
                  }}>
                    <Activity size={20} style={{ color: rule.isActive ? 'var(--orange)' : 'var(--text-muted)' }} />
                  </div>
                  <div>
                    <h4 style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{rule.name}</h4>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                      <span style={{ fontSize: '11px', padding: '2px 8px', background: 'var(--cream-2)', borderRadius: '4px' }}>{rule.trigger}</span>
                      <ArrowRight size={12} style={{ color: 'var(--text-muted)' }} />
                      <span style={{ fontSize: '11px', padding: '2px 8px', background: 'rgba(255,107,53,0.1)', color: 'var(--orange)', borderRadius: '4px' }}>{rule.action}</span>
                    </div>
                  </div>
                </div>
                <button 
                  onClick={() => handleToggle(rule.id, rule.isActive)}
                  style={{
                    width: '44px', height: '24px', borderRadius: '12px', padding: '2px',
                    background: rule.isActive ? 'var(--green)' : 'var(--text-muted)',
                    border: 'none', cursor: 'pointer'
                  }}
                >
                  <div style={{ 
                    width: '20px', height: '20px', borderRadius: '50%', background: '#fff',
                    transform: rule.isActive ? 'translateX(20px)' : 'translateX(0)', transition: 'transform 0.2s'
                  }} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ─── Developers Tab ───────────────────────────────────────────────────────────
const DevelopersTab = () => {
  const [apiKeys, setApiKeys] = useState<any[]>([]);
  const [webhooks, setWebhooks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [keys, wh] = await Promise.all([
        api.developers.getApiKeys().catch(() => []),
        api.developers.getWebhooks().catch(() => []),
      ]);
      setApiKeys(Array.isArray(keys) ? keys : []);
      setWebhooks(Array.isArray(wh) ? wh : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* API Keys */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
          <h3 style={{ fontSize: '14px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Key size={18} style={{ color: 'var(--orange)' }} /> API Keys
          </h3>
          <button style={{
            padding: '8px 14px', background: 'var(--orange)', color: '#fff', border: 'none',
            borderRadius: '8px', fontSize: '12px', fontWeight: 600, cursor: 'pointer'
          }}>Generate Key</button>
        </div>
        {loading ? <Loader2 size={20} className="animate-spin" style={{ color: 'var(--orange)' }} /> : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {apiKeys.length === 0 && <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>No API keys yet</p>}
            {apiKeys.map((k: any) => (
              <div key={k.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px', background: 'var(--cream)', borderRadius: '8px' }}>
                <div>
                  <p style={{ fontWeight: 600, fontSize: '13px' }}>{k.name}</p>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'var(--mono)' }}>{k.keyPrefix}••••••••</p>
                </div>
                <span style={{ fontSize: '11px', padding: '3px 10px', background: 'var(--cream-2)', borderRadius: '20px' }}>{k.permissions}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Webhooks */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
          <h3 style={{ fontSize: '14px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Globe size={18} style={{ color: 'var(--orange)' }} /> Webhooks
          </h3>
          <button style={{
            padding: '8px 14px', background: 'var(--card-bg)', border: '1px solid var(--card-border)',
            borderRadius: '8px', fontSize: '12px', fontWeight: 600, cursor: 'pointer'
          }}>Add Endpoint</button>
        </div>
        {loading ? <Loader2 size={20} className="animate-spin" style={{ color: 'var(--orange)' }} /> : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {webhooks.length === 0 && <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>No webhooks yet</p>}
            {webhooks.map((w: any) => (
              <div key={w.id} style={{ padding: '16px', border: '1px solid var(--cream-2)', borderRadius: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                  <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: w.isActive ? 'var(--green)' : 'var(--text-muted)' }} />
                  <span style={{ fontWeight: 600 }}>{w.name}</span>
                </div>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'var(--mono)' }}>{w.url}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// ─── Audit Logs Tab ───────────────────────────────────────────────────────────
const AuditTab = () => {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.audit.getLogs({ limit: 100 }).catch(() => []);
      setLogs(Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = logs.filter(l => 
    (l.user || '').toLowerCase().includes(search.toLowerCase()) ||
    (l.action || '').toLowerCase().includes(search.toLowerCase()) ||
    (l.resource || '').toLowerCase().includes(search.toLowerCase())
  );

  const cardStyleNoPad = { 
    background: 'var(--card-bg)', border: '1px solid var(--card-border)', 
    borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', overflow: 'hidden'
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <div style={{ position: 'relative', flex: 1, maxWidth: '320px' }}>
          <Search size={14} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input 
            value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search logs..."
            style={{ ...inp, paddingLeft: '36px' }}
          />
        </div>
        <button onClick={load} style={{
          display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 14px',
          background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '8px',
          fontSize: '13px', color: 'var(--text-secondary)', cursor: 'pointer'
        }}>
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}>
          <Loader2 size={24} className="animate-spin" style={{ color: 'var(--orange)' }} />
        </div>
      ) : (
        <div style={cardStyleNoPad}>
          <table style={{ width: '100%', fontSize: '13px', borderCollapse: 'collapse' }}>
            <thead style={{ background: 'var(--cream-2)' }}>
              <tr>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Time</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>User</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Action</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Resource</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr><td colSpan={5} style={{ textAlign: 'center', padding: '48px 0', color: 'var(--text-muted)' }}>No logs found</td></tr>
              )}
              {filtered.map((log: any) => (
                <tr key={log.id} style={{ borderBottom: '1px solid var(--cream-2)' }}>
                  <td style={{ padding: '12px 16px', fontSize: '12px', color: 'var(--text-muted)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Clock size={12} /> {log.timestamp ? new Date(log.timestamp).toLocaleString() : '—'}
                    </div>
                  </td>
                  <td style={{ padding: '12px 16px', fontWeight: 600 }}>{log.user}</td>
                  <td style={{ padding: '12px 16px' }}>
                    <span style={{ 
                      fontSize: '11px', fontWeight: 600, padding: '3px 10px', borderRadius: '20px',
                      background: log.action === 'CREATE' ? 'var(--green)' : log.action === 'DELETE' ? 'var(--red)' : 'var(--blue)',
                      color: '#fff'
                    }}>{log.action}</span>
                  </td>
                  <td style={{ padding: '12px 16px', fontFamily: 'var(--mono)', fontSize: '12px', color: 'var(--blue)' }}>{log.resource}</td>
                  <td style={{ padding: '12px 16px' }}>
                    <span style={{ color: log.status === 'SUCCESS' ? 'var(--green)' : 'var(--red)', fontWeight: 600 }}>{log.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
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
      <div style={{ ...cardStyle, background: 'rgba(255,107,53,0.05)', borderColor: 'rgba(255,107,53,0.2)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <Puzzle size={20} style={{ color: 'var(--orange)' }} />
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
                    background: isOn ? 'var(--card-bg)' : 'var(--cream-2)',
                    border: `1px solid ${isOn ? 'var(--card-border)' : 'transparent'}`,
                    opacity: mod.required ? 0.7 : 1
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{ 
                      width: '36px', height: '36px', borderRadius: '8px',
                      background: isOn ? 'rgba(255,107,53,0.1)' : 'var(--cream-3)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center'
                    }}>
                      <Icon size={18} style={{ color: isOn ? 'var(--orange)' : 'var(--text-muted)' }} />
                    </div>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontWeight: 600, color: isOn ? 'var(--text-primary)' : 'var(--text-muted)' }}>{mod.label}</span>
                        {mod.required && <span style={{ fontSize: '10px', padding: '2px 6px', background: 'var(--cream-2)', borderRadius: '4px' }}>Required</span>}
                      </div>
                      <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>{mod.description}</p>
                    </div>
                  </div>
                  <div style={{
                    width: '44px', height: '24px', borderRadius: '12px', padding: '2px',
                    background: isOn ? 'var(--orange)' : 'var(--text-muted)',
                  }}>
                    <div style={{ 
                      width: '20px', height: '20px', borderRadius: '50%', background: '#fff',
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
export default function Settings() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('finance');

  const tabs: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
    { id: 'finance', label: 'Finance', icon: <CreditCard size={16} /> },
    { id: 'workflows', label: 'Workflows', icon: <Activity size={16} /> },
    { id: 'developers', label: 'Developers', icon: <Code size={16} /> },
    { id: 'audit', label: 'Audit Logs', icon: <History size={16} /> },
    { id: 'modules', label: 'Modules', icon: <Puzzle size={16} /> },
  ];

  return (
    <div className="animate-fade-in">
      {/* Tabs */}
      <div style={{ 
        display: 'flex', gap: '4px', marginBottom: '24px',
        background: 'var(--card-bg)', borderRadius: '10px', padding: '4px', width: 'fit-content'
      }}>
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            style={{
              display: 'flex', alignItems: 'center', gap: '8px',
              padding: '10px 20px', borderRadius: '8px', border: 'none',
              fontSize: '13px', fontWeight: 600, cursor: 'pointer',
              background: activeTab === tab.id ? 'var(--orange)' : 'transparent',
              color: activeTab === tab.id ? '#fff' : 'var(--text-secondary)'
            }}
          >
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'finance' && <FinanceTab />}
      {activeTab === 'workflows' && <WorkflowsTab />}
      {activeTab === 'developers' && <DevelopersTab />}
      {activeTab === 'audit' && <AuditTab />}
      {activeTab === 'modules' && <ModulesTab />}
    </div>
  );
}
