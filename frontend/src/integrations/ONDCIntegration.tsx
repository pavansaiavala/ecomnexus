import React, { useState, useEffect } from 'react';
import {
  Globe, CheckCircle2, Loader2, RefreshCw, Key, Shield,
  AlertCircle, ExternalLink, Copy, Check, Database,
  FileText, Search, ShoppingCart, Info
} from 'lucide-react';
import api from '../services/api';
import { useToast } from '../contexts/ToastContext';

interface ONDCConfig {
  subscriber_id: string;
  unique_key_id: string;
  signing_public_key: string;
  enable_catalog_sync: boolean;
  enable_order_sync: boolean;
  registered: boolean;
}

interface CatalogStats {
  total_products: number;
  synced_products: number;
  last_sync: string;
}

const cardStyle = {
  background: 'var(--card-bg)',
  border: '1px solid var(--card-border)',
  borderRadius: 'var(--radius)',
  boxShadow: 'var(--shadow)',
  padding: '20px'
};

const inp = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: '8px',
  border: '1px solid var(--card-border)',
  fontSize: '13px',
  background: 'var(--card-bg)'
};

const BECKN_ENDPOINTS = [
  { method: 'POST', path: '/ondc/search', description: 'Respond to buyer search requests' },
  { method: 'POST', path: '/ondc/select', description: 'Handle item selection' },
  { method: 'POST', path: '/ondc/init', description: 'Initialize order process' },
  { method: 'POST', path: '/ondc/confirm', description: 'Confirm order' },
  { method: 'POST', path: '/ondc/status', description: 'Order status updates' },
  { method: 'POST', path: '/ondc/cancel', description: 'Order cancellation' },
  { method: 'POST', path: '/ondc/update', description: 'Inventory updates' },
];

export default function ONDCIntegration() {
  const [config, setConfig] = useState<ONDCConfig>({
    subscriber_id: '',
    unique_key_id: '',
    signing_public_key: '',
    enable_catalog_sync: true,
    enable_order_sync: true,
    registered: false
  });
  const [catalogStats, setCatalogStats] = useState<CatalogStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [showPublicKey, setShowPublicKey] = useState(false);
  const { success, error: toastError } = useToast();

  useEffect(() => {
    loadConfig();
    loadCatalogStats();
  }, []);

  const loadConfig = async () => {
    try {
      const data = await api.integrations?.ondc?.getConfig?.();
      if (data) {
        setConfig(prev => ({ ...prev, ...data }));
      }
    } catch (e) {
      console.error('Failed to load ONDC config');
    } finally {
      setLoading(false);
    }
  };

  const loadCatalogStats = async () => {
    try {
      const stats = await api.integrations?.ondc?.getCatalogStats?.();
      if (stats) {
        setCatalogStats(stats);
      }
    } catch (e) {
      console.error('Failed to load catalog stats');
    }
  };

  const handleGenerateKeys = async () => {
    setGenerating(true);
    try {
      const keys = await api.integrations?.ondc?.generateKeys?.();
      if (keys) {
        setConfig(prev => ({
          ...prev,
          signing_public_key: keys.public_key,
          unique_key_id: keys.key_id
        }));
        success('Ed25519 key pair generated successfully');
      }
    } catch (e: any) {
      toastError('Key generation failed', e.message);
    } finally {
      setGenerating(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.integrations?.ondc?.saveConfig?.(config);
      success('ONDC configuration saved');
    } catch (e: any) {
      toastError('Save failed', e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSyncCatalog = async () => {
    setSyncing(true);
    try {
      await api.integrations?.ondc?.syncCatalog?.();
      success('Catalog synced to ONDC network');
      loadCatalogStats();
    } catch (e: any) {
      toastError('Catalog sync failed', e.message);
    } finally {
      setSyncing(false);
    }
  };

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    success(`${label} copied to clipboard`);
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: '48px' }}>
        <Loader2 size={24} className="animate-spin" style={{ color: 'var(--accent)' }} />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Info Banner */}
      <div style={{ ...cardStyle, background: 'rgba(59,130,246,0.05)', borderColor: 'rgba(59,130,246,0.2)' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
          <Info size={20} style={{ color: 'var(--blue)', flexShrink: 0, marginTop: '2px' }} />
          <div>
            <h4 style={{ fontSize: '14px', fontWeight: 700, marginBottom: '6px' }}>
              Open Network for Digital Commerce (ONDC)
            </h4>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', lineHeight: 1.5 }}>
              ONDC is an open network that enables digital commerce across multiple sectors. 
              Integrate your store to reach millions of buyers on the network. 
              You need to register on the ONDC registry and submit your public key to complete onboarding.
            </p>
          </div>
        </div>
      </div>

      {/* Configuration */}
      <div style={{ ...cardStyle }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
          <Shield size={20} style={{ color: 'var(--blue)' }} />
          <h3 style={{ fontSize: '15px', fontWeight: 700 }}>Subscriber Configuration</h3>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
              Subscriber ID
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginLeft: '8px' }}>
                (Assigned by ONDC Registry)
              </span>
            </label>
            <input
              value={config.subscriber_id}
              onChange={e => setConfig({ ...config, subscriber_id: e.target.value })}
              placeholder="your-company.com"
              style={inp}
            />
          </div>

          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
              Unique Key ID
            </label>
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                value={config.unique_key_id}
                onChange={e => setConfig({ ...config, unique_key_id: e.target.value })}
                placeholder="Will be generated with keys"
                style={inp}
                readOnly
              />
            </div>
          </div>

          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
              Signing Key (Ed25519)
            </label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{
                display: 'flex',
                gap: '8px',
                alignItems: 'flex-start'
              }}>
                <textarea
                  value={config.signing_public_key}
                  readOnly
                  placeholder="Click Generate Keys to create a new key pair"
                  style={{
                    ...inp,
                    flex: 1,
                    minHeight: '100px',
                    fontFamily: 'var(--mono)',
                    fontSize: '11px',
                    resize: 'vertical'
                  }}
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <button
                    onClick={() => setShowPublicKey(!showPublicKey)}
                    style={{
                      padding: '8px',
                      background: 'var(--card-bg)',
                      border: '1px solid var(--card-border)',
                      borderRadius: '6px',
                      cursor: 'pointer'
                    }}
                    title={showPublicKey ? 'Hide' : 'Show'}
                  >
                    {showPublicKey ? '🙈' : '👁️'}
                  </button>
                  <button
                    onClick={() => copyToClipboard(config.signing_public_key, 'Public key')}
                    disabled={!config.signing_public_key}
                    style={{
                      padding: '8px',
                      background: 'var(--card-bg)',
                      border: '1px solid var(--card-border)',
                      borderRadius: '6px',
                      cursor: config.signing_public_key ? 'pointer' : 'not-allowed',
                      opacity: config.signing_public_key ? 1 : 0.5
                    }}
                    title="Copy"
                  >
                    <Copy size={16} />
                  </button>
                </div>
              </div>

              <button
                onClick={handleGenerateKeys}
                disabled={generating}
                style={{
                  padding: '10px 16px',
                  background: 'var(--blue)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: generating ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  alignSelf: 'flex-start',
                  opacity: generating ? 0.6 : 1
                }}
              >
                {generating ? <Loader2 size={14} className="animate-spin" /> : <Key size={14} />}
                Generate New Key Pair
              </button>

              {config.signing_public_key && (
                <div style={{
                  padding: '12px',
                  background: 'rgba(245,158,11,0.1)',
                  border: '1px solid rgba(245,158,11,0.3)',
                  borderRadius: '8px',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '8px'
                }}>
                  <AlertCircle size={16} color="var(--amber)" style={{ flexShrink: 0, marginTop: '2px' }} />
                  <p style={{ fontSize: '12px', color: 'var(--text-primary)' }}>
                    <strong>Important:</strong> Submit this public key to the ONDC registry. 
                    The private key is stored securely on the server and never leaves. 
                    Keep a backup of your keys in a secure location.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '12px', marginTop: '20px' }}>
          <a
            href="https://ondc.org/"
            target="_blank"
            rel="noopener noreferrer"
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
              gap: '6px',
              textDecoration: 'none',
              color: 'inherit'
            }}
          >
            <ExternalLink size={14} />
            ONDC Website
          </a>
          <button
            onClick={handleSave}
            disabled={saving}
            style={{
              padding: '10px 20px',
              background: 'var(--blue)',
              color: '#fff',
              border: 'none',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              marginLeft: 'auto'
            }}
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
            Save Configuration
          </button>
        </div>
      </div>

      {/* Catalog Sync */}
      <div style={{ ...cardStyle }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <Database size={20} style={{ color: 'var(--accent)' }} />
            <h3 style={{ fontSize: '15px', fontWeight: 700 }}>Catalog Sync</h3>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={config.enable_catalog_sync}
                onChange={e => setConfig({ ...config, enable_catalog_sync: e.target.checked })}
              />
              <span style={{ fontSize: '12px' }}>Auto-sync</span>
            </label>
          </div>
        </div>

        {catalogStats && (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '16px',
            marginBottom: '20px',
            padding: '16px',
            background: 'var(--cream)',
            borderRadius: '8px'
          }}>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-primary)' }}>
                {catalogStats.total_products}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Total Products</div>
            </div>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '24px', fontWeight: 700, color: 'var(--green)' }}>
                {catalogStats.synced_products}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Synced to ONDC</div>
            </div>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '24px', fontWeight: 700, color: 'var(--blue)' }}>
                {catalogStats.last_sync ? new Date(catalogStats.last_sync).toLocaleDateString('en-IN') : 'Never'}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Last Sync</div>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: '12px' }}>
          <button
            onClick={handleSyncCatalog}
            disabled={syncing}
            style={{
              padding: '10px 16px',
              background: 'var(--grad-sun-veggie)',
              color: '#fff',
              border: 'none',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: syncing ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              opacity: syncing ? 0.6 : 1
            }}
          >
            {syncing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
            Push Catalog to Network
          </button>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', marginLeft: 'auto' }}>
            <input
              type="checkbox"
              checked={config.enable_order_sync}
              onChange={e => setConfig({ ...config, enable_order_sync: e.target.checked })}
            />
            <span style={{ fontSize: '13px' }}>Enable order sync from ONDC</span>
          </label>
        </div>
      </div>

      {/* Beckn API Endpoints */}
      <div style={{ ...cardStyle }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
          <FileText size={20} style={{ color: 'var(--accent)' }} />
          <h3 style={{ fontSize: '15px', fontWeight: 700 }}>Beckn Protocol Endpoints</h3>
        </div>
        <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px' }}>
          Your ONDC network endpoints. Share these with the ONDC registry during onboarding.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {BECKN_ENDPOINTS.map(endpoint => {
            const fullUrl = `${window.location.origin}/api${endpoint.path}`;
            return (
              <div
                key={endpoint.path}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '12px 16px',
                  background: 'var(--cream)',
                  borderRadius: '8px'
                }}
              >
                <span style={{
                  fontSize: '10px',
                  fontWeight: 700,
                  padding: '3px 8px',
                  borderRadius: '4px',
                  background: 'var(--blue)',
                  color: '#fff'
                }}>
                  {endpoint.method}
                </span>
                <code style={{ flex: 1, fontSize: '12px', fontFamily: 'var(--mono)' }}>
                  {endpoint.path}
                </code>
                <button
                  onClick={() => copyToClipboard(fullUrl, 'Endpoint URL')}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--accent)' }}
                >
                  <Copy size={14} />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Registration Steps */}
      <div style={{ ...cardStyle }}>
        <h3 style={{ fontSize: '15px', fontWeight: 700, marginBottom: '16px' }}>Registration Checklist</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {[
            { step: 1, label: 'Generate Ed25519 key pair', done: !!config.signing_public_key },
            { step: 2, label: 'Register on ONDC Registry', done: config.registered },
            { step: 3, label: 'Submit public key to registry', done: config.registered },
            { step: 4, label: 'Get Subscriber ID from registry', done: !!config.subscriber_id },
            { step: 5, label: 'Configure catalog sync', done: config.enable_catalog_sync },
            { step: 6, label: 'Push initial catalog', done: catalogStats && catalogStats.synced_products > 0 },
          ].map(item => (
            <div
              key={item.step}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                padding: '12px 16px',
                background: item.done ? 'rgba(34,197,94,0.05)' : 'var(--cream)',
                border: `1px solid ${item.done ? 'var(--green)' : 'var(--card-border)'}`,
                borderRadius: '8px'
              }}
            >
              <div style={{
                width: '24px',
                height: '24px',
                borderRadius: '50%',
                background: item.done ? 'var(--green)' : 'var(--card-bg)',
                border: `2px solid ${item.done ? 'var(--green)' : 'var(--card-border)'}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                {item.done ? (
                  <Check size={14} color="#fff" />
                ) : (
                  <span style={{ fontSize: '12px', fontWeight: 700 }}>{item.step}</span>
                )}
              </div>
              <span style={{
                fontSize: '13px',
                textDecoration: item.done ? 'line-through' : 'none',
                color: item.done ? 'var(--text-muted)' : 'var(--text-primary)'
              }}>
                {item.label}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
