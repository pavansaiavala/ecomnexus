import { useState, useEffect, useCallback, useRef } from 'react';
import {
  RefreshCw, Database, Link2, AlertCircle, CheckCircle, XCircle, Clock,
  Plus, ChevronRight, ChevronLeft, X, Loader2, Play, ToggleLeft, ToggleRight,
} from 'lucide-react';
import api from '../../services/api';

// ─── Types ───────────────────────────────────────────────────────

interface SyncLog {
  id: string;
  system?: string;
  entity_type?: string;
  direction?: 'INBOUND' | 'OUTBOUND';
  status?: 'SUCCESS' | 'FAILED' | 'PENDING' | 'PARTIAL';
  records_processed?: number;
  errors?: number;
  started_at?: string;
  completed_at?: string;
  message?: string;
}

interface Mapping {
  id: string;
  entity_type?: string;
  nexus_field?: string;
  erp_field?: string;
  transform?: string;
  system?: string;
  is_active?: boolean;
  _isNew?: boolean;
}

interface Connection {
  id: string;
  system: string;
  status?: string;
  last_synced_at?: string;
}

interface SyncJobState {
  jobId: string;
  system: string;
  status: 'RUNNING' | 'PENDING' | 'COMPLETED' | 'FAILED';
  estimated_duration_s?: number;
  startedAt: number;
  message?: string;
}

// ─── Constants ───────────────────────────────────────────────────

const ERP_SYSTEMS = [
  { id: 'tally', name: 'Tally Prime', description: 'On-premises accounting & compliance suite' },
  { id: 'sap', name: 'SAP Business One', description: 'ERP for small and mid-size enterprises' },
  { id: 'oracle', name: 'Oracle NetSuite', description: 'Cloud-based ERP & financial management' },
  { id: 'custom', name: 'Custom', description: 'Connect any ERP via REST API' },
];

const NEXUS_FIELDS = [
  'name', 'sku', 'price', 'status',
  'customer_name', 'customer_email',
  'order_number', 'total_amount', 'tax_amount', 'invoice_number',
];

const ENTITY_TYPES = ['product', 'order', 'invoice'];

const SYNC_SCOPES = ['Products', 'Orders', 'Invoices', 'Inventory', 'Customers'];

const STATUS_TONE: Record<string, { label: string; tone: string; Icon: any }> = {
  SUCCESS: { label: 'Success', tone: 'green', Icon: CheckCircle },
  FAILED:  { label: 'Failed',  tone: 'red',   Icon: XCircle },
  PENDING: { label: 'Pending', tone: 'lemon', Icon: Clock },
  PARTIAL: { label: 'Partial', tone: 'lemon', Icon: AlertCircle },
};

// ─── Credential Fields by system ─────────────────────────────────

function CredentialFields({
  system, creds, onChange,
}: { system: string; creds: Record<string, string>; onChange: (k: string, v: string) => void }) {
  const field = (key: string, label: string, type = 'text', placeholder = '') => (
    <div key={key} style={{ marginBottom: '14px' }}>
      <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '5px' }}>
        {label}
      </label>
      <input
        type={type}
        value={creds[key] || ''}
        placeholder={placeholder}
        onChange={e => onChange(key, e.target.value)}
        className="nx-input"
        style={{ width: '100%' }}
      />
    </div>
  );

  if (system === 'tally') return (
    <>
      {field('host', 'Host', 'text', 'localhost')}
      {field('port', 'Port', 'number', '9000')}
      {field('company_name', 'Company Name')}
    </>
  );
  if (system === 'sap') return (
    <>
      {field('server_url', 'Server URL', 'text', 'https://sap-server:50000')}
      {field('company_db', 'Company DB')}
      {field('username', 'Username')}
      {field('password', 'Password', 'password')}
    </>
  );
  if (system === 'oracle') return (
    <>
      {field('account_id', 'Account ID')}
      {field('client_id', 'Client ID')}
      {field('client_secret', 'Client Secret', 'password')}
      {field('realm', 'Realm')}
    </>
  );
  // custom
  return (
    <>
      {field('base_url', 'Base URL', 'text', 'https://erp.example.com/api')}
      {field('api_key', 'API Key', 'password')}
      <div style={{ marginBottom: '14px' }}>
        <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '5px' }}>
          Headers (JSON)
        </label>
        <textarea
          value={creds['headers'] || ''}
          placeholder={'{"X-Custom": "value"}'}
          onChange={e => onChange('headers', e.target.value)}
          className="nx-input"
          rows={3}
          style={{ width: '100%', resize: 'vertical', fontFamily: 'var(--mono)', fontSize: '12px' }}
        />
      </div>
    </>
  );
}

// ─── ERP Connect Wizard ──────────────────────────────────────────

interface WizardProps {
  onClose: () => void;
  onConnected: (conn: Connection) => void;
}

function ERPConnectWizard({ onClose, onConnected }: WizardProps) {
  const [step, setStep] = useState(1);
  const [selectedSystem, setSelectedSystem] = useState('');
  const [creds, setCreds] = useState<Record<string, string>>({});
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [syncScope, setSyncScope] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const handleCredChange = (k: string, v: string) => setCreds(prev => ({ ...prev, [k]: v }));

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res: any = await api.erp.testConnection({ system: selectedSystem, credentials: creds });
      setTestResult({ ok: true, message: res?.message || 'Connection successful' });
    } catch (err: any) {
      const msg = err?.response?.data?.detail || err?.message || 'Connection failed';
      setTestResult({ ok: false, message: msg });
    } finally {
      setTesting(false);
    }
  };

  const handleConnect = async () => {
    setSaving(true);
    try {
      const res: any = await api.erp.createConnection({
        system: selectedSystem,
        credentials: creds,
        sync_scope: syncScope,
      });
      onConnected(res);
    } catch (err: any) {
      const msg = err?.response?.data?.detail || err?.message || 'Failed to connect';
      setTestResult({ ok: false, message: msg });
    } finally {
      setSaving(false);
    }
  };

  const toggleScope = (s: string) =>
    setSyncScope(prev => prev.includes(s) ? prev.filter(x => x !== s) : [...prev, s]);

  const STEP_LABELS = ['Select System', 'Credentials', 'Test Connection', 'Sync Scope'];

  return (
    <div
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 1000,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div role="dialog" aria-modal={true} style={{
        background: 'var(--bg)', borderRadius: '14px', width: '520px',
        maxHeight: '90vh', overflow: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
        border: '1px solid var(--border-light)',
      }}>
        {/* Header */}
        <div style={{ padding: '20px 24px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '17px', fontWeight: 700 }}>Connect ERP</div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>Step {step} of 4 — {STEP_LABELS[step - 1]}</div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'flex', alignItems: 'center' }}>
            <X size={18} />
          </button>
        </div>

        {/* Step indicator */}
        <div style={{ padding: '16px 24px 0', display: 'flex', gap: '8px' }}>
          {[1, 2, 3, 4].map(s => (
            <div key={s} style={{
              flex: 1, height: '3px', borderRadius: '2px',
              background: s <= step ? 'var(--purple-dark, #C8400A)' : 'var(--border-light)',
              transition: 'background 0.2s',
            }} />
          ))}
        </div>

        <div style={{ padding: '24px' }}>

          {/* Step 1: Select System */}
          {step === 1 && (
            <div>
              <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '16px' }}>
                Choose the ERP system you want to connect to Nexus.
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                {ERP_SYSTEMS.map(sys => (
                  <div
                    key={sys.id}
                    onClick={() => setSelectedSystem(sys.id)}
                    style={{
                      padding: '16px', borderRadius: '10px', cursor: 'pointer',
                      border: `2px solid ${selectedSystem === sys.id ? 'var(--purple-dark, #C8400A)' : 'var(--border-light)'}`,
                      background: selectedSystem === sys.id ? 'var(--purple-light, #f5f3ff)' : 'var(--bg-secondary)',
                      transition: 'all 0.15s',
                    }}
                  >
                    <Database size={20} style={{ color: selectedSystem === sys.id ? 'var(--purple-dark, #C8400A)' : 'var(--text-muted)', marginBottom: '8px' }} />
                    <div style={{ fontSize: '13px', fontWeight: 700 }}>{sys.name}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>{sys.description}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Step 2: Credentials */}
          {step === 2 && (
            <div>
              <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '16px' }}>
                Enter credentials for {ERP_SYSTEMS.find(s => s.id === selectedSystem)?.name}.
              </div>
              <CredentialFields system={selectedSystem} creds={creds} onChange={handleCredChange} />
            </div>
          )}

          {/* Step 3: Test Connection */}
          {step === 3 && (
            <div>
              <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '20px' }}>
                Verify that Nexus can reach your ERP system with the provided credentials.
              </div>
              <button
                className="nx-btn nx-btn-primary"
                onClick={handleTest}
                disabled={testing}
                style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '20px' }}
              >
                {testing ? <Loader2 size={14} className="nx-spin" /> : <Play size={14} />}
                {testing ? 'Testing…' : 'Test Connection'}
              </button>
              {testResult && (
                <div style={{
                  display: 'flex', alignItems: 'flex-start', gap: '10px', padding: '14px 16px',
                  borderRadius: '10px',
                  background: testResult.ok ? 'var(--green-light)' : 'var(--red-light)',
                  color: testResult.ok ? 'var(--green-dark)' : 'var(--red-dark)',
                }}>
                  {testResult.ok ? <CheckCircle size={16} style={{ flexShrink: 0, marginTop: '1px' }} /> : <XCircle size={16} style={{ flexShrink: 0, marginTop: '1px' }} />}
                  <span style={{ fontSize: '13px' }}>{testResult.message}</span>
                </div>
              )}
            </div>
          )}

          {/* Step 4: Sync Scope */}
          {step === 4 && (
            <div>
              <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '16px' }}>
                Choose which data entities to sync between Nexus and {ERP_SYSTEMS.find(s => s.id === selectedSystem)?.name}.
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '20px' }}>
                {SYNC_SCOPES.map(scope => (
                  <label key={scope} style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', padding: '12px 14px', borderRadius: '8px', background: syncScope.includes(scope) ? 'var(--purple-light, #f5f3ff)' : 'var(--bg-secondary)', border: `1px solid ${syncScope.includes(scope) ? 'var(--purple-dark, #C8400A)' : 'var(--border-light)'}` }}>
                    <input
                      type="checkbox"
                      checked={syncScope.includes(scope)}
                      onChange={() => toggleScope(scope)}
                      style={{ accentColor: 'var(--purple-dark, #C8400A)', width: '15px', height: '15px' }}
                    />
                    <span style={{ fontSize: '13px', fontWeight: 600 }}>{scope}</span>
                  </label>
                ))}
              </div>
              {testResult && !testResult.ok && (
                <div style={{ padding: '12px 14px', background: 'var(--red-light)', color: 'var(--red-dark)', borderRadius: '8px', fontSize: '13px', marginBottom: '12px' }}>
                  {testResult.message}
                </div>
              )}
            </div>
          )}

          {/* Navigation */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '24px', paddingTop: '16px', borderTop: '1px solid var(--border-light)' }}>
            <button
              className="nx-btn"
              onClick={() => step === 1 ? onClose() : setStep(s => s - 1)}
              style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <ChevronLeft size={14} />
              {step === 1 ? 'Cancel' : 'Back'}
            </button>

            {step < 4 ? (
              <button
                className="nx-btn nx-btn-primary"
                onClick={() => setStep(s => s + 1)}
                disabled={
                  (step === 1 && !selectedSystem) ||
                  (step === 3 && !testResult?.ok)
                }
                style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                Next <ChevronRight size={14} />
              </button>
            ) : (
              <button
                className="nx-btn nx-btn-primary"
                onClick={handleConnect}
                disabled={saving || syncScope.length === 0}
                style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                {saving ? <Loader2 size={14} className="nx-spin" /> : <CheckCircle size={14} />}
                {saving ? 'Connecting…' : 'Connect'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Mapping Editor ───────────────────────────────────────────────

interface MappingEditorProps {
  onClose: () => void;
}

function MappingEditor({ onClose }: MappingEditorProps) {
  const [rows, setRows] = useState<Mapping[]>([]);
  const [loading, setLoading] = useState(true);
  const saveTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  useEffect(() => {
    let cancelled = false;
    api.erp.listMappings().then((res: any) => {
      if (!cancelled) {
        setRows(res.results || res || []);
        setLoading(false);
      }
    }).catch(() => setLoading(false));
    return () => { cancelled = true; };
  }, []);

  const updateRow = (id: string, field: keyof Mapping, value: any) => {
    setRows(prev => prev.map(r => r.id === id ? { ...r, [field]: value } : r));
  };

  const saveRow = (row: Mapping) => {
    if (row._isNew) return; // will be saved on explicit add
    clearTimeout(saveTimers.current[row.id]);
    saveTimers.current[row.id] = setTimeout(() => {
      api.erp.updateMapping(row.id, {
        entity_type: row.entity_type,
        nexus_field: row.nexus_field,
        erp_field: row.erp_field,
        transform: row.transform,
        is_active: row.is_active,
      }).catch(() => {});
    }, 500);
  };

  const addRow = async () => {
    const tempId = `new-${Date.now()}`;
    const blank: Mapping = { id: tempId, entity_type: 'product', nexus_field: 'name', erp_field: '', is_active: true, _isNew: true };
    setRows(prev => [...prev, blank]);
    try {
      const created: any = await api.erp.createMapping({
        entity_type: blank.entity_type,
        nexus_field: blank.nexus_field,
        erp_field: blank.erp_field || '',
        is_active: true,
      });
      setRows(prev => prev.map(r => r.id === tempId ? { ...created, _isNew: false } : r));
    } catch {
      setRows(prev => prev.filter(r => r.id !== tempId));
    }
  };

  const toggleActive = (row: Mapping) => {
    const updated = { ...row, is_active: !row.is_active };
    setRows(prev => prev.map(r => r.id === row.id ? updated : r));
    if (!row._isNew) {
      api.erp.updateMapping(row.id, { is_active: updated.is_active }).catch(() => {});
    }
  };

  const inputStyle: React.CSSProperties = {
    background: 'var(--bg-secondary)', border: '1px solid var(--border-light)',
    borderRadius: '6px', padding: '5px 8px', fontSize: '12px',
    color: 'var(--text-primary)', width: '100%', outline: 'none',
  };

  return (
    <div
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div role="dialog" aria-modal={true} style={{ background: 'var(--bg)', borderRadius: '14px', width: '860px', maxHeight: '88vh', overflow: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.3)', border: '1px solid var(--border-light)' }}>
        <div style={{ padding: '20px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-light)', position: 'sticky', top: 0, background: 'var(--bg)', zIndex: 1 }}>
          <div>
            <div style={{ fontSize: '16px', fontWeight: 700 }}>Field Mapping Editor</div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>Changes save automatically on blur</div>
          </div>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
            <button className="nx-btn nx-btn-primary" onClick={addRow} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
              <Plus size={13} /> Add Mapping
            </button>
            <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'flex', alignItems: 'center' }}>
              <X size={18} />
            </button>
          </div>
        </div>

        {loading ? (
          <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
            <Loader2 size={24} style={{ margin: '0 auto 10px', display: 'block', opacity: 0.5 }} />
            Loading mappings…
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-light)' }}>
                {['Entity', 'Nexus Field', 'ERP Field', 'Transform', 'Active'].map(h => (
                  <th key={h} style={{ padding: '10px 14px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                    No mappings yet. Click "Add Mapping" to create one.
                  </td>
                </tr>
              ) : rows.map(row => (
                <tr key={row.id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                  <td style={{ padding: '8px 14px', width: '130px' }}>
                    <select
                      value={row.entity_type || ''}
                      onChange={e => { updateRow(row.id, 'entity_type', e.target.value); }}
                      onBlur={() => saveRow(row)}
                      style={{ ...inputStyle }}
                    >
                      {ENTITY_TYPES.map(et => <option key={et} value={et}>{et}</option>)}
                    </select>
                  </td>
                  <td style={{ padding: '8px 14px', width: '160px' }}>
                    <select
                      value={row.nexus_field || ''}
                      onChange={e => { updateRow(row.id, 'nexus_field', e.target.value); }}
                      onBlur={() => saveRow(row)}
                      style={{ ...inputStyle }}
                    >
                      {NEXUS_FIELDS.map(f => <option key={f} value={f}>{f}</option>)}
                    </select>
                  </td>
                  <td style={{ padding: '8px 14px' }}>
                    <input
                      type="text"
                      value={row.erp_field || ''}
                      onChange={e => updateRow(row.id, 'erp_field', e.target.value)}
                      onBlur={() => saveRow(row)}
                      placeholder="ERP field name"
                      style={inputStyle}
                    />
                  </td>
                  <td style={{ padding: '8px 14px', width: '160px' }}>
                    <input
                      type="text"
                      value={row.transform || ''}
                      onChange={e => updateRow(row.id, 'transform', e.target.value)}
                      onBlur={() => saveRow(row)}
                      placeholder="optional transform"
                      style={inputStyle}
                    />
                  </td>
                  <td style={{ padding: '8px 14px', width: '70px', textAlign: 'center' }}>
                    <button
                      onClick={() => toggleActive(row)}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: row.is_active ? 'var(--green-dark)' : 'var(--text-muted)', display: 'flex', alignItems: 'center' }}
                    >
                      {row.is_active ? <ToggleRight size={20} /> : <ToggleLeft size={20} />}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ─── Sync Job Status (per-connection) ───────────────────────────

interface SyncBadgeProps {
  job: SyncJobState;
}

function SyncBadge({ job }: SyncBadgeProps) {
  if (job.status === 'RUNNING' || job.status === 'PENDING') {
    const elapsed = Math.round((Date.now() - job.startedAt) / 1000);
    const remaining = job.estimated_duration_s ? Math.max(0, job.estimated_duration_s - elapsed) : null;
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '11px', fontWeight: 600, color: 'var(--text-secondary)' }}>
        <Loader2 size={12} className="nx-spin" />
        Syncing{remaining !== null ? `… ~${remaining}s remaining` : '…'}
      </span>
    );
  }
  if (job.status === 'COMPLETED') {
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '11px', fontWeight: 600, color: 'var(--green-dark)' }}>
        <CheckCircle size={12} /> Sync complete
      </span>
    );
  }
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '11px', fontWeight: 600, color: 'var(--red-dark)' }}>
      <XCircle size={12} /> {job.message || 'Sync failed'}
    </span>
  );
}

// ─── Main ERP Page ───────────────────────────────────────────────

export default function ERP() {
  const [syncLogs, setSyncLogs] = useState<SyncLog[]>([]);
  const [mappings, setMappings] = useState<Mapping[]>([]);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showWizard, setShowWizard] = useState(false);
  const [showMappingEditor, setShowMappingEditor] = useState(false);
  const [syncJobs, setSyncJobs] = useState<Record<string, SyncJobState>>({});
  const pollRefs = useRef<Record<string, ReturnType<typeof setInterval>>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [logsRes, mappingsRes, connRes]: any[] = await Promise.all([
        api.erp.listSyncLogs(),
        api.erp.listMappings(),
        api.erp.listConnections().catch(() => ({ results: [] })),
      ]);
      setSyncLogs(logsRes.results || logsRes || []);
      setMappings(mappingsRes.results || mappingsRes || []);
      setConnections(connRes.results || connRes || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load ERP data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    return () => {
      // clean up all pollers on unmount
      Object.values(pollRefs.current).forEach(clearInterval);
    };
  }, [load]);

  const stopPoller = (system: string) => {
    clearInterval(pollRefs.current[system]);
    delete pollRefs.current[system];
  };

  const handleSyncNow = async (system: string) => {
    try {
      const res: any = await api.erp.triggerSync({ system, entity_type: 'all' });
      const jobId: string = res.job_id;
      const estimated: number = res.estimated_duration_s || 30;

      setSyncJobs(prev => ({
        ...prev,
        [system]: { jobId, system, status: 'PENDING', estimated_duration_s: estimated, startedAt: Date.now() },
      }));

      stopPoller(system);
      pollRefs.current[system] = setInterval(async () => {
        try {
          const job: any = await api.erp.getSyncJob(jobId);
          const status: string = job.status;
          if (status !== 'RUNNING' && status !== 'PENDING') {
            stopPoller(system);
            setSyncJobs(prev => ({
              ...prev,
              [system]: {
                ...prev[system],
                status: status as any,
                message: job.message || undefined,
              },
            }));
            // add to sync log list
            setSyncLogs(prev => [{
              id: jobId,
              system,
              entity_type: 'all',
              status: status === 'COMPLETED' ? 'SUCCESS' : 'FAILED',
              started_at: new Date().toISOString(),
              records_processed: job.records_processed || 0,
              message: job.message,
            }, ...prev]);
          } else {
            setSyncJobs(prev => ({
              ...prev,
              [system]: { ...prev[system], status: status as any },
            }));
          }
        } catch {
          stopPoller(system);
          setSyncJobs(prev => ({
            ...prev,
            [system]: { ...prev[system], status: 'FAILED', message: 'Polling error' },
          }));
        }
      }, 3000);
    } catch (err: any) {
      const msg = err?.response?.data?.detail || err?.message || 'Failed to trigger sync';
      setSyncJobs(prev => ({
        ...prev,
        [system]: { jobId: '', system, status: 'FAILED', startedAt: Date.now(), message: msg },
      }));
    }
  };

  const handleConnected = (conn: Connection) => {
    setConnections(prev => [...prev, conn]);
    setShowWizard(false);
  };

  const successCount = syncLogs.filter(l => l.status === 'SUCCESS').length;
  const failedCount = syncLogs.filter(l => l.status === 'FAILED').length;
  const activeMappings = mappings.filter(m => m.is_active).length;

  return (
    <div className="animate-fade-in" style={{ padding: '24px 28px 40px' }}>
      {showWizard && <ERPConnectWizard onClose={() => setShowWizard(false)} onConnected={handleConnected} />}
      {showMappingEditor && <MappingEditor onClose={() => { setShowMappingEditor(false); load(); }} />}

      <div className="nx-page-head">
        <div>
          <div className="nx-page-title">ERP Integration</div>
          <div className="nx-page-sub">Monitor sync health with Tally, SAP, Oracle and manage field mappings</div>
        </div>
        <div className="nx-page-actions">
          <button className="nx-btn" onClick={() => setShowMappingEditor(true)} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Link2 size={13} /> Edit Mappings
          </button>
          <button className="nx-btn nx-btn-primary" onClick={() => setShowWizard(true)} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Plus size={13} /> Connect ERP
          </button>
          <button className="nx-btn" onClick={load} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

      <div className="nx-kpi-grid">
        {[
          { label: 'Total Syncs', value: syncLogs.length, icon: Database, tone: 'purple' },
          { label: 'Successful', value: successCount, icon: CheckCircle, tone: 'green' },
          { label: 'Failed', value: failedCount, icon: XCircle, tone: 'red' },
          { label: 'Active Mappings', value: activeMappings, icon: Link2, tone: 'blue' },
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

      {error && (
        <div style={{ margin: '0 0 16px', padding: '14px 18px', background: 'var(--red-light)', color: 'var(--red-dark)', borderRadius: '10px' }}>
          {error}
        </div>
      )}

      {/* Connected Systems */}
      {connections.length > 0 && (
        <div className="nx-card" style={{ marginBottom: '20px' }}>
          <div className="nx-card-head">
            <div>
              <div className="nx-card-title">Connected Systems</div>
              <div className="nx-card-sub">{connections.length} active ERP connection{connections.length !== 1 ? 's' : ''}</div>
            </div>
          </div>
          <div className="nx-card-body">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {connections.map(conn => {
                const job = syncJobs[conn.system];
                const isBusy = job && (job.status === 'RUNNING' || job.status === 'PENDING');
                return (
                  <div key={conn.id} style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '12px 16px', background: 'var(--bg-secondary)', borderRadius: '10px', border: '1px solid var(--border-light)' }}>
                    <Database size={18} style={{ color: 'var(--purple-dark, #C8400A)', flexShrink: 0 }} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '13px', fontWeight: 700 }}>{conn.system}</div>
                      {job ? (
                        <SyncBadge job={job} />
                      ) : (
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                          {conn.last_synced_at ? `Last synced ${new Date(conn.last_synced_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}` : 'Never synced'}
                        </div>
                      )}
                    </div>
                    <button
                      className="nx-btn"
                      onClick={() => handleSyncNow(conn.system)}
                      disabled={isBusy}
                      style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}
                    >
                      {isBusy ? <Loader2 size={12} className="nx-spin" /> : <RefreshCw size={12} />}
                      {isBusy ? 'Syncing…' : 'Sync Now'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <div className="nx-grid-2">
        {/* Sync Log */}
        <div className="nx-card">
          <div className="nx-card-head">
            <div>
              <div className="nx-card-title">Recent Sync Activity</div>
              <div className="nx-card-sub">Last 20 sync operations across ERP systems</div>
            </div>
          </div>
          <div className="nx-card-body p0">
            {loading ? (
              <div style={{ padding: '24px' }}>
                {[0, 1, 2].map(i => (
                  <div key={i} className="nx-skeleton" style={{ height: '44px', borderRadius: '8px', marginBottom: '8px' }} />
                ))}
              </div>
            ) : syncLogs.length === 0 ? (
              <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
                <Database size={32} style={{ opacity: 0.3, margin: '0 auto 10px' }} />
                <div style={{ fontSize: '13px' }}>No sync history yet</div>
              </div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-light)' }}>
                    {['System', 'Entity', 'Direction', 'Status', 'Records', 'When'].map(h => (
                      <th key={h} style={{ padding: '10px 14px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {syncLogs.slice(0, 20).map(l => {
                    const tone = STATUS_TONE[l.status || 'PENDING'] || STATUS_TONE.PENDING;
                    const StatusIcon = tone.Icon;
                    return (
                      <tr key={l.id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                        <td style={{ padding: '12px 14px', fontSize: '13px', fontWeight: 600 }}>{l.system || '—'}</td>
                        <td style={{ padding: '12px 14px', fontSize: '12px', color: 'var(--text-secondary)' }}>{l.entity_type || '—'}</td>
                        <td style={{ padding: '12px 14px', fontSize: '12px', color: 'var(--text-muted)' }}>{l.direction || '—'}</td>
                        <td style={{ padding: '12px 14px' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '11px', fontWeight: 700, padding: '3px 9px', borderRadius: '20px', background: `var(--${tone.tone}-light)`, color: `var(--${tone.tone}-dark)` }}>
                            <StatusIcon size={11} /> {tone.label}
                          </span>
                        </td>
                        <td style={{ padding: '12px 14px', fontSize: '12px' }}>{l.records_processed || 0}</td>
                        <td style={{ padding: '12px 14px', fontSize: '11px', color: 'var(--text-muted)' }}>
                          {l.started_at ? new Date(l.started_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Field Mappings summary */}
        <div className="nx-card">
          <div className="nx-card-head">
            <div>
              <div className="nx-card-title">Field Mappings</div>
              <div className="nx-card-sub">{activeMappings} active of {mappings.length}</div>
            </div>
            <button className="nx-btn" onClick={() => setShowMappingEditor(true)} style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '5px' }}>
              <Link2 size={12} /> Edit
            </button>
          </div>
          <div className="nx-card-body">
            {loading ? (
              <div>
                {[0, 1, 2].map(i => (
                  <div key={i} className="nx-skeleton" style={{ height: '36px', borderRadius: '8px', marginBottom: '8px' }} />
                ))}
              </div>
            ) : mappings.length === 0 ? (
              <div style={{ padding: '28px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                No field mappings configured
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {mappings.slice(0, 12).map(m => (
                  <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px', background: 'var(--bg-secondary)', borderRadius: '8px', fontSize: '12px' }}>
                    <span style={{ fontFamily: 'var(--mono)', fontWeight: 600 }}>{m.nexus_field || '—'}</span>
                    <span style={{ color: 'var(--text-muted)' }}>→</span>
                    <span style={{ fontFamily: 'var(--mono)', color: 'var(--purple-dark)' }}>{m.erp_field || '—'}</span>
                    {m.entity_type && (
                      <span style={{ fontSize: '10px', color: 'var(--text-muted)', padding: '1px 5px', background: 'var(--bg-tertiary)', borderRadius: '4px' }}>{m.entity_type}</span>
                    )}
                    <span style={{ marginLeft: 'auto', fontSize: '10px', fontWeight: 700, padding: '2px 7px', borderRadius: '12px', background: m.is_active ? 'var(--green-light)' : 'var(--bg-tertiary)', color: m.is_active ? 'var(--green-dark)' : 'var(--text-muted)' }}>
                      {m.is_active ? 'ACTIVE' : 'PAUSED'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
