import React, { useState, useEffect } from 'react';
import {
  BookOpen, CreditCard, MessageCircle, Globe, Link2,
  CheckCircle2, XCircle, ExternalLink, Settings, ChevronRight,
  RefreshCw, Copy, Check, AlertTriangle, Loader2, Plus,
  Trash2, Key, Webhook, Eye, EyeOff, ShoppingCart, BookOpen as ZohoIcon,
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

// Integration metadata
const INTEGRATIONS = [
  { id: 'tally', name: 'Tally', icon: '📒', category: 'Accounting', minPlan: 'GROWTH', description: 'Export invoices and sync with Tally ERP' },
  { id: 'zoho', name: 'Zoho Books', icon: '📒', category: 'Accounting', minPlan: 'GROWTH', description: 'Sync with Zoho Books accounting' },
  { id: 'woocommerce', name: 'WooCommerce', icon: '🛒', category: 'Ecommerce', minPlan: 'STARTER', description: 'Sync orders and inventory with WooCommerce' },
  { id: 'razorpay', name: 'Razorpay', icon: '💳', category: 'Payments', minPlan: 'STARTER', description: 'Accept payments via Razorpay' },
  { id: 'payu', name: 'PayU', icon: '💳', category: 'Payments', minPlan: 'STARTER', description: 'Accept payments via PayU' },
  { id: 'phonepe', name: 'PhonePe', icon: '💳', category: 'Payments', minPlan: 'STARTER', description: 'UPI payments via PhonePe' },
  { id: 'whatsapp', name: 'WhatsApp Business', icon: '💬', category: 'Messaging', minPlan: 'GROWTH', description: 'Send order updates via WhatsApp' },
  { id: 'ondc', name: 'ONDC', icon: '🔷', category: 'Marketplace', minPlan: 'BUSINESS', description: 'Sell on Open Network for Digital Commerce' },
  { id: 'shiprocket', name: 'Shiprocket', icon: '🚚', category: 'Logistics', minPlan: 'STARTER', description: 'Multi-carrier shipping platform' },
  { id: 'delhivery', name: 'Delhivery', icon: '🚚', category: 'Logistics', minPlan: 'STARTER', description: 'Direct Delhivery integration' },
];

const cardStyle = {
  background: 'var(--card-bg)',
  border: '1px solid var(--card-border)',
  borderRadius: 'var(--radius)',
  boxShadow: 'var(--shadow)',
  padding: '20px'
};

const inp: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: '8px',
  border: '1px solid var(--card-border)',
  fontSize: '13px',
  background: 'var(--card-bg)',
  boxSizing: 'border-box',
};

// Plan badge component
const PlanBadge = ({ plan }: { plan: string }) => {
  const colors: Record<string, { bg: string; color: string }> = {
    STARTER: { bg: 'rgba(34,197,94,0.1)', color: 'var(--green)' },
    GROWTH: { bg: 'rgba(59,130,246,0.1)', color: 'var(--blue)' },
    BUSINESS: { bg: 'rgba(139,92,246,0.1)', color: 'var(--purple)' },
  };
  const style = colors[plan] || colors.STARTER;
  return (
    <span style={{
      fontSize: '10px',
      fontWeight: 700,
      padding: '3px 8px',
      borderRadius: '4px',
      background: style.bg,
      color: style.color,
      textTransform: 'uppercase'
    }}>
      {plan}
    </span>
  );
};

// ─── P17-A: WooCommerce Integration ──────────────────────────────
export const WooCommerceIntegration = ({ config, onSave }: { config: any; onSave: (c: any) => void }) => {
  const [form, setForm] = useState({
    store_url: '',
    consumer_key: '',
    consumer_secret: '',
    webhook_secret: '',
    ...config,
  });
  const [showConsumerSecret, setShowConsumerSecret] = useState(false);
  const [showWebhookSecret, setShowWebhookSecret] = useState(false);
  const [testing, setTesting] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [connected, setConnected] = useState<{ connected: boolean; last_sync?: string } | null>(null);
  const { success, error: toastError } = useToast();

  useEffect(() => {
    api.bridges.getWooCommerceStatus().then((res: any) => {
      if (res?.connected) setConnected(res);
    }).catch(() => {});
  }, []);

  const handleTest = async () => {
    if (!form.store_url || !form.consumer_key || !form.consumer_secret) {
      toastError('Fill in Store URL, Consumer Key, and Consumer Secret first');
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const res: any = await api.bridges.testWooCommerce();
      setTestResult({ success: true, message: res?.message || 'Connection successful! WooCommerce store responded.' });
    } catch (e: any) {
      setTestResult({ success: false, message: e.message || 'Connection failed. Check your credentials.' });
    } finally {
      setTesting(false);
    }
  };

  const handleConnect = async () => {
    if (!form.store_url || !form.consumer_key || !form.consumer_secret) {
      toastError('Store URL, Consumer Key and Consumer Secret are required');
      return;
    }
    setConnecting(true);
    try {
      const res: any = await api.bridges.connectWooCommerce({
        store_url: form.store_url,
        consumer_key: form.consumer_key,
        consumer_secret: form.consumer_secret,
        webhook_secret: form.webhook_secret,
      });
      setConnected({ connected: true, last_sync: res?.last_sync || new Date().toISOString() });
      success('WooCommerce connected successfully');
      onSave(form);
    } catch (e: any) {
      toastError('Connection failed', e.message);
    } finally {
      setConnecting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {connected?.connected && (
        <div style={{
          padding: '12px 16px', borderRadius: '8px',
          background: 'rgba(34,197,94,0.08)', border: '1px solid var(--green)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CheckCircle2 size={16} color="var(--green)" />
            <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--green)' }}>Connected</span>
            {connected.last_sync && (
              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                · Last sync: {new Date(connected.last_sync).toLocaleString('en-IN')}
              </span>
            )}
          </div>
          <span style={{
            fontSize: '11px', padding: '3px 10px', background: 'rgba(34,197,94,0.15)',
            color: 'var(--green)', borderRadius: '20px', fontWeight: 700,
          }}>Active</span>
        </div>
      )}

      <div>
        <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Store URL</label>
        <input
          value={form.store_url}
          onChange={e => setForm({ ...form, store_url: e.target.value })}
          placeholder="https://mystore.com"
          style={inp}
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '16px' }}>
        <div>
          <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Consumer Key</label>
          <input
            value={form.consumer_key}
            onChange={e => setForm({ ...form, consumer_key: e.target.value })}
            placeholder="ck_xxxxxxxxxxxxxxxxxxxxxxxx"
            style={inp}
          />
        </div>
        <div>
          <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Consumer Secret</label>
          <div style={{ position: 'relative' }}>
            <input
              type={showConsumerSecret ? 'text' : 'password'}
              value={form.consumer_secret}
              onChange={e => setForm({ ...form, consumer_secret: e.target.value })}
              placeholder="cs_xxxxxxxxxxxxxxxxxxxxxxxx"
              style={{ ...inp, paddingRight: '40px' }}
            />
            <button
              type="button"
              onClick={() => setShowConsumerSecret(v => !v)}
              style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
            >
              {showConsumerSecret ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>
      </div>

      <div>
        <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
          Webhook Secret
          <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginLeft: '8px', fontWeight: 400 }}>(Optional — for verifying incoming webhooks)</span>
        </label>
        <div style={{ position: 'relative' }}>
          <input
            type={showWebhookSecret ? 'text' : 'password'}
            value={form.webhook_secret}
            onChange={e => setForm({ ...form, webhook_secret: e.target.value })}
            placeholder="whsec_xxxxxxxxxxxxxxxx"
            style={{ ...inp, paddingRight: '40px' }}
          />
          <button
            type="button"
            onClick={() => setShowWebhookSecret(v => !v)}
            style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
          >
            {showWebhookSecret ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </div>

      {testResult && (
        <div style={{
          padding: '12px', borderRadius: '8px',
          background: testResult.success ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)',
          border: `1px solid ${testResult.success ? 'var(--green)' : 'var(--red)'}`,
          display: 'flex', alignItems: 'center', gap: '8px',
        }}>
          {testResult.success
            ? <CheckCircle2 size={16} color="var(--green)" />
            : <XCircle size={16} color="var(--red)" />}
          <span style={{ fontSize: '13px' }}>{testResult.message}</span>
        </div>
      )}

      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
        <button
          onClick={handleTest}
          disabled={testing}
          style={{
            padding: '10px 16px', background: 'var(--card-bg)',
            border: '1px solid var(--card-border)', borderRadius: '8px',
            fontSize: '13px', fontWeight: 600, cursor: 'pointer',
            display: 'flex', alignItems: 'center', gap: '6px',
          }}
        >
          {testing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          Test Connection
        </button>
        <button
          onClick={handleConnect}
          disabled={connecting}
          style={{
            padding: '10px 20px', background: 'var(--grad-sun-veggie)', color: '#fff',
            border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600,
            cursor: 'pointer', marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '6px',
          }}
        >
          {connecting ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
          {connected?.connected ? 'Reconnect' : 'Connect'}
        </button>
      </div>
    </div>
  );
};

// ─── P17-B: Zoho Books Integration ───────────────────────────────
export const ZohoBooksIntegration = ({ config, onSave }: { config: any; onSave: (c: any) => void }) => {
  const [form, setForm] = useState({
    organization_id: '',
    client_id: '',
    client_secret: '',
    region: 'IN',
    ...config,
  });
  const [showClientSecret, setShowClientSecret] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [connected, setConnected] = useState<{ connected: boolean; org_name?: string } | null>(null);
  const { success, error: toastError } = useToast();

  useEffect(() => {
    api.externalIntegrations.getZohoBooksStatus().then((res: any) => {
      if (res?.connected) setConnected(res);
    }).catch(() => {});
  }, []);

  const handleConnect = async () => {
    if (!form.organization_id || !form.client_id || !form.client_secret) {
      toastError('Organization ID, Client ID and Client Secret are required');
      return;
    }
    setConnecting(true);
    try {
      const res: any = await api.externalIntegrations.connectZohoBooks({
        organization_id: form.organization_id,
        client_id: form.client_id,
        client_secret: form.client_secret,
        region: form.region,
      });
      if (res?.oauth_url) {
        onSave(form);
        window.location.href = res.oauth_url;
      } else {
        success('Zoho Books connected successfully');
        setConnected({ connected: true, org_name: res?.org_name });
        onSave(form);
      }
    } catch (e: any) {
      toastError('Connection failed', e.message);
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    if (!confirm('Disconnect Zoho Books? This will stop all accounting sync.')) return;
    try {
      await api.externalIntegrations.disconnectZohoBooks();
      setConnected(null);
      success('Zoho Books disconnected');
    } catch (e: any) {
      toastError('Disconnect failed', e.message);
    }
  };

  const REGIONS = [
    { value: 'IN', label: 'India (.in)' },
    { value: 'US', label: 'United States (.com)' },
    { value: 'EU', label: 'Europe (.eu)' },
    { value: 'AU', label: 'Australia (.com.au)' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {connected?.connected && (
        <div style={{
          padding: '12px 16px', borderRadius: '8px',
          background: 'rgba(34,197,94,0.08)', border: '1px solid var(--green)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CheckCircle2 size={16} color="var(--green)" />
            <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--green)' }}>Connected</span>
            {connected.org_name && (
              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>· {connected.org_name}</span>
            )}
          </div>
          <button
            onClick={handleDisconnect}
            style={{
              fontSize: '12px', padding: '4px 12px', borderRadius: '6px',
              background: 'rgba(239,68,68,0.1)', border: '1px solid var(--red)',
              color: 'var(--red)', cursor: 'pointer', fontWeight: 600,
            }}
          >
            Disconnect
          </button>
        </div>
      )}

      <div style={{ ...cardStyle, padding: '12px 16px', background: 'rgba(59,130,246,0.04)', borderColor: 'rgba(59,130,246,0.2)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <AlertTriangle size={16} style={{ color: 'var(--blue)', flexShrink: 0 }} />
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
            Clicking <strong>Connect with Zoho</strong> will redirect you to Zoho's OAuth page to grant access. You'll be returned here after authorizing.
          </p>
        </div>
      </div>

      <div>
        <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Organization ID</label>
        <input
          value={form.organization_id}
          onChange={e => setForm({ ...form, organization_id: e.target.value })}
          placeholder="e.g. 20082568210"
          style={inp}
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '16px' }}>
        <div>
          <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Client ID</label>
          <input
            value={form.client_id}
            onChange={e => setForm({ ...form, client_id: e.target.value })}
            placeholder="1000.XXXXXXXXXXXXXX"
            style={inp}
          />
        </div>
        <div>
          <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Client Secret</label>
          <div style={{ position: 'relative' }}>
            <input
              type={showClientSecret ? 'text' : 'password'}
              value={form.client_secret}
              onChange={e => setForm({ ...form, client_secret: e.target.value })}
              placeholder="••••••••••••••••"
              style={{ ...inp, paddingRight: '40px' }}
            />
            <button
              type="button"
              onClick={() => setShowClientSecret(v => !v)}
              style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
            >
              {showClientSecret ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>
      </div>

      <div>
        <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Region</label>
        <select
          value={form.region}
          onChange={e => setForm({ ...form, region: e.target.value })}
          style={inp}
        >
          {REGIONS.map(r => (
            <option key={r.value} value={r.value}>{r.label}</option>
          ))}
        </select>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button
          onClick={handleConnect}
          disabled={connecting}
          style={{
            padding: '10px 20px', background: 'var(--grad-sun-veggie)', color: '#fff',
            border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600,
            cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px',
          }}
        >
          {connecting ? <Loader2 size={14} className="animate-spin" /> : <ExternalLink size={14} />}
          Connect with Zoho
        </button>
      </div>
    </div>
  );
};

// Tally Integration Component
export const TallyIntegration = ({ config, onSave }: { config: any; onSave: (c: any) => void }) => {
  const [form, setForm] = useState({
    company_name: '',
    server_url: '',
    sync_mode: 'MANUAL',
    sales_ledger: 'Sales @ 18% GST',
    cgst_ledger: 'CGST Output',
    sgst_ledger: 'SGST Output',
    igst_ledger: 'IGST Output',
    ...config
  });
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [exporting, setExporting] = useState(false);
  const { success, error: toastError } = useToast();

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      await api.integrations?.tally?.testConnection?.(form);
      setTestResult({ success: true, message: 'Connection successful! Tally server responded.' });
    } catch (e: any) {
      setTestResult({ success: false, message: e.message || 'Connection failed. Please check server URL.' });
    } finally {
      setTesting(false);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const today = new Date().toISOString().split('T')[0];
      const blob = await api.integrations?.tally?.exportDayBook?.(today) || new Blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tally-export-${today}.xml`;
      a.click();
      success('Day Book exported successfully');
    } catch (e: any) {
      toastError('Export failed', e.message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div>
        <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
          Tally Company Name
        </label>
        <input
          value={form.company_name}
          onChange={e => setForm({ ...form, company_name: e.target.value })}
          placeholder="e.g. Acme Traders Pvt Ltd"
          style={inp}
        />
      </div>

      <div>
        <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
          Tally Server URL
          <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginLeft: '8px' }}>
            (Tally must be running with ODBC/HTTP enabled)
          </span>
        </label>
        <input
          value={form.server_url}
          onChange={e => setForm({ ...form, server_url: e.target.value })}
          placeholder="http://192.168.1.100:9000"
          style={inp}
        />
      </div>

      <div>
        <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
          Sync Mode
        </label>
        <select
          value={form.sync_mode}
          onChange={e => setForm({ ...form, sync_mode: e.target.value })}
          style={inp}
        >
          <option value="MANUAL">Manual Export (download Day Book XML)</option>
          <option value="AUTO_DAILY">Auto-sync daily at 11 PM</option>
          <option value="AUTO_REALTIME">Real-time (on invoice generate)</option>
        </select>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '12px' }}>
        <div>
          <label style={{ fontSize: '11px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>Sales Ledger</label>
          <input value={form.sales_ledger} onChange={e => setForm({ ...form, sales_ledger: e.target.value })} style={inp} />
        </div>
        <div>
          <label style={{ fontSize: '11px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>CGST Ledger</label>
          <input value={form.cgst_ledger} onChange={e => setForm({ ...form, cgst_ledger: e.target.value })} style={inp} />
        </div>
        <div>
          <label style={{ fontSize: '11px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>SGST Ledger</label>
          <input value={form.sgst_ledger} onChange={e => setForm({ ...form, sgst_ledger: e.target.value })} style={inp} />
        </div>
        <div>
          <label style={{ fontSize: '11px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>IGST Ledger</label>
          <input value={form.igst_ledger} onChange={e => setForm({ ...form, igst_ledger: e.target.value })} style={inp} />
        </div>
      </div>

      {testResult && (
        <div style={{
          padding: '12px',
          borderRadius: '8px',
          background: testResult.success ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)',
          border: `1px solid ${testResult.success ? 'var(--green)' : 'var(--red)'}`,
          display: 'flex',
          alignItems: 'center',
          gap: '8px'
        }}>
          {testResult.success ? <CheckCircle2 size={16} color="var(--green)" /> : <XCircle size={16} color="var(--red)" />}
          <span style={{ fontSize: '13px' }}>{testResult.message}</span>
        </div>
      )}

      <div style={{ display: 'flex', gap: '12px' }}>
        <button
          onClick={handleTest}
          disabled={testing || !form.server_url}
          style={{
            padding: '10px 16px',
            background: 'var(--card-bg)',
            border: '1px solid var(--card-border)',
            borderRadius: '8px',
            fontSize: '13px',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          {testing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          Test Connection
        </button>
        <button
          onClick={handleExport}
          disabled={exporting}
          style={{
            padding: '10px 16px',
            background: 'var(--card-bg)',
            border: '1px solid var(--card-border)',
            borderRadius: '8px',
            fontSize: '13px',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          {exporting ? <Loader2 size={14} className="animate-spin" /> : <ExternalLink size={14} />}
          Export Day Book
        </button>
        <button
          onClick={() => onSave(form)}
          style={{
            padding: '10px 20px',
            background: 'var(--grad-sun-veggie)',
            color: '#fff',
            border: 'none',
            borderRadius: '8px',
            fontSize: '13px',
            fontWeight: 600,
            cursor: 'pointer',
            marginLeft: 'auto'
          }}
        >
          Save Configuration
        </button>
      </div>
    </div>
  );
};

// Payment Gateways Component
export const PaymentGateways = ({ configs, onSave }: { configs: any; onSave: (c: any) => void }) => {
  const [activeGateway, setActiveGateway] = useState<'razorpay' | 'payu' | 'phonepe' | null>('razorpay');
  const [form, setForm] = useState({
    razorpay: { key_id: '', key_secret: '', mode: 'test', webhook_secret: '', ...configs?.razorpay },
    payu: { merchant_key: '', salt: '', mode: 'test', ...configs?.payu },
    phonepe: { merchant_id: '', salt_key: '', mode: 'test', ...configs?.phonepe },
  });
  const [testing, setTesting] = useState(false);
  const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({});
  const { success, error: toastError } = useToast();

  const handleTest = async (gateway: string) => {
    setTesting(true);
    try {
      await api.integrations?.payments?.test?.(gateway, form[gateway as keyof typeof form]);
      success(`${gateway} connection test successful`);
    } catch (e: any) {
      toastError('Test failed', e.message);
    } finally {
      setTesting(false);
    }
  };

  const gateways = [
    { id: 'razorpay', name: 'Razorpay', icon: '💳', color: '#3395ff' },
    { id: 'payu', name: 'PayU', icon: '💳', color: '#7fc141' },
    { id: 'phonepe', name: 'PhonePe', icon: '💳', color: '#5f259f' },
  ];

  return (
    <div>
      <div style={{ display: 'flex', gap: '12px', marginBottom: '20px' }}>
        {gateways.map(g => (
          <button
            key={g.id}
            onClick={() => setActiveGateway(g.id as any)}
            style={{
              padding: '12px 20px',
              borderRadius: '10px',
              border: `2px solid ${activeGateway === g.id ? g.color : 'var(--card-border)'}`,
              background: activeGateway === g.id ? `${g.color}10` : 'var(--card-bg)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontWeight: 600
            }}
          >
            <span>{g.icon}</span>
            {g.name}
          </button>
        ))}
      </div>

      {activeGateway === 'razorpay' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '16px' }}>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Key ID</label>
              <input
                value={form.razorpay.key_id}
                onChange={e => setForm({ ...form, razorpay: { ...form.razorpay, key_id: e.target.value } })}
                placeholder="rzp_test_..."
                style={inp}
              />
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Key Secret</label>
              <div style={{ position: 'relative' }}>
                <input
                  type={showSecrets.razorpay_secret ? 'text' : 'password'}
                  value={form.razorpay.key_secret}
                  onChange={e => setForm({ ...form, razorpay: { ...form.razorpay, key_secret: e.target.value } })}
                  placeholder="••••••••"
                  style={{ ...inp, paddingRight: '40px' }}
                />
                <button
                  onClick={() => setShowSecrets({ ...showSecrets, razorpay_secret: !showSecrets.razorpay_secret })}
                  style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
                >
                  {showSecrets.razorpay_secret ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>
          </div>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Mode</label>
            <div style={{ display: 'flex', gap: '12px' }}>
              {['test', 'live'].map(mode => (
                <label key={mode} style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    checked={form.razorpay.mode === mode}
                    onChange={() => setForm({ ...form, razorpay: { ...form.razorpay, mode } })}
                  />
                  <span style={{ textTransform: 'capitalize' }}>{mode}</span>
                </label>
              ))}
            </div>
          </div>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
              Webhook Secret
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginLeft: '8px' }}>(Optional)</span>
            </label>
            <input
              type="password"
              value={form.razorpay.webhook_secret}
              onChange={e => setForm({ ...form, razorpay: { ...form.razorpay, webhook_secret: e.target.value } })}
              placeholder="whsec_..."
              style={inp}
            />
          </div>
          <div style={{ display: 'flex', gap: '12px' }}>
            <button
              onClick={() => handleTest('razorpay')}
              disabled={testing || !form.razorpay.key_id}
              style={{ padding: '10px 16px', background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
            >
              {testing ? <Loader2 size={14} className="animate-spin" /> : 'Test Connection'}
            </button>
            <button
              onClick={() => onSave({ ...configs, razorpay: form.razorpay })}
              style={{ padding: '10px 20px', background: '#3395ff', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', marginLeft: 'auto' }}
            >
              Save Razorpay Config
            </button>
          </div>
        </div>
      )}

      {activeGateway === 'payu' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '16px' }}>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Merchant Key</label>
              <input
                value={form.payu.merchant_key}
                onChange={e => setForm({ ...form, payu: { ...form.payu, merchant_key: e.target.value } })}
                placeholder="gtKFFx..."
                style={inp}
              />
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Salt</label>
              <input
                type="password"
                value={form.payu.salt}
                onChange={e => setForm({ ...form, payu: { ...form.payu, salt: e.target.value } })}
                placeholder="••••••••"
                style={inp}
              />
            </div>
          </div>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Mode</label>
            <div style={{ display: 'flex', gap: '12px' }}>
              {['test', 'live'].map(mode => (
                <label key={mode} style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    checked={form.payu.mode === mode}
                    onChange={() => setForm({ ...form, payu: { ...form.payu, mode } })}
                  />
                  <span style={{ textTransform: 'capitalize' }}>{mode}</span>
                </label>
              ))}
            </div>
          </div>
          <div style={{ display: 'flex', gap: '12px' }}>
            <button
              onClick={() => handleTest('payu')}
              disabled={testing || !form.payu.merchant_key}
              style={{ padding: '10px 16px', background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
            >
              {testing ? <Loader2 size={14} className="animate-spin" /> : 'Test Connection'}
            </button>
            <button
              onClick={() => onSave({ ...configs, payu: form.payu })}
              style={{ padding: '10px 20px', background: '#7fc141', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', marginLeft: 'auto' }}
            >
              Save PayU Config
            </button>
          </div>
        </div>
      )}

      {activeGateway === 'phonepe' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '16px' }}>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Merchant ID</label>
              <input
                value={form.phonepe.merchant_id}
                onChange={e => setForm({ ...form, phonepe: { ...form.phonepe, merchant_id: e.target.value } })}
                placeholder="PGTESTPAYUAT..."
                style={inp}
              />
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Salt Key</label>
              <input
                type="password"
                value={form.phonepe.salt_key}
                onChange={e => setForm({ ...form, phonepe: { ...form.phonepe, salt_key: e.target.value } })}
                placeholder="••••••••"
                style={inp}
              />
            </div>
          </div>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Mode</label>
            <div style={{ display: 'flex', gap: '12px' }}>
              {['test', 'live'].map(mode => (
                <label key={mode} style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    checked={form.phonepe.mode === mode}
                    onChange={() => setForm({ ...form, phonepe: { ...form.phonepe, mode } })}
                  />
                  <span style={{ textTransform: 'capitalize' }}>{mode}</span>
                </label>
              ))}
            </div>
          </div>
          <button
            onClick={() => onSave({ ...configs, phonepe: form.phonepe })}
            style={{ padding: '10px 20px', background: '#5f259f', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', alignSelf: 'flex-end' }}
          >
            Save PhonePe Config
          </button>
        </div>
      )}
    </div>
  );
};

// WhatsApp Integration Component
export const WhatsAppIntegration = ({ config, onSave }: { config: any; onSave: (c: any) => void }) => {
  const [form, setForm] = useState({
    provider: 'WATI',
    api_key: '',
    phone_number_id: '',
    webhook_verify_token: '',
    templates: [],
    ...config
  });
  const [syncing, setSyncing] = useState(false);
  const { success, error: toastError } = useToast();

  const providers = [
    { id: 'WATI', name: 'Wati', description: 'Popular WhatsApp Business API provider' },
    { id: 'INTERAKT', name: 'Interakt', description: 'Official WhatsApp Business Solution Provider' },
    { id: 'AI_SENSY', name: 'AiSensy', description: 'AI-powered WhatsApp marketing platform' },
    { id: 'META_DIRECT', name: 'Meta Direct', description: 'Direct Meta Business Platform integration' },
  ];

  const defaultTemplates = [
    { code: 'order_confirmation', name: 'Order Confirmation', variables: ['customer_name', 'order_number', 'total_amount'] },
    { code: 'order_shipped', name: 'Order Shipped', variables: ['customer_name', 'order_number', 'tracking_url'] },
    { code: 'order_delivered', name: 'Order Delivered', variables: ['customer_name', 'order_number'] },
    { code: 'payment_received', name: 'Payment Received', variables: ['customer_name', 'order_number', 'amount'] },
  ];

  const handleSyncTemplates = async () => {
    setSyncing(true);
    try {
      const templates = await api.integrations?.whatsapp?.syncTemplates?.();
      setForm({ ...form, templates: templates || defaultTemplates });
      success('Templates synced successfully');
    } catch (e: any) {
      toastError('Sync failed', e.message);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div>
        <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Provider</label>
        <select value={form.provider} onChange={e => setForm({ ...form, provider: e.target.value })} style={inp}>
          {providers.map(p => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
          {providers.find(p => p.id === form.provider)?.description}
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '16px' }}>
        <div>
          <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>API Key</label>
          <input
            type="password"
            value={form.api_key}
            onChange={e => setForm({ ...form, api_key: e.target.value })}
            placeholder="Your provider API key"
            style={inp}
          />
        </div>
        <div>
          <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Phone Number ID</label>
          <input
            value={form.phone_number_id}
            onChange={e => setForm({ ...form, phone_number_id: e.target.value })}
            placeholder="+91xxxxxxxxxx"
            style={inp}
          />
        </div>
      </div>

      <div>
        <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
          Webhook Verify Token
          <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginLeft: '8px' }}>(For incoming message verification)</span>
        </label>
        <input
          value={form.webhook_verify_token}
          onChange={e => setForm({ ...form, webhook_verify_token: e.target.value })}
          placeholder="Generate a random string"
          style={inp}
        />
      </div>

      <div style={{ ...cardStyle, padding: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
          <h4 style={{ fontSize: '13px', fontWeight: 600 }}>Message Templates</h4>
          <button
            onClick={handleSyncTemplates}
            disabled={syncing}
            style={{ padding: '6px 12px', background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '6px', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            {syncing ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
            Sync from Meta
          </button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {(form.templates?.length ? form.templates : defaultTemplates).map((t: any) => (
            <div key={t.code} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px', background: 'var(--cream)', borderRadius: '6px' }}>
              <MessageCircle size={16} style={{ color: 'var(--green)' }} />
              <div style={{ flex: 1 }}>
                <span style={{ fontWeight: 600, fontSize: '13px' }}>{t.name}</span>
                <div style={{ display: 'flex', gap: '4px', marginTop: '2px' }}>
                  {t.variables?.map((v: string) => (
                    <span key={v} style={{ fontSize: '10px', padding: '2px 6px', background: 'var(--cream-2)', borderRadius: '4px' }}>{`{{${v}}}`}</span>
                  ))}
                </div>
              </div>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--mono)' }}>{t.code}</span>
            </div>
          ))}
        </div>
      </div>

      <button
        onClick={() => onSave(form)}
        style={{ padding: '10px 20px', background: 'var(--green)', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', alignSelf: 'flex-end' }}
      >
        Save WhatsApp Config
      </button>
    </div>
  );
};

// ONDC Integration Component
export const ONDCIntegration = ({ config, onSave }: { config: any; onSave: (c: any) => void }) => {
  const [form, setForm] = useState({
    subscriber_id: '',
    signing_public_key: '',
    unique_key_id: '',
    enable_catalog_sync: true,
    ...config
  });
  const [generating, setGenerating] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const { success, error: toastError } = useToast();

  const handleGenerateKeys = async () => {
    setGenerating(true);
    try {
      const keys = await api.integrations?.ondc?.generateKeys?.();
      setForm({
        ...form,
        signing_public_key: keys?.public_key || 'Generated public key will appear here',
        unique_key_id: keys?.key_id || `key-${Date.now()}`
      });
      success('Key pair generated successfully');
    } catch (e: any) {
      toastError('Key generation failed', e.message);
    } finally {
      setGenerating(false);
    }
  };

  const handleSyncCatalog = async () => {
    setSyncing(true);
    try {
      await api.integrations?.ondc?.syncCatalog?.();
      success('Catalog synced to ONDC network');
    } catch (e: any) {
      toastError('Catalog sync failed', e.message);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ ...cardStyle, background: 'rgba(59,130,246,0.05)', borderColor: 'rgba(59,130,246,0.2)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <AlertTriangle size={20} style={{ color: 'var(--blue)' }} />
          <p style={{ fontSize: '13px', color: 'var(--text-primary)' }}>
            <strong>ONDC Integration</strong> requires registration on the ONDC registry.
            Submit your public key to complete onboarding.
          </p>
        </div>
      </div>

      <div>
        <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
          Subscriber ID
          <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginLeft: '8px' }}>(Assigned by ONDC registry)</span>
        </label>
        <input
          value={form.subscriber_id}
          onChange={e => setForm({ ...form, subscriber_id: e.target.value })}
          placeholder="your-company.com"
          style={inp}
        />
      </div>

      <div>
        <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Unique Key ID</label>
        <input
          value={form.unique_key_id}
          onChange={e => setForm({ ...form, unique_key_id: e.target.value })}
          placeholder="Will be generated with keys"
          style={inp}
        />
      </div>

      <div>
        <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
          Signing Key (Ed25519)
        </label>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
          <textarea
            value={form.signing_public_key}
            readOnly
            placeholder="Click Generate to create key pair"
            style={{ ...inp, flex: 1, minHeight: '80px', fontFamily: 'var(--mono)', fontSize: '11px' }}
          />
          <button
            onClick={handleGenerateKeys}
            disabled={generating}
            style={{
              padding: '10px 16px', background: 'var(--blue)', color: '#fff',
              border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600,
              cursor: 'pointer', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: '6px',
            }}
          >
            {generating ? <Loader2 size={14} className="animate-spin" /> : <Key size={14} />}
            Generate Keys
          </button>
        </div>
        {form.signing_public_key && (
          <p style={{ fontSize: '11px', color: 'var(--red)', marginTop: '8px' }}>
            Submit this public key to ONDC registry. Private key is stored securely on server.
          </p>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <input
          type="checkbox"
          checked={form.enable_catalog_sync}
          onChange={e => setForm({ ...form, enable_catalog_sync: e.target.checked })}
          id="catalog-sync"
        />
        <label htmlFor="catalog-sync" style={{ fontSize: '13px', cursor: 'pointer' }}>
          Enable automatic catalog sync on product updates
        </label>
      </div>

      <div style={{ display: 'flex', gap: '12px' }}>
        <button
          onClick={handleSyncCatalog}
          disabled={syncing || !form.subscriber_id}
          style={{
            padding: '10px 16px', background: 'var(--card-bg)', border: '1px solid var(--card-border)',
            borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
            display: 'flex', alignItems: 'center', gap: '6px',
          }}
        >
          {syncing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          Push Catalog to Network
        </button>
        <button
          onClick={() => onSave(form)}
          style={{ padding: '10px 20px', background: 'var(--blue)', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', marginLeft: 'auto' }}
        >
          Save ONDC Config
        </button>
      </div>
    </div>
  );
};

// Inbound Webhooks Component
export const InboundWebhooks = ({ webhooks, onSave }: { webhooks: any[]; onSave: (w: any[]) => void }) => {
  const [items, setItems] = useState<any[]>(webhooks || []);
  const [showAdd, setShowAdd] = useState(false);
  const [newWebhook, setNewWebhook] = useState({ name: '', path: '', secret: '' });
  const { success } = useToast();

  const baseUrl = typeof window !== 'undefined' ? `${window.location.origin}/api/webhooks/inbound` : '';

  const handleAdd = () => {
    if (!newWebhook.name || !newWebhook.path) return;
    const webhook = {
      id: `wh-${Date.now()}`,
      ...newWebhook,
      fullUrl: `${baseUrl}/${newWebhook.path}`,
      created_at: new Date().toISOString()
    };
    const updated = [...items, webhook];
    setItems(updated);
    onSave(updated);
    setNewWebhook({ name: '', path: '', secret: '' });
    setShowAdd(false);
    success('Inbound webhook created');
  };

  const handleDelete = (id: string) => {
    const updated = items.filter(w => w.id !== id);
    setItems(updated);
    onSave(updated);
  };

  const copyUrl = (url: string) => {
    navigator.clipboard.writeText(url);
    success('URL copied to clipboard');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button
          onClick={() => setShowAdd(true)}
          style={{
            padding: '8px 14px', background: 'var(--grad-sun-veggie)', color: '#fff',
            border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600,
            cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px',
          }}
        >
          <Plus size={14} /> Add Webhook
        </button>
      </div>

      {showAdd && (
        <div style={{ ...cardStyle, padding: '16px' }}>
          <h4 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '12px' }}>Create Inbound Webhook</h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>Name</label>
              <input
                value={newWebhook.name}
                onChange={e => setNewWebhook({ ...newWebhook, name: e.target.value })}
                placeholder="e.g. Shopify Order Sync"
                style={inp}
              />
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>Path</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <code style={{ fontSize: '12px', color: 'var(--text-muted)' }}>/api/webhooks/inbound/</code>
                <input
                  value={newWebhook.path}
                  onChange={e => setNewWebhook({ ...newWebhook, path: e.target.value.replace(/[^a-z0-9-_]/gi, '') })}
                  placeholder="shopify-orders"
                  style={{ ...inp, flex: 1 }}
                />
              </div>
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>
                HMAC Secret (Optional)
              </label>
              <input
                type="password"
                value={newWebhook.secret}
                onChange={e => setNewWebhook({ ...newWebhook, secret: e.target.value })}
                placeholder="For request signature verification"
                style={inp}
              />
            </div>
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button
                onClick={() => setShowAdd(false)}
                style={{ padding: '8px 16px', background: 'var(--cream)', border: '1px solid var(--card-border)', borderRadius: '6px', fontSize: '13px', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                onClick={handleAdd}
                disabled={!newWebhook.name || !newWebhook.path}
                style={{ padding: '8px 16px', background: 'var(--grad-sun-veggie)', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
              >
                Create
              </button>
            </div>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {items.length === 0 && (
          <div style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
            <Webhook size={32} style={{ marginBottom: '8px', opacity: 0.5 }} />
            <p>No inbound webhooks configured yet</p>
          </div>
        )}
        {items.map(webhook => (
          <div key={webhook.id} style={{ ...cardStyle, padding: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Webhook size={16} style={{ color: 'var(--purple)' }} />
                <span style={{ fontWeight: 600 }}>{webhook.name}</span>
              </div>
              <button
                onClick={() => handleDelete(webhook.id)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--red)' }}
              >
                <Trash2 size={14} />
              </button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'var(--cream)', padding: '8px 12px', borderRadius: '6px' }}>
              <code style={{ flex: 1, fontSize: '11px', fontFamily: 'var(--mono)', wordBreak: 'break-all' }}>
                {webhook.fullUrl}
              </code>
              <button
                onClick={() => copyUrl(webhook.fullUrl)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--purple)' }}
                title="Copy URL"
              >
                <Copy size={14} />
              </button>
            </div>
            {webhook.secret && (
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '8px' }}>
                HMAC signature verification enabled
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

// Main Integrations Tab
export default function IntegrationsTab() {
  const [integrations, setIntegrations] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);
  const [activeIntegration, setActiveIntegration] = useState<string | null>(null);
  const { success, error: toastError } = useToast();

  useEffect(() => {
    loadIntegrations();
  }, []);

  const loadIntegrations = async () => {
    try {
      const data = await api.integrations?.list?.() || {};
      setIntegrations(data);
    } catch (e) {
      console.error('Failed to load integrations');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (id: string, config: any) => {
    try {
      await api.integrations?.save?.(id, config);
      setIntegrations({ ...integrations, [id]: { ...integrations[id], config, enabled: true } });
      success(`${INTEGRATIONS.find(i => i.id === id)?.name} configuration saved`);
    } catch (e: any) {
      toastError('Save failed', e.message);
    }
  };

  const renderIntegrationDetail = () => {
    if (!activeIntegration) return null;

    const integration = INTEGRATIONS.find(i => i.id === activeIntegration);
    if (!integration) return null;

    const config = integrations[activeIntegration]?.config || {};

    return (
      <div style={{ ...cardStyle }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
          <button
            onClick={() => setActiveIntegration(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
          >
            <ChevronRight size={20} style={{ transform: 'rotate(180deg)' }} />
          </button>
          <span style={{ fontSize: '24px' }}>{integration.icon}</span>
          <div>
            <h3 style={{ fontSize: '16px', fontWeight: 700 }}>{integration.name}</h3>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{integration.category}</span>
          </div>
          <PlanBadge plan={integration.minPlan} />
        </div>

        {activeIntegration === 'tally' && (
          <TallyIntegration config={config} onSave={c => handleSave('tally', c)} />
        )}
        {(activeIntegration === 'razorpay' || activeIntegration === 'payu' || activeIntegration === 'phonepe') && (
          <PaymentGateways configs={integrations} onSave={c => handleSave('payments', c)} />
        )}
        {activeIntegration === 'whatsapp' && (
          <WhatsAppIntegration config={config} onSave={c => handleSave('whatsapp', c)} />
        )}
        {activeIntegration === 'ondc' && (
          <ONDCIntegration config={config} onSave={c => handleSave('ondc', c)} />
        )}
        {activeIntegration === 'woocommerce' && (
          <WooCommerceIntegration config={config} onSave={c => handleSave('woocommerce', c)} />
        )}
        {activeIntegration === 'zoho' && (
          <ZohoBooksIntegration config={config} onSave={c => handleSave('zoho', c)} />
        )}
        {(activeIntegration === 'shiprocket' || activeIntegration === 'delhivery') && (
          <div style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
            <p>Configure this integration in the Logistics settings.</p>
          </div>
        )}
      </div>
    );
  };

  const renderIntegrationGrid = () => {
    const categories = ['Ecommerce', 'Accounting', 'Payments', 'Messaging', 'Marketplace', 'Logistics'];

    return (
      <>
        {categories.map(category => {
          const items = INTEGRATIONS.filter(i => i.category === category);
          if (items.length === 0) return null;

          return (
            <div key={category} style={{ marginBottom: '24px' }}>
              <h3 style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: '12px' }}>
                {category}
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
                {items.map(integration => {
                  const isEnabled = integrations[integration.id]?.enabled;
                  return (
                    <div
                      key={integration.id}
                      onClick={() => setActiveIntegration(integration.id)}
                      style={{
                        ...cardStyle,
                        padding: '16px',
                        cursor: 'pointer',
                        transition: 'all 0.2s',
                        borderColor: isEnabled ? 'var(--green)' : undefined,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                        <span style={{ fontSize: '28px' }}>{integration.icon}</span>
                        <div style={{ flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                            <span style={{ fontWeight: 600 }}>{integration.name}</span>
                            {isEnabled && <CheckCircle2 size={14} color="var(--green)" />}
                          </div>
                          <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '8px' }}>
                            {integration.description}
                          </p>
                          <PlanBadge plan={integration.minPlan} />
                        </div>
                        <ChevronRight size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}

        <div style={{ marginTop: '32px' }}>
          <h3 style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: '12px' }}>
            Custom Integrations
          </h3>
          <InboundWebhooks
            webhooks={integrations.inbound_webhooks || []}
            onSave={w => handleSave('inbound_webhooks', w)}
          />
        </div>
      </>
    );
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: '48px' }}>
        <Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} />
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      {activeIntegration ? renderIntegrationDetail() : renderIntegrationGrid()}
    </div>
  );
}
