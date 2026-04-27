import React, { useState, useEffect } from 'react';
import {
  MessageCircle, CheckCircle2, Loader2, RefreshCw, Send,
  LayoutTemplate, AlertCircle, Phone, Key, ExternalLink,
  ChevronDown, ChevronUp, Copy, Check
} from 'lucide-react';
import api from '../services/api';
import { useToast } from '../contexts/ToastContext';

interface WhatsAppTemplate {
  id: string;
  code: string;
  name: string;
  meta_template_name: string;
  category: 'ORDER_UPDATE' | 'PROMOTIONAL' | 'UTILITY';
  status: 'APPROVED' | 'PENDING' | 'REJECTED';
  language: string;
  variables: string[];
  body: string;
}

interface WhatsAppConfig {
  provider: 'WATI' | 'INTERAKT' | 'AI_SENSY' | 'META_DIRECT';
  api_key: string;
  phone_number_id: string;
  webhook_verify_token: string;
  templates: WhatsAppTemplate[];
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

const PROVIDERS = [
  {
    id: 'WATI' as const,
    name: 'Wati',
    description: 'Popular WhatsApp Business API provider with visual workflow builder',
    website: 'https://wati.io',
    features: ['Template messages', 'Broadcasts', 'Chatbot builder', 'Analytics']
  },
  {
    id: 'INTERAKT' as const,
    name: 'Interakt',
    description: 'Official WhatsApp Business Solution Provider (BSP)',
    website: 'https://interakt.shop',
    features: ['Shared team inbox', 'Automated messages', 'Chatbot', 'E-commerce integrations']
  },
  {
    id: 'AI_SENSY' as const,
    name: 'AiSensy',
    description: 'AI-powered WhatsApp marketing and automation platform',
    website: 'https://aisensy.com',
    features: ['AI chatbot', 'Campaign management', 'User segmentation', 'Rich media']
  },
  {
    id: 'META_DIRECT' as const,
    name: 'Meta Direct',
    description: 'Direct integration with Meta Business Platform',
    website: 'https://business.facebook.com',
    features: ['Direct API access', 'No intermediary', 'Full control', 'Custom solutions']
  }
];

const DEFAULT_TEMPLATES: WhatsAppTemplate[] = [
  {
    id: '1',
    code: 'order_confirmation',
    name: 'Order Confirmation',
    meta_template_name: 'order_confirmation_v1',
    category: 'ORDER_UPDATE',
    status: 'APPROVED',
    language: 'en',
    variables: ['customer_name', 'order_number', 'total_amount'],
    body: 'Hi {{customer_name}}, your order {{order_number}} has been confirmed. Total: {{total_amount}}. Thank you for shopping with us!'
  },
  {
    id: '2',
    code: 'order_shipped',
    name: 'Order Shipped',
    meta_template_name: 'order_shipped_v2',
    category: 'ORDER_UPDATE',
    status: 'APPROVED',
    language: 'en',
    variables: ['customer_name', 'order_number', 'tracking_url'],
    body: 'Hi {{customer_name}}, your order {{order_number}} has been shipped! Track your package here: {{tracking_url}}'
  },
  {
    id: '3',
    code: 'order_delivered',
    name: 'Order Delivered',
    meta_template_name: 'order_delivered_v1',
    category: 'ORDER_UPDATE',
    status: 'APPROVED',
    language: 'en',
    variables: ['customer_name', 'order_number'],
    body: 'Hi {{customer_name}}, your order {{order_number}} has been delivered. We hope you love your purchase!'
  },
  {
    id: '4',
    code: 'payment_received',
    name: 'Payment Received',
    meta_template_name: 'payment_received_v1',
    category: 'ORDER_UPDATE',
    status: 'APPROVED',
    language: 'en',
    variables: ['customer_name', 'order_number', 'amount'],
    body: 'Hi {{customer_name}}, we have received payment of {{amount}} for order {{order_number}}. Thank you!'
  },
  {
    id: '5',
    code: 'abandoned_cart',
    name: 'Abandoned Cart Reminder',
    meta_template_name: 'abandoned_cart_v1',
    category: 'UTILITY',
    status: 'PENDING',
    language: 'en',
    variables: ['customer_name', 'cart_total'],
    body: 'Hi {{customer_name}}, you have items worth {{cart_total}} in your cart. Complete your purchase now!'
  }
];

export default function WhatsAppIntegration() {
  const [config, setConfig] = useState<WhatsAppConfig>({
    provider: 'WATI',
    api_key: '',
    phone_number_id: '',
    webhook_verify_token: '',
    templates: DEFAULT_TEMPLATES
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [testing, setTesting] = useState(false);
  const [expandedTemplate, setExpandedLayoutTemplate] = useState<string | null>(null);
  const [showTestModal, setShowTestModal] = useState(false);
  const [testPhone, setTestPhone] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<WhatsAppTemplate | null>(null);
  const { success, error: toastError } = useToast();

  useEffect(() => {
    loadConfig();
  }, []);

  const loadConfig = async () => {
    try {
      const data = await api.integrations?.whatsapp?.getConfig?.();
      if (data) {
        setConfig(prev => ({ ...prev, ...data }));
      }
    } catch (e) {
      console.error('Failed to load WhatsApp config');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.integrations?.whatsapp?.saveConfig?.(config);
      success('WhatsApp configuration saved');
    } catch (e: any) {
      toastError('Save failed', e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSyncTemplates = async () => {
    setSyncing(true);
    try {
      const templates = await api.integrations?.whatsapp?.syncTemplates?.();
      if (templates) {
        setConfig(prev => ({ ...prev, templates }));
      }
      success('Templates synced from provider');
    } catch (e: any) {
      toastError('Sync failed', e.message);
    } finally {
      setSyncing(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    try {
      await api.integrations?.whatsapp?.testConnection?.(config);
      success('Connection test successful');
    } catch (e: any) {
      toastError('Connection test failed', e.message);
    } finally {
      setTesting(false);
    }
  };

  const handleSendTest = async () => {
    if (!testPhone || !selectedTemplate) return;
    try {
      await api.integrations?.whatsapp?.sendTestMessage?.({
        phone: testPhone,
        template: selectedTemplate.code
      });
      success('Test message sent');
      setShowTestModal(false);
      setTestPhone('');
    } catch (e: any) {
      toastError('Failed to send test message', e.message);
    }
  };

  const copyWebhookUrl = () => {
    const url = `${window.location.origin}/api/webhooks/whatsapp/${config.provider.toLowerCase()}`;
    navigator.clipboard.writeText(url);
    success('Webhook URL copied');
  };

  const activeProvider = PROVIDERS.find(p => p.id === config.provider);

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: '48px' }}>
        <Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Provider Selection */}
      <div style={{ ...cardStyle }}>
        <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '16px' }}>Select Provider</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '12px' }}>
          {PROVIDERS.map(provider => (
            <button
              key={provider.id}
              onClick={() => setConfig({ ...config, provider: provider.id })}
              style={{
                padding: '16px',
                borderRadius: '10px',
                border: `2px solid ${config.provider === provider.id ? 'var(--green)' : 'var(--card-border)'}`,
                background: config.provider === provider.id ? 'rgba(34,197,94,0.05)' : 'var(--card-bg)',
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'all 0.2s'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
                <MessageCircle size={20} style={{ color: config.provider === provider.id ? 'var(--green)' : 'var(--text-muted)' }} />
                <span style={{ fontWeight: 700 }}>{provider.name}</span>
                {config.provider === provider.id && <CheckCircle2 size={16} color="var(--green)" />}
              </div>
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '8px' }}>
                {provider.description}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                {provider.features.slice(0, 2).map(f => (
                  <span key={f} style={{ fontSize: '10px', padding: '2px 6px', background: 'var(--cream2)', borderRadius: '4px' }}>
                    {f}
                  </span>
                ))}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Configuration */}
      <div style={{ ...cardStyle }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
          <Key size={20} style={{ color: 'var(--purple)' }} />
          <h3 style={{ fontSize: '15px', fontWeight: 700 }}>API Configuration</h3>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
              API Key / Access Token
            </label>
            <input
              type="password"
              value={config.api_key}
              onChange={e => setConfig({ ...config, api_key: e.target.value })}
              placeholder={`Enter your ${activeProvider?.name} API key`}
              style={inp}
            />
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
              Find this in your {activeProvider?.name} dashboard under API Settings
            </p>
          </div>

          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
              Phone Number ID
            </label>
            <input
              value={config.phone_number_id}
              onChange={e => setConfig({ ...config, phone_number_id: e.target.value })}
              placeholder="e.g. +919876543210 or 919876543210"
              style={inp}
            />
          </div>

          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
              Webhook Verify Token
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginLeft: '8px' }}>(Optional)</span>
            </label>
            <input
              value={config.webhook_verify_token}
              onChange={e => setConfig({ ...config, webhook_verify_token: e.target.value })}
              placeholder="Generate a secure random string"
              style={inp}
            />
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
              Used to verify incoming webhooks from {activeProvider?.name}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '12px', marginTop: '20px' }}>
          <a
            href={activeProvider?.website}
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
            Open {activeProvider?.name} Dashboard
          </a>
          <button
            onClick={handleTestConnection}
            disabled={testing || !config.api_key}
            style={{
              padding: '10px 16px',
              background: 'var(--card-bg)',
              border: '1px solid var(--card-border)',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: testing || !config.api_key ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              opacity: testing || !config.api_key ? 0.6 : 1
            }}
          >
            {testing ? <Loader2 size={14} className="animate-spin" /> : <Phone size={14} />}
            Test Connection
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            style={{
              padding: '10px 20px',
              background: 'var(--green)',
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

      {/* Webhook Configuration */}
      <div style={{ ...cardStyle }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <AlertCircle size={20} style={{ color: 'var(--blue)' }} />
            <h3 style={{ fontSize: '15px', fontWeight: 700 }}>Webhook Configuration</h3>
          </div>
        </div>
        <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '12px' }}>
          Add this webhook URL to your {activeProvider?.name} dashboard to receive message delivery updates and incoming messages.
        </p>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          background: 'var(--cream)',
          padding: '12px 16px',
          borderRadius: '8px'
        }}>
          <code style={{ flex: 1, fontSize: '12px', fontFamily: 'var(--mono)', wordBreak: 'break-all' }}>
            {`${window.location.origin}/api/webhooks/whatsapp/${config.provider.toLowerCase()}`}
          </code>
          <button
            onClick={copyWebhookUrl}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--purple)' }}
          >
            <Copy size={16} />
          </button>
        </div>
      </div>

      {/* Templates */}
      <div style={{ ...cardStyle }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <LayoutTemplate size={20} style={{ color: 'var(--purple)' }} />
            <h3 style={{ fontSize: '15px', fontWeight: 700 }}>Message Templates</h3>
          </div>
          <button
            onClick={handleSyncTemplates}
            disabled={syncing}
            style={{
              padding: '8px 14px',
              background: 'var(--card-bg)',
              border: '1px solid var(--card-border)',
              borderRadius: '8px',
              fontSize: '12px',
              fontWeight: 600,
              cursor: syncing ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              opacity: syncing ? 0.6 : 1
            }}
          >
            {syncing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
            Sync from Provider
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {config.templates.map(template => (
            <div
              key={template.id}
              style={{
                border: '1px solid var(--card-border)',
                borderRadius: '8px',
                overflow: 'hidden'
              }}
            >
              <button
                onClick={() => setExpandedLayoutTemplate(expandedTemplate === template.id ? null : template.id)}
                style={{
                  width: '100%',
                  padding: '14px 16px',
                  background: 'var(--cream)',
                  border: 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  textAlign: 'left'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <MessageCircle size={16} style={{ color: 'var(--green)' }} />
                  <div>
                    <span style={{ fontWeight: 600, fontSize: '14px' }}>{template.name}</span>
                    <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
                      <span style={{
                        fontSize: '10px',
                        padding: '2px 6px',
                        borderRadius: '4px',
                        background: template.status === 'APPROVED' ? 'rgba(34,197,94,0.1)' : 'var(--cream2)',
                        color: template.status === 'APPROVED' ? 'var(--green)' : 'var(--text-muted)'
                      }}>
                        {template.status}
                      </span>
                      <span style={{
                        fontSize: '10px',
                        padding: '2px 6px',
                        borderRadius: '4px',
                        background: 'var(--cream2)',
                        color: 'var(--text-muted)'
                      }}>
                        {template.category}
                      </span>
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button
                    onClick={e => {
                      e.stopPropagation();
                      setSelectedTemplate(template);
                      setShowTestModal(true);
                    }}
                    style={{
                      padding: '6px 12px',
                      background: 'var(--card-bg)',
                      border: '1px solid var(--card-border)',
                      borderRadius: '6px',
                      fontSize: '12px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    <Send size={12} />
                    Test
                  </button>
                  {expandedTemplate === template.id ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </div>
              </button>

              {expandedTemplate === template.id && (
                <div style={{ padding: '16px', background: 'var(--card-bg)' }}>
                  <div style={{ marginBottom: '12px' }}>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                      Meta Template Name
                    </span>
                    <code style={{ fontSize: '12px', fontFamily: 'var(--mono)' }}>{template.meta_template_name}</code>
                  </div>

                  <div style={{ marginBottom: '12px' }}>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                      Template Code
                    </span>
                    <code style={{ fontSize: '12px', fontFamily: 'var(--mono)' }}>{template.code}</code>
                  </div>

                  <div style={{ marginBottom: '12px' }}>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                      Variables
                    </span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                      {template.variables.map(v => (
                        <span key={v} style={{
                          fontSize: '11px',
                          padding: '3px 8px',
                          background: 'var(--cream2)',
                          borderRadius: '4px',
                          fontFamily: 'var(--mono)'
                        }}>
                          {'{{' + v + '}}'}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                      Message Body
                    </span>
                    <p style={{ fontSize: '13px', lineHeight: 1.5, background: 'var(--cream)', padding: '12px', borderRadius: '6px' }}>
                      {template.body}
                    </p>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Test Modal */}
      {showTestModal && selectedTemplate && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.4)',
          zIndex: 200,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center'
        }}>
          <div style={{
            background: 'var(--bg)',
            borderRadius: '12px',
            padding: '24px',
            width: '400px',
            boxShadow: '0 16px 48px rgba(0,0,0,0.18)'
          }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '8px' }}>
              Test Template: {selectedTemplate.name}
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px' }}>
              Enter a phone number to send a test message
            </p>

            <div style={{ marginBottom: '16px' }}>
              <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
                Phone Number (with country code)
              </label>
              <input
                value={testPhone}
                onChange={e => setTestPhone(e.target.value)}
                placeholder="+919876543210"
                style={inp}
              />
            </div>

            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button
                onClick={() => {
                  setShowTestModal(false);
                  setTestPhone('');
                }}
                style={{
                  padding: '10px 16px',
                  background: 'var(--cream)',
                  border: '1px solid var(--card-border)',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleSendTest}
                disabled={!testPhone}
                style={{
                  padding: '10px 16px',
                  background: 'var(--green)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: !testPhone ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  opacity: !testPhone ? 0.6 : 1
                }}
              >
                <Send size={14} />
                Send Test
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
