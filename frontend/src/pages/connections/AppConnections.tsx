import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Search,
  Plug,
  Loader2,
  Eye,
  EyeOff,
  AlertCircle,
  AlertTriangle,
  ExternalLink,
  CheckCircle2,
  Clock,
  RefreshCw,
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';
import Modal from '../../components/ui/Modal';
import ConnectionDetailPanel from './ConnectionDetailPanel';

// ─── Types ─────────────────────────────────────────────────────────────────

interface CredentialField {
  key: string;
  label: string;
  type: 'text' | 'password' | 'url' | 'select' | 'textarea';
  required: boolean;
  placeholder?: string;
  help_text?: string;
  options?: { value: string; label: string }[];
}

interface ChannelCapabilities {
  orders: boolean;
  products: boolean;
  inventory: boolean;
  customers: boolean;
  webhooks: boolean;
  fulfillment: boolean;
  pricing: boolean;
}

interface Channel {
  code: string;
  name: string;
  description: string;
  auth_type: 'oauth' | 'api_key' | 'basic' | 'bearer';
  icon: string;
  capabilities: ChannelCapabilities;
  credential_fields: CredentialField[];
  is_bridge_connection: boolean;
  bridge_url: string;
  default_sync_interval_minutes: number;
  supports_realtime: boolean;
  oauth?: { authorize_url: string; token_url: string; scopes: string[] } | null;
}

interface Connection {
  id: string;
  channel_code: string;
  connection_name: string;
  status: 'ACTIVE' | 'PAUSED' | 'ERROR' | 'REAUTH_NEEDED';
  health_status?: { healthy?: boolean; status?: string; latency_ms?: number; checked_at?: string };
  last_sync_at?: string;
  last_webhook_at?: string;
  webhook_endpoint_url?: string;
  created_at: string;
}

interface ChannelSummary {
  channel: Channel;
  status: 'connected' | 'not_connected';
  connections: Connection[];
  has_errors: boolean;
}

type CardStatus = 'connected' | 'disconnected' | 'error' | 'paused' | 'reauth';

// ─── Catalog metadata ──────────────────────────────────────────────────────

const CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'ecommerce', label: 'Storefronts' },
  { id: 'marketplaces', label: 'Marketplaces' },
  { id: 'social', label: 'Social' },
] as const;

const CATEGORY_CHANNELS: Record<string, string[]> = {
  ecommerce: ['shopify', 'webflow', 'wix', 'hostinger', 'dukaan'],
  marketplaces: ['amazon', 'flipkart', 'meesho', 'jiomart', 'myntra', 'ebay'],
  social: ['facebook', 'instagram', 'whatsapp'],
};

const CHANNEL_INITIAL: Record<string, string> = {
  shopify: 'Sh', webflow: 'Wf', wix: 'Wx', hostinger: 'Ho', dukaan: 'Du',
  amazon: 'Am', flipkart: 'Fk', meesho: 'Me', jiomart: 'Jm', myntra: 'My', ebay: 'eB',
  facebook: 'Fb', instagram: 'Ig', whatsapp: 'Wa',
};

const SETUP_TIMES: Record<string, number> = {
  shopify: 3, webflow: 5, wix: 3, hostinger: 4, dukaan: 5,
  amazon: 8, flipkart: 8, meesho: 6, jiomart: 7, myntra: 8, ebay: 5,
  facebook: 4, instagram: 4, whatsapp: 3,
};

const SYNC_LABELS: Array<keyof ChannelCapabilities> = [
  'orders', 'products', 'inventory', 'customers', 'webhooks', 'fulfillment',
];

// ─── Helpers ───────────────────────────────────────────────────────────────

function formatRelative(dateStr?: string): string {
  if (!dateStr) return '—';
  const date = new Date(dateStr);
  const now = Date.now();
  const diffMins = Math.floor((now - date.getTime()) / 60000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

function getCardStatus(summary?: ChannelSummary): CardStatus {
  if (!summary || summary.status !== 'connected') return 'disconnected';
  const conn = summary.connections[0];
  if (!conn) return 'disconnected';
  if (conn.status === 'ERROR' || summary.has_errors) return 'error';
  if (conn.status === 'PAUSED') return 'paused';
  if (conn.status === 'REAUTH_NEEDED') return 'reauth';
  return 'connected';
}

function activeSyncs(c: ChannelCapabilities): string[] {
  return SYNC_LABELS.filter((k) => c[k]).map((k) => k.charAt(0).toUpperCase() + k.slice(1));
}

// ─── Status badge — matches the app-wide badge-* classes ───────────────────

function StatusBadge({ status }: { status: CardStatus }) {
  const cfg = {
    connected:    { cls: 'badge-delivered', label: 'CONNECTED' },
    disconnected: { cls: 'badge-pending',   label: 'NOT CONNECTED' },
    paused:       { cls: 'badge-pending',   label: 'PAUSED' },
    error:        { cls: 'badge-cancelled', label: 'ERROR' },
    reauth:       { cls: 'badge-cancelled', label: 'REAUTH NEEDED' },
  }[status];
  return (
    <span className={`badge ${cfg.cls}`}>
      <span className="badge-dot" />
      {cfg.label}
    </span>
  );
}

// ─── Channel monogram (matches data-table cell density) ────────────────────

function ChannelMark({ code, size = 28 }: { code: string; size?: number }) {
  const initial = CHANNEL_INITIAL[code] || code.slice(0, 2).toUpperCase();
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--bg-secondary)',
        border: '1px solid var(--border-light)',
        borderRadius: 'var(--radius-sm)',
        fontFamily: 'var(--mono)',
        fontSize: size <= 28 ? 11 : 13,
        fontWeight: 600,
        letterSpacing: '0.02em',
        color: 'var(--text-secondary)',
        flexShrink: 0,
      }}
    >
      {initial}
    </span>
  );
}

// ─── Connect Modal — uses nx-input, nx-btn, nx-btn-primary ─────────────────

interface ConnectModalProps {
  open: boolean;
  channel: Channel | null;
  onClose: () => void;
  onConnect: (credentials: Record<string, string>) => void;
  isLoading: boolean;
}

function ConnectModal({ open, channel, onClose, onConnect, isLoading }: ConnectModalProps) {
  const [formData, setFormData] = useState<Record<string, string>>({});
  const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (open) {
      setFormData({});
      setShowSecrets({});
      setErrors({});
    }
  }, [open]);

  if (!channel) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    channel.credential_fields.forEach((f) => {
      if (f.required && !formData[f.key]?.trim()) next[f.key] = 'Required';
    });
    if (Object.keys(next).length > 0) {
      setErrors(next);
      return;
    }
    onConnect(formData);
  };

  return (
    <Modal open={open} onClose={onClose} size="md" ariaLabel={`Connect ${channel.name}`}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <header style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <ChannelMark code={channel.icon} size={36} />
          <div>
            <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: 16, fontWeight: 600, color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>
              Connect {channel.name}
            </h3>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              {channel.auth_type === 'oauth' ? 'OAuth handshake' : 'API credentials'} · ~{SETUP_TIMES[channel.icon] || 5} min
            </p>
          </div>
        </header>

        {channel.is_bridge_connection ? (
          <>
            <div className="nx-error-banner" style={{ background: 'var(--lemon-soft)', borderColor: 'var(--lemon-light)', color: 'var(--lemon-dark)' }}>
              <AlertCircle size={14} />
              <span>This channel uses a bridge handshake. You will be redirected to complete authentication.</span>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <a href={channel.bridge_url} className="nx-btn nx-btn-primary" style={{ flex: 1, textDecoration: 'none' }}>
                <ExternalLink size={14} /> Open bridge
              </a>
              <button type="button" onClick={onClose} className="nx-btn">Cancel</button>
            </div>
          </>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {channel.credential_fields.map((field) => (
              <div key={field.key}>
                <label className="nx-label" htmlFor={`field-${field.key}`}>
                  {field.label}
                  {field.required && <span style={{ color: 'var(--red)', marginLeft: 4 }}>*</span>}
                </label>
                {field.type === 'select' ? (
                  <select
                    id={`field-${field.key}`}
                    className="nx-input"
                    value={formData[field.key] || ''}
                    onChange={(e) => {
                      setFormData((p) => ({ ...p, [field.key]: e.target.value }));
                      setErrors((p) => ({ ...p, [field.key]: '' }));
                    }}
                  >
                    <option value="">Select…</option>
                    {field.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                ) : field.type === 'textarea' ? (
                  <textarea
                    id={`field-${field.key}`}
                    rows={3}
                    className="nx-input"
                    style={{ resize: 'vertical', fontFamily: 'var(--mono)', fontSize: 12 }}
                    placeholder={field.placeholder}
                    value={formData[field.key] || ''}
                    onChange={(e) => {
                      setFormData((p) => ({ ...p, [field.key]: e.target.value }));
                      setErrors((p) => ({ ...p, [field.key]: '' }));
                    }}
                  />
                ) : (
                  <div style={{ position: 'relative' }}>
                    <input
                      id={`field-${field.key}`}
                      type={field.type === 'password' && !showSecrets[field.key] ? 'password' : 'text'}
                      className="nx-input"
                      style={field.type === 'password' ? { paddingRight: 36, fontFamily: 'var(--mono)', fontSize: 12 } : undefined}
                      placeholder={field.placeholder}
                      value={formData[field.key] || ''}
                      onChange={(e) => {
                        setFormData((p) => ({ ...p, [field.key]: e.target.value }));
                        setErrors((p) => ({ ...p, [field.key]: '' }));
                      }}
                    />
                    {field.type === 'password' && (
                      <button
                        type="button"
                        aria-label={showSecrets[field.key] ? 'Hide secret' : 'Show secret'}
                        onClick={() => setShowSecrets((p) => ({ ...p, [field.key]: !p[field.key] }))}
                        style={{
                          position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)',
                          background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)',
                          padding: 4,
                        }}
                      >
                        {showSecrets[field.key] ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    )}
                  </div>
                )}
                {field.help_text && (
                  <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>{field.help_text}</p>
                )}
                {errors[field.key] && (
                  <p style={{ fontSize: 11, color: 'var(--red)', marginTop: 4, fontWeight: 500 }}>{errors[field.key]}</p>
                )}
              </div>
            ))}

            <div style={{ display: 'flex', gap: 8, paddingTop: 4 }}>
              <button type="submit" disabled={isLoading} className="nx-btn nx-btn-primary" style={{ flex: 1 }}>
                {isLoading ? <><Loader2 size={14} className="animate-spin" /> Validating…</> : <><Plug size={14} /> Connect</>}
              </button>
              <button type="button" onClick={onClose} disabled={isLoading} className="nx-btn">Cancel</button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}

// ─── Main page ─────────────────────────────────────────────────────────────

export default function AppConnections() {
  const { success, error: toastError } = useToast();
  const [channels, setChannels] = useState<Channel[]>([]);
  const [summaries, setSummaries] = useState<Record<string, ChannelSummary>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [activeStatus, setActiveStatus] = useState<'all' | 'connected' | 'disconnected' | 'error'>('all');

  const [selectedChannel, setSelectedChannel] = useState<Channel | null>(null);
  const [selectedSummary, setSelectedSummary] = useState<ChannelSummary | null>(null);
  const [showConnectModal, setShowConnectModal] = useState(false);
  const [showDetailPanel, setShowDetailPanel] = useState(false);
  const [connecting, setConnecting] = useState(false);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    setError(null);
    try {
      const [catalogData, summaryData]: [any, any] = await Promise.all([
        api.get('/channels/catalog/'),
        api.get('/channels/connections-summary/'),
      ]);
      setChannels(catalogData.channels || []);
      const map: Record<string, ChannelSummary> = {};
      summaryData.channels?.forEach((s: ChannelSummary) => { map[s.channel.code] = s; });
      setSummaries(map);
    } catch (e: any) {
      setError(e?.message || 'Failed to load integrations.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchQuery), 250);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const handleConnect = async (credentials: Record<string, string>) => {
    if (!selectedChannel) return;
    setConnecting(true);
    try {
      await api.post('/channels/connections/validate/', {
        channel_code: selectedChannel.code,
        credentials_plain: credentials,
      });
      await api.post('/channels/app-connections/', {
        channel_code: selectedChannel.code,
        connection_name: 'default',
        credentials_plain: credentials,
        status: 'ACTIVE',
      });
      success(`Connected to ${selectedChannel.name}. Initial sync queued.`);
      setShowConnectModal(false);
      setSelectedChannel(null);
      loadData(true);
    } catch (e: any) {
      toastError(e?.message || `Could not connect to ${selectedChannel.name}.`);
    } finally {
      setConnecting(false);
    }
  };

  const totalConnected = Object.values(summaries).filter((s) => s.status === 'connected').length;
  const totalErrors = Object.values(summaries).filter((s) => s.status === 'connected' && s.has_errors).length;
  const totalChannels = channels.length;

  const rows = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    return channels.filter((c) => {
      if (activeCategory !== 'all') {
        const cats = CATEGORY_CHANNELS[activeCategory];
        if (cats && !cats.includes(c.icon)) return false;
      }
      if (activeStatus !== 'all') {
        const s = getCardStatus(summaries[c.code]);
        if (activeStatus === 'connected' && s !== 'connected' && s !== 'paused') return false;
        if (activeStatus === 'disconnected' && s !== 'disconnected') return false;
        if (activeStatus === 'error' && s !== 'error' && s !== 'reauth') return false;
      }
      if (q) {
        const hay = `${c.name} ${c.description} ${activeSyncs(c.capabilities).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [channels, summaries, debouncedQuery, activeCategory, activeStatus]);

  // Sort: errors first, then connected, then disconnected; alpha within group
  const sortedRows = useMemo(() => {
    const order: Record<CardStatus, number> = {
      error: 0, reauth: 1, paused: 2, connected: 3, disconnected: 4,
    };
    return [...rows].sort((a, b) => {
      const sa = order[getCardStatus(summaries[a.code])];
      const sb = order[getCardStatus(summaries[b.code])];
      if (sa !== sb) return sa - sb;
      return a.name.localeCompare(b.name);
    });
  }, [rows, summaries]);

  const openConnect = (channel: Channel) => {
    setSelectedChannel(channel);
    setShowConnectModal(true);
  };

  const openDetail = (channel: Channel, summary: ChannelSummary) => {
    setSelectedChannel(channel);
    setSelectedSummary(summary);
    setShowDetailPanel(true);
  };

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Page head */}
      <div className="nx-page-head">
        <div>
          <div className="nx-page-title">Integrations</div>
          <div className="nx-page-sub">
            {loading
              ? 'Loading channels…'
              : `${totalConnected} of ${totalChannels} connected${totalErrors > 0 ? ` · ${totalErrors} need attention` : ''}`}
          </div>
        </div>
        <div className="nx-page-actions">
          <button
            className="nx-btn"
            onClick={() => loadData(true)}
            disabled={refreshing || loading}
            aria-label="Refresh"
          >
            {refreshing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
            Refresh
          </button>
        </div>
      </div>

      {/* Error attention banner — only when something needs admin action */}
      {!loading && totalErrors > 0 && (
        <div className="nx-error-banner">
          <AlertCircle size={16} />
          <span style={{ fontWeight: 600 }}>
            {totalErrors} channel{totalErrors === 1 ? '' : 's'} reporting errors
          </span>
          <button
            onClick={() => setActiveStatus('error')}
            className="nx-pagination-btn"
            style={{ marginLeft: 'auto' }}
          >
            Review
          </button>
        </div>
      )}

      {error && (
        <div className="nx-error-banner">
          <AlertCircle size={16} />
          <span>{error}</span>
          <button onClick={() => loadData()} className="nx-pagination-btn" style={{ marginLeft: 'auto' }}>
            Retry
          </button>
        </div>
      )}

      {/* Filter row — mirrors Orders.tsx structure */}
      <div
        className="orders-filter-row"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}
      >
        <div className="filter-pills" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={`pill ${activeCategory === cat.id ? 'active' : ''}`}
              aria-pressed={activeCategory === cat.id}
            >
              {cat.label}
            </button>
          ))}
          <span style={{ width: 1, height: 18, background: 'var(--border)', margin: '0 4px' }} aria-hidden="true" />
          {([
            ['all', 'All'],
            ['connected', 'Connected'],
            ['disconnected', 'Available'],
            ['error', 'Errors'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveStatus(id)}
              className={`pill ${activeStatus === id ? 'active' : ''}`}
              aria-pressed={activeStatus === id}
            >
              {label}
            </button>
          ))}
        </div>
        <div style={{ position: 'relative', minWidth: 240 }}>
          <Search
            size={14}
            style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
          />
          <input
            type="text"
            className="nx-input"
            placeholder="Search platform, capability…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ paddingLeft: 32, height: 36 }}
          />
        </div>
      </div>

      {/* Data table — matches data-table density used across the app */}
      <div
        style={{
          background: 'var(--bg-elevated)',
          border: '1px solid var(--border-light)',
          borderRadius: 'var(--radius)',
          overflow: 'hidden',
        }}
      >
        <div className="table-container">
          <table className="data-table" style={{ minWidth: 760 }}>
            <thead>
              <tr>
                <th style={{ width: '32%' }}>Channel</th>
                <th style={{ width: '20%' }}>Capabilities</th>
                <th style={{ width: '14%' }}>Status</th>
                <th style={{ width: '14%' }}>Last sync</th>
                <th style={{ width: '10%' }}>Setup</th>
                <th style={{ width: '10%', textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={`skl-${i}`} style={{ opacity: 0.55 }}>
                    <td><div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><div style={{ width: 28, height: 28, background: 'var(--bg-tertiary)', borderRadius: 'var(--radius-sm)' }} /><div style={{ height: 12, width: 120, background: 'var(--bg-tertiary)', borderRadius: 2 }} /></div></td>
                    <td><div style={{ height: 10, width: 140, background: 'var(--bg-tertiary)', borderRadius: 2 }} /></td>
                    <td><div style={{ height: 16, width: 90, background: 'var(--bg-tertiary)', borderRadius: 12 }} /></td>
                    <td><div style={{ height: 10, width: 60, background: 'var(--bg-tertiary)', borderRadius: 2 }} /></td>
                    <td><div style={{ height: 10, width: 40, background: 'var(--bg-tertiary)', borderRadius: 2 }} /></td>
                    <td style={{ textAlign: 'right' }}><div style={{ height: 28, width: 80, background: 'var(--bg-tertiary)', borderRadius: 'var(--radius-sm)', marginLeft: 'auto' }} /></td>
                  </tr>
                ))
              )}

              {!loading && sortedRows.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ padding: '48px 16px', textAlign: 'center' }}>
                    <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                      <Plug size={20} style={{ color: 'var(--text-muted)' }} />
                      <p style={{ fontSize: 13, color: 'var(--text-secondary)', fontWeight: 500 }}>No matching integrations</p>
                      <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {searchQuery || activeCategory !== 'all' || activeStatus !== 'all'
                          ? 'Try clearing filters or searching for a different platform.'
                          : 'No platforms available right now.'}
                      </p>
                      {(searchQuery || activeCategory !== 'all' || activeStatus !== 'all') && (
                        <button
                          className="nx-btn"
                          style={{ marginTop: 4 }}
                          onClick={() => { setSearchQuery(''); setActiveCategory('all'); setActiveStatus('all'); }}
                        >
                          Clear filters
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )}

              {!loading && sortedRows.map((channel) => {
                const summary = summaries[channel.code];
                const status = getCardStatus(summary);
                const conn = summary?.connections[0];
                const setupTime = SETUP_TIMES[channel.icon] || 5;
                const syncs = activeSyncs(channel.capabilities);
                const isLive = status === 'connected' || status === 'paused';

                return (
                  <tr
                    key={channel.code}
                    style={{ cursor: isLive ? 'pointer' : 'default' }}
                    onClick={() => isLive && summary && openDetail(channel, summary)}
                  >
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <ChannelMark code={channel.icon} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: 13, lineHeight: 1.4 }}>
                            {channel.name}
                          </div>
                          <div style={{
                            fontSize: 11,
                            color: 'var(--text-muted)',
                            marginTop: 2,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            maxWidth: 280,
                          }}>
                            {channel.description}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {syncs.slice(0, 3).map((s) => (
                          <span
                            key={s}
                            style={{
                              fontFamily: 'var(--mono)',
                              fontSize: 10,
                              fontWeight: 500,
                              padding: '2px 6px',
                              borderRadius: 'var(--radius-xs)',
                              background: 'var(--bg-secondary)',
                              color: 'var(--text-secondary)',
                              border: '1px solid var(--border-light)',
                              letterSpacing: '0.02em',
                              textTransform: 'lowercase',
                            }}
                          >
                            {s.toLowerCase()}
                          </span>
                        ))}
                        {syncs.length > 3 && (
                          <span style={{ fontSize: 10, color: 'var(--text-muted)', alignSelf: 'center' }}>
                            +{syncs.length - 3}
                          </span>
                        )}
                      </div>
                    </td>

                    <td>
                      <StatusBadge status={status} />
                      {status === 'error' && conn?.health_status?.status && (
                        <div style={{ fontSize: 10, color: 'var(--red-dark)', marginTop: 4, fontFamily: 'var(--mono)' }}>
                          {conn.health_status.status}
                        </div>
                      )}
                    </td>

                    <td>
                      {isLive ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <Clock size={11} style={{ color: 'var(--text-muted)' }} />
                          <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontFamily: 'var(--mono)' }}>
                            {formatRelative(conn?.last_sync_at || conn?.last_webhook_at)}
                          </span>
                        </div>
                      ) : (
                        <span style={{ fontSize: 12, color: 'var(--text-subtle)' }}>—</span>
                      )}
                    </td>

                    <td>
                      <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontFamily: 'var(--mono)' }}>
                        {setupTime} min
                      </span>
                    </td>

                    <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                      {isLive ? (
                        <button
                          className="nx-btn"
                          style={{ padding: '6px 12px', fontSize: 12 }}
                          onClick={() => summary && openDetail(channel, summary)}
                        >
                          Manage
                        </button>
                      ) : status === 'error' || status === 'reauth' ? (
                        <button
                          className="nx-btn"
                          style={{
                            padding: '6px 12px',
                            fontSize: 12,
                            color: 'var(--red-dark)',
                            borderColor: 'var(--red-light)',
                            background: 'var(--red-soft)',
                          }}
                          onClick={() => summary && openDetail(channel, summary)}
                        >
                          <AlertTriangle size={12} /> Fix
                        </button>
                      ) : (
                        <button
                          className="nx-btn nx-btn-primary"
                          style={{ padding: '6px 12px', fontSize: 12 }}
                          onClick={() => openConnect(channel)}
                        >
                          <Plug size={12} /> Connect
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Footer summary — keeps page feeling complete on small result sets */}
        {!loading && sortedRows.length > 0 && (
          <div
            style={{
              padding: '10px 16px',
              borderTop: '1px solid var(--border-light)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 11,
              color: 'var(--text-muted)',
              fontFamily: 'var(--mono)',
              letterSpacing: '0.02em',
              textTransform: 'uppercase',
            }}
          >
            <span>{sortedRows.length} of {totalChannels} channels</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <CheckCircle2 size={11} style={{ color: 'var(--green)' }} />
              {totalConnected} live
            </span>
          </div>
        )}
      </div>

      {/* Connect modal */}
      <ConnectModal
        open={showConnectModal}
        channel={selectedChannel}
        onClose={() => { setShowConnectModal(false); setSelectedChannel(null); }}
        onConnect={handleConnect}
        isLoading={connecting}
      />

      {/* Detail side panel */}
      {showDetailPanel && selectedChannel && selectedSummary && selectedSummary.connections.length > 0 && (
        <ConnectionDetailPanel
          connection={selectedSummary.connections[0]}
          channel={selectedChannel}
          color="var(--accent)"
          onClose={() => { setShowDetailPanel(false); setSelectedChannel(null); setSelectedSummary(null); }}
          onUpdate={() => loadData(true)}
        />
      )}
    </div>
  );
}
