import React, { useState, useEffect } from 'react';
import {
  CreditCard, CheckCircle2, Loader2, Eye, EyeOff, RefreshCw,
  Shield, AlertCircle, ExternalLink, Copy, Check
} from 'lucide-react';
import api from '../services/api';
import { useToast } from '../contexts/ToastContext';

interface PaymentConfig {
  key_id?: string;
  key_secret?: string;
  webhook_secret?: string;
  merchant_key?: string;
  salt?: string;
  merchant_id?: string;
  salt_key?: string;
  mode: 'test' | 'live';
  enabled: boolean;
}

interface GatewayStatus {
  id: string;
  name: string;
  icon: string;
  color: string;
  config: PaymentConfig;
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

const GATEWAYS = [
  { id: 'razorpay', name: 'Razorpay', icon: '💳', color: '#3395ff', description: 'India\'s leading payment gateway' },
  { id: 'payu', name: 'PayU', icon: '💳', color: '#7fc141', description: 'Trusted by 500,000+ businesses' },
  { id: 'phonepe', name: 'PhonePe', icon: '💳', color: '#5f259f', description: 'India\'s largest UPI app' },
];

export default function PaymentGateways() {
  const [activeGateway, setActiveGateway] = useState<string>('razorpay');
  const [configs, setConfigs] = useState<Record<string, PaymentConfig>>({
    razorpay: { mode: 'test', enabled: false, key_id: '', key_secret: '', webhook_secret: '' },
    payu: { mode: 'test', enabled: false, merchant_key: '', salt: '' },
    phonepe: { mode: 'test', enabled: false, merchant_id: '', salt_key: '' },
  });
  const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({});
  const [testing, setTesting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const { success, error: toastError } = useToast();

  useEffect(() => {
    loadConfigs();
  }, []);

  const loadConfigs = async () => {
    try {
      const data = await api.integrations?.payments?.getConfigs?.();
      if (data) {
        setConfigs(prev => ({
          ...prev,
          ...data
        }));
      }
    } catch (e) {
      console.error('Failed to load payment configs');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (gatewayId: string) => {
    setSaving(true);
    try {
      await api.integrations?.payments?.saveConfig?.(gatewayId, configs[gatewayId]);
      success(`${GATEWAYS.find(g => g.id === gatewayId)?.name} configuration saved`);
    } catch (e: any) {
      toastError('Save failed', e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (gatewayId: string) => {
    setTesting(true);
    try {
      await api.integrations?.payments?.testConnection?.(gatewayId, configs[gatewayId]);
      success(`${GATEWAYS.find(g => g.id === gatewayId)?.name} connection test successful`);
    } catch (e: any) {
      toastError('Test failed', e.message);
    } finally {
      setTesting(false);
    }
  };

  const updateConfig = (gatewayId: string, updates: Partial<PaymentConfig>) => {
    setConfigs(prev => ({
      ...prev,
      [gatewayId]: { ...prev[gatewayId], ...updates }
    }));
  };

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    success(`${label} copied to clipboard`);
  };

  const getWebhookUrl = (gatewayId: string) => {
    const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
    return `${baseUrl}/api/webhooks/payments/${gatewayId}`;
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: '48px' }}>
        <Loader2 size={24} className="animate-spin" style={{ color: 'var(--orange)' }} />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Gateway Selector */}
      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
        {GATEWAYS.map(gateway => {
          const isActive = activeGateway === gateway.id;
          const isConfigured = configs[gateway.id]?.key_id || configs[gateway.id]?.merchant_key || configs[gateway.id]?.merchant_id;
          const isEnabled = configs[gateway.id]?.enabled;

          return (
            <button
              key={gateway.id}
              onClick={() => setActiveGateway(gateway.id)}
              style={{
                padding: '16px 20px',
                borderRadius: '12px',
                border: `2px solid ${isActive ? gateway.color : 'var(--card-border)'}`,
                background: isActive ? `${gateway.color}10` : 'var(--card-bg)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                minWidth: '200px',
                transition: 'all 0.2s',
                position: 'relative'
              }}
            >
              <span style={{ fontSize: '28px' }}>{gateway.icon}</span>
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontWeight: 700, fontSize: '14px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  {gateway.name}
                  {isConfigured && (
                    <CheckCircle2 size={14} color="var(--green)" />
                  )}
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                  {isEnabled ? 'Active' : isConfigured ? 'Configured' : 'Not configured'}
                </div>
              </div>
              {isEnabled && (
                <span style={{
                  position: 'absolute',
                  top: '8px',
                  right: '8px',
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  background: 'var(--green)'
                }} />
              )}
            </button>
          );
        })}
      </div>

      {/* Configuration Panel */}
      <div style={{ ...cardStyle }}>
        {activeGateway === 'razorpay' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px' }}>
              <span style={{ fontSize: '32px' }}>💳</span>
              <div>
                <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Razorpay Configuration</h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  Accept cards, UPI, netbanking, and wallets
                </p>
              </div>
              <div style={{ marginLeft: 'auto' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={configs.razorpay.enabled}
                    onChange={e => updateConfig('razorpay', { enabled: e.target.checked })}
                  />
                  <span style={{ fontSize: '13px', fontWeight: 600 }}>Enable Gateway</span>
                </label>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '16px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
                  Key ID
                </label>
                <input
                  value={configs.razorpay.key_id}
                  onChange={e => updateConfig('razorpay', { key_id: e.target.value })}
                  placeholder="rzp_test_... or rzp_live_..."
                  style={inp}
                />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
                  Key Secret
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showSecrets.razorpay_secret ? 'text' : 'password'}
                    value={configs.razorpay.key_secret}
                    onChange={e => updateConfig('razorpay', { key_secret: e.target.value })}
                    placeholder="Enter your key secret"
                    style={inp}
                  />
                  <button
                    onClick={() => setShowSecrets({ ...showSecrets, razorpay_secret: !showSecrets.razorpay_secret })}
                    style={{
                      position: 'absolute',
                      right: '10px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: 'var(--text-muted)'
                    }}
                  >
                    {showSecrets.razorpay_secret ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
            </div>

            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
                Mode
              </label>
              <div style={{ display: 'flex', gap: '16px' }}>
                {(['test', 'live'] as const).map(mode => (
                  <label key={mode} style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      checked={configs.razorpay.mode === mode}
                      onChange={() => updateConfig('razorpay', { mode })}
                    />
                    <span style={{ textTransform: 'capitalize', fontWeight: 600 }}>{mode}</span>
                    {mode === 'live' && (
                      <span style={{ fontSize: '10px', padding: '2px 6px', background: 'var(--red)', color: '#fff', borderRadius: '4px' }}>
                        PRODUCTION
                      </span>
                    )}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
                Webhook Secret
                <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginLeft: '8px' }}>(Optional, for verification)</span>
              </label>
              <input
                type="password"
                value={configs.razorpay.webhook_secret}
                onChange={e => updateConfig('razorpay', { webhook_secret: e.target.value })}
                placeholder="whsec_..."
                style={inp}
              />
            </div>

            <div style={{ ...cardStyle, background: 'var(--cream)', padding: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                <Shield size={16} style={{ color: 'var(--blue)' }} />
                <span style={{ fontSize: '12px', fontWeight: 600 }}>Webhook URL</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <code style={{ flex: 1, fontSize: '11px', fontFamily: 'var(--mono)', wordBreak: 'break-all' }}>
                  {getWebhookUrl('razorpay')}
                </code>
                <button
                  onClick={() => copyToClipboard(getWebhookUrl('razorpay'), 'Webhook URL')}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--orange)' }}
                >
                  <Copy size={16} />
                </button>
              </div>
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '8px' }}>
                Add this URL to your Razorpay dashboard under Webhooks
              </p>
            </div>

            <div style={{ display: 'flex', gap: '12px' }}>
              <a
                href="https://dashboard.razorpay.com/app/keys"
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
                Open Razorpay Dashboard
              </a>
              <button
                onClick={() => handleTest('razorpay')}
                disabled={testing || !configs.razorpay.key_id}
                style={{
                  padding: '10px 16px',
                  background: 'var(--card-bg)',
                  border: '1px solid var(--card-border)',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: testing || !configs.razorpay.key_id ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  opacity: testing || !configs.razorpay.key_id ? 0.6 : 1
                }}
              >
                {testing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                Test Connection
              </button>
              <button
                onClick={() => handleSave('razorpay')}
                disabled={saving}
                style={{
                  padding: '10px 20px',
                  background: '#3395ff',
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
        )}

        {activeGateway === 'payu' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px' }}>
              <span style={{ fontSize: '32px' }}>💳</span>
              <div>
                <h3 style={{ fontSize: '16px', fontWeight: 700 }}>PayU Configuration</h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  Accept payments via cards, UPI, and EMI
                </p>
              </div>
              <div style={{ marginLeft: 'auto' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={configs.payu.enabled}
                    onChange={e => updateConfig('payu', { enabled: e.target.checked })}
                  />
                  <span style={{ fontSize: '13px', fontWeight: 600 }}>Enable Gateway</span>
                </label>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '16px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
                  Merchant Key
                </label>
                <input
                  value={configs.payu.merchant_key}
                  onChange={e => updateConfig('payu', { merchant_key: e.target.value })}
                  placeholder="gtKFFx..."
                  style={inp}
                />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
                  Salt
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showSecrets.payu_salt ? 'text' : 'password'}
                    value={configs.payu.salt}
                    onChange={e => updateConfig('payu', { salt: e.target.value })}
                    placeholder="Enter your salt"
                    style={inp}
                  />
                  <button
                    onClick={() => setShowSecrets({ ...showSecrets, payu_salt: !showSecrets.payu_salt })}
                    style={{
                      position: 'absolute',
                      right: '10px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: 'var(--text-muted)'
                    }}
                  >
                    {showSecrets.payu_salt ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
            </div>

            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
                Mode
              </label>
              <div style={{ display: 'flex', gap: '16px' }}>
                {(['test', 'live'] as const).map(mode => (
                  <label key={mode} style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      checked={configs.payu.mode === mode}
                      onChange={() => updateConfig('payu', { mode })}
                    />
                    <span style={{ textTransform: 'capitalize', fontWeight: 600 }}>{mode}</span>
                  </label>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '12px' }}>
              <a
                href="https://dashboard.payu.in/"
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
                Open PayU Dashboard
              </a>
              <button
                onClick={() => handleTest('payu')}
                disabled={testing || !configs.payu.merchant_key}
                style={{
                  padding: '10px 16px',
                  background: 'var(--card-bg)',
                  border: '1px solid var(--card-border)',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: testing || !configs.payu.merchant_key ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  opacity: testing || !configs.payu.merchant_key ? 0.6 : 1
                }}
              >
                {testing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                Test Connection
              </button>
              <button
                onClick={() => handleSave('payu')}
                disabled={saving}
                style={{
                  padding: '10px 20px',
                  background: '#7fc141',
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
        )}

        {activeGateway === 'phonepe' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px' }}>
              <span style={{ fontSize: '32px' }}>💳</span>
              <div>
                <h3 style={{ fontSize: '16px', fontWeight: 700 }}>PhonePe Configuration</h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  Accept UPI payments directly via PhonePe
                </p>
              </div>
              <div style={{ marginLeft: 'auto' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={configs.phonepe.enabled}
                    onChange={e => updateConfig('phonepe', { enabled: e.target.checked })}
                  />
                  <span style={{ fontSize: '13px', fontWeight: 600 }}>Enable Gateway</span>
                </label>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '16px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
                  Merchant ID
                </label>
                <input
                  value={configs.phonepe.merchant_id}
                  onChange={e => updateConfig('phonepe', { merchant_id: e.target.value })}
                  placeholder="PGTESTPAYUAT..."
                  style={inp}
                />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
                  Salt Key
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showSecrets.phonepe_salt ? 'text' : 'password'}
                    value={configs.phonepe.salt_key}
                    onChange={e => updateConfig('phonepe', { salt_key: e.target.value })}
                    placeholder="Enter your salt key"
                    style={inp}
                  />
                  <button
                    onClick={() => setShowSecrets({ ...showSecrets, phonepe_salt: !showSecrets.phonepe_salt })}
                    style={{
                      position: 'absolute',
                      right: '10px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: 'var(--text-muted)'
                    }}
                  >
                    {showSecrets.phonepe_salt ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
            </div>

            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
                Mode
              </label>
              <div style={{ display: 'flex', gap: '16px' }}>
                {(['test', 'live'] as const).map(mode => (
                  <label key={mode} style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      checked={configs.phonepe.mode === mode}
                      onChange={() => updateConfig('phonepe', { mode })}
                    />
                    <span style={{ textTransform: 'capitalize', fontWeight: 600 }}>{mode}</span>
                  </label>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '12px' }}>
              <a
                href="https://business.phonepe.com/"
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
                Open PhonePe Business
              </a>
              <button
                onClick={() => handleSave('phonepe')}
                disabled={saving}
                style={{
                  padding: '10px 20px',
                  background: '#5f259f',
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
        )}
      </div>
    </div>
  );
}
