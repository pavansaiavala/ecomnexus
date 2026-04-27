import React, { useState, useEffect } from 'react';
import { CheckCircle2, XCircle, RefreshCw, Loader2, Key, Eye, EyeOff, ExternalLink, Copy, Check, Plus } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

interface FieldDef {
  key: string;
  label: string;
  type: 'text' | 'password' | 'textarea' | 'select';
  placeholder?: string;
  required?: boolean;
  options?: { value: string; label: string }[];
}

interface ChannelConnectorProps {
  channelCode: string;
  name: string;
  authType: 'api_key' | 'oauth' | 'basic';
  fields: FieldDef[];
  webhookSupported?: boolean;
}

export const ChannelConnector: React.FC<ChannelConnectorProps> = ({
  channelCode,
  name,
  authType,
  fields,
  webhookSupported = false,
}) => {
  const { success, error: toastError } = useToast();
  const [connections, setConnections] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [testing, setTesting] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState<Record<string, string>>({});
  const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);

  const webhookUrl = webhookSupported
    ? `${window.location.origin}/api/channels/webhooks/${channelCode}/`
    : '';

  useEffect(() => {
    loadConnections();
  }, [channelCode]);

  const loadConnections = async () => {
    setLoading(true);
    try {
      const res: any = await api.channels.listConnections();
      const list = Array.isArray(res) ? res : res?.results || [];
      setConnections(list.filter((c: any) => c.channel_code === channelCode));
    } catch (e) {
      toastError(`Failed to load ${name} connections`);
    } finally {
      setLoading(false);
    }
  };

  const handleTest = async (connId: string) => {
    setTesting(connId);
    try {
      const res: any = await api.channels.healthCheck(connId);
      if (res?.healthy) {
        success(`${name} connection is healthy (${res.latency_ms}ms)`);
      } else {
        toastError(`${name} health check failed: ${res?.error || 'Unknown error'}`);
      }
      loadConnections();
    } catch (e: any) {
      toastError(`Health check failed: ${e.message}`);
    } finally {
      setTesting(null);
    }
  };

  const handleSave = async () => {
    const missing = fields.filter((f) => f.required && !formData[f.key]);
    if (missing.length > 0) {
      toastError(`Please fill in: ${missing.map((f) => f.label).join(', ')}`);
      return;
    }
    setSaving(true);
    try {
      await api.channels.createConnection({
        channel_code: channelCode,
        connection_name: 'default',
        credentials_plain: formData,
        status: 'ACTIVE',
      });
      success(`${name} connected successfully`);
      setShowForm(false);
      setFormData({});
      loadConnections();
    } catch (e: any) {
      toastError(`Failed to connect ${name}: ${e.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (connId: string) => {
    if (!window.confirm(`Disconnect ${name}?`)) return;
    try {
      await api.channels.deleteConnection(connId);
      success(`${name} disconnected`);
      loadConnections();
    } catch (e: any) {
      toastError(`Failed to disconnect: ${e.message}`);
    }
  };

  const toggleSecret = (key: string) => {
    setShowSecrets((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const copyWebhook = () => {
    navigator.clipboard.writeText(webhookUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const renderField = (field: FieldDef) => {
    const value = formData[field.key] || '';
    if (field.type === 'textarea') {
      return (
        <textarea
          value={value}
          onChange={(e) => setFormData((prev) => ({ ...prev, [field.key]: e.target.value }))}
          placeholder={field.placeholder}
          className="nx-input"
          rows={3}
          style={{ width: '100%', resize: 'vertical' }}
        />
      );
    }
    if (field.type === 'select') {
      return (
        <select
          value={value}
          onChange={(e) => setFormData((prev) => ({ ...prev, [field.key]: e.target.value }))}
          className="nx-input"
          style={{ width: '100%' }}
        >
          <option value="">Select...</option>
          {field.options?.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      );
    }
    const isSecret = field.type === 'password';
    return (
      <div style={{ position: 'relative' }}>
        <input
          type={isSecret && !showSecrets[field.key] ? 'password' : 'text'}
          value={value}
          onChange={(e) => setFormData((prev) => ({ ...prev, [field.key]: e.target.value }))}
          placeholder={field.placeholder}
          className="nx-input"
          style={{ width: '100%', paddingRight: isSecret ? 36 : 12 }}
        />
        {isSecret && (
          <button
            type="button"
            onClick={() => toggleSecret(field.key)}
            className="icon-btn"
            style={{ position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)' }}
          >
            {showSecrets[field.key] ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {loading && (
        <div className="flex items-center gap-2 text-muted" style={{ padding: 20 }}>
          <Loader2 size={16} className="spin" />
          Loading connections...
        </div>
      )}

      {!loading && connections.length === 0 && !showForm && (
        <div className="nx-empty">
          <p>No {name} connection configured.</p>
          <button className="nx-btn nx-btn-primary" onClick={() => setShowForm(true)}>
            <Key size={14} /> Connect {name}
          </button>
        </div>
      )}

      {!loading && connections.length > 0 && (
        <div className="space-y-3">
          {connections.map((conn) => (
            <div key={conn.id} className="nx-card" style={{ padding: 16 }}>
              <div className="flex-between">
                <div className="flex items-center gap-2">
                  {conn.status === 'ACTIVE' ? (
                    <CheckCircle2 size={16} className="text-green" />
                  ) : (
                    <XCircle size={16} className="text-red" />
                  )}
                  <span className="font-semibold">{conn.connection_name}</span>
                  <span className={`badge badge-${conn.status === 'ACTIVE' ? 'green' : 'red'}`}>
                    {conn.status}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    className="icon-btn"
                    onClick={() => handleTest(conn.id)}
                    disabled={testing === conn.id}
                    title="Test connection"
                  >
                    {testing === conn.id ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
                  </button>
                  <button
                    className="icon-btn text-red"
                    onClick={() => handleDelete(conn.id)}
                    title="Disconnect"
                  >
                    <XCircle size={14} />
                  </button>
                </div>
              </div>
              {conn.health_status?.status && (
                <div className="text-sm text-muted mt-2">
                  Health: {conn.health_status.status}
                  {conn.health_status.latency_ms && ` · ${conn.health_status.latency_ms}ms`}
                  {conn.last_sync_at && ` · Last sync: ${new Date(conn.last_sync_at).toLocaleString()}`}
                </div>
              )}
            </div>
          ))}
          <button className="nx-btn nx-btn-ghost" onClick={() => setShowForm(true)}>
            <Plus size={14} /> Add another connection
          </button>
        </div>
      )}

      {showForm && (
        <div className="nx-card" style={{ padding: 20 }}>
          <h4 className="font-semibold mb-4">Connect {name}</h4>
          <div className="space-y-3">
            {fields.map((field) => (
              <div key={field.key}>
                <label className="nx-label">
                  {field.label}
                  {field.required && <span className="text-red"> *</span>}
                </label>
                {renderField(field)}
              </div>
            ))}
          </div>

          {webhookSupported && (
            <div className="mt-4 p-3" style={{ background: 'var(--bg-secondary)', borderRadius: 8 }}>
              <label className="nx-label">Webhook URL</label>
              <div className="flex items-center gap-2">
                <code className="text-sm flex-1" style={{ wordBreak: 'break-all' }}>
                  {webhookUrl}
                </code>
                <button className="icon-btn" onClick={copyWebhook} title="Copy webhook URL">
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center gap-3 mt-4">
            <button className="nx-btn nx-btn-primary" onClick={handleSave} disabled={saving}>
              {saving ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />}
              {saving ? ' Saving...' : ' Save Connection'}
            </button>
            <button className="nx-btn nx-btn-ghost" onClick={() => { setShowForm(false); setFormData({}); }}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};


