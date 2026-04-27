import { useState, useEffect } from 'react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

interface Props {
  flowId: string;
  statusId: string;
  onUpdate: (statusId: string, updates: any) => void;
  onDelete: () => void;
}

const STATUS_TYPES = [
  { value: 'INITIAL',          label: 'Initial (Start)',       description: 'Orders enter here' },
  { value: 'ACTIVE',           label: 'Active',                 description: 'Order being processed' },
  { value: 'WAITING',          label: 'Waiting',                description: 'Awaiting external input' },
  { value: 'TERMINAL_SUCCESS', label: 'Terminal — Completed',   description: 'Order successfully fulfilled' },
  { value: 'TERMINAL_FAIL',    label: 'Terminal — Failed',      description: 'Order cancelled or failed' },
];

const COLORS = ['#22c55e', '#3b82f6', '#eab308', '#ef4444', '#C8400A', '#14b8a6', '#6b7280', '#ec4899'];

export default function StatusEditPanel({ flowId, statusId, onUpdate, onDelete }: Props) {
  const { success, error: showError } = useToast();
  const [status, setStatus] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.flows.get(flowId).then((flow: any) => {
      const s = flow.statuses.find((x: any) => x.id === statusId);
      setStatus(s);
      setLoading(false);
    });
  }, [flowId, statusId]);

  const updateField = (field: string, value: any) => {
    setStatus((s: any) => ({ ...s, [field]: value }));
  };

  const save = async () => {
    setSaving(true);
    try {
      const updated = await api.flows.updateStatus(flowId, statusId, {
        code: status.code,
        label: status.label,
        description: status.description,
        status_type: status.status_type,
        color: status.color,
        sla_hours: status.sla_hours || null,
        sla_warning_hours: status.sla_warning_hours || null,
        auto_notify: status.auto_notify,
        notification_template_code: status.notification_template_code,
        shipping_type: status.shipping_type ?? 'STANDARD',
        triggers_invoice: status.triggers_invoice ?? false,
        tax_rule_id: status.triggers_invoice ? (status.tax_rule_id || null) : null,
        releases_inventory: status.releases_inventory ?? false,
      });
      onUpdate(statusId, updated);
      success('Status updated');
    } catch (err: any) {
      showError(err?.response?.data?.error?.message ?? 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !status) {
    return <div style={{ padding: '20px', color: 'var(--text-muted)' }}>Loading...</div>;
  }

  return (
    <div style={{ padding: '20px' }}>
      <div style={{ marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ fontSize: '14px', fontWeight: 700 }}>Status Properties</h3>
        <button onClick={onDelete}
          style={{ background: 'none', border: '1px solid var(--red)', color: 'var(--red)',
            borderRadius: '6px', padding: '4px 10px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}
        >Delete</button>
      </div>

      <Field label="Code">
        <input
          type="text"
          value={status.code}
          onChange={(e) => updateField('code', e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ''))}
          style={inputStyle()}
          placeholder="DESIGN_APPROVAL"
        />
        <Hint>Used in API responses. No spaces — uppercase only.</Hint>
      </Field>

      <Field label="Label">
        <input
          type="text"
          value={status.label}
          onChange={(e) => updateField('label', e.target.value)}
          style={inputStyle()}
          placeholder="Design Approval Pending"
        />
        <Hint>Shown to users in order detail panel.</Hint>
      </Field>

      <Field label="Description">
        <textarea
          value={status.description ?? ''}
          onChange={(e) => updateField('description', e.target.value)}
          style={{ ...inputStyle(), minHeight: '60px', fontFamily: 'var(--font)' }}
          placeholder="What happens at this stage..."
        />
      </Field>

      <Field label="Status Type">
        <select
          value={status.status_type}
          onChange={(e) => updateField('status_type', e.target.value)}
          style={inputStyle()}
        >
          {STATUS_TYPES.map(t => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
        <Hint>{STATUS_TYPES.find(t => t.value === status.status_type)?.description}</Hint>
      </Field>

      <Field label="Color">
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {COLORS.map(c => (
            <button
              key={c}
              onClick={() => updateField('color', c)}
              style={{
                width: '28px', height: '28px', borderRadius: '6px', background: c,
                border: status.color === c ? '3px solid var(--text-primary)' : '1px solid var(--cream3)',
                cursor: 'pointer',
              }}
              title={c}
            />
          ))}
        </div>
      </Field>

      <Field label="SLA Warning (hours)">
        <input
          type="number"
          value={status.sla_warning_hours ?? ''}
          onChange={(e) => updateField('sla_warning_hours', e.target.value ? Number(e.target.value) : null)}
          style={inputStyle()}
          placeholder="e.g. 12"
        />
        <Hint>Alert before breach.</Hint>
      </Field>

      <Field label="SLA Breach (hours)">
        <input
          type="number"
          value={status.sla_hours ?? ''}
          onChange={(e) => updateField('sla_hours', e.target.value ? Number(e.target.value) : null)}
          style={inputStyle()}
          placeholder="e.g. 24"
        />
        <Hint>Max time in this status before SLA is breached.</Hint>
      </Field>

      <Field label="Auto-Notify Customer">
        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={status.auto_notify}
            onChange={(e) => updateField('auto_notify', e.target.checked)}
          />
          <span style={{ fontSize: '12px' }}>Send notification when order enters this status</span>
        </label>
      </Field>

      {status.auto_notify && (
        <Field label="Notification Template Code">
          <input
            type="text"
            value={status.notification_template_code ?? ''}
            onChange={(e) => updateField('notification_template_code', e.target.value)}
            style={inputStyle()}
            placeholder="e.g. design_approval_pending"
          />
        </Field>
      )}

      <div style={{ height: '1px', background: 'var(--cream3)', margin: '4px 0 14px' }} />

      <Field label="Shipping Type">
        <select
          value={status.shipping_type ?? 'STANDARD'}
          onChange={(e) => updateField('shipping_type', e.target.value)}
          style={inputStyle()}
        >
          <option value="NONE">No shipping (digital/service)</option>
          <option value="STANDARD">Standard courier</option>
          <option value="EXPRESS">Express</option>
          <option value="INSTANT">Instant (hyperlocal)</option>
          <option value="SCHEDULED">Scheduled (B2B/bulk)</option>
          <option value="PICKUP">Customer pickup</option>
        </select>
        <Hint>Determines carrier routing options when order enters this status.</Hint>
      </Field>

      <Field label="Auto-Generate Invoice">
        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={status.triggers_invoice ?? false}
            onChange={(e) => updateField('triggers_invoice', e.target.checked)}
          />
          <span style={{ fontSize: '12px' }}>Create invoice when order enters this status</span>
        </label>
      </Field>

      {status.triggers_invoice && (
        <Field label="Tax Rule">
          <TaxRuleSelect
            value={status.tax_rule_id ?? ''}
            onChange={(v) => updateField('tax_rule_id', v)}
          />
        </Field>
      )}

      <Field label="Auto-Release Inventory">
        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={status.releases_inventory ?? false}
            onChange={(e) => updateField('releases_inventory', e.target.checked)}
          />
          <span style={{ fontSize: '12px' }}>Release reserved stock when order enters this status</span>
        </label>
        <Hint>Typically enabled on CANCELLED or similar terminal failure statuses.</Hint>
      </Field>

      <button
        onClick={save}
        disabled={saving}
        style={{
          width: '100%', marginTop: '16px', padding: '10px',
          background: 'var(--accent)', color: '#fff', border: 'none',
          borderRadius: '8px', fontSize: '13px', fontWeight: 600,
          cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.6 : 1,
        }}
      >{saving ? 'Saving...' : 'Save Status'}</button>
    </div>
  );
}

// Helpers
const inputStyle = () => ({
  width: '100%', padding: '8px 10px',
  border: '1px solid var(--cream3)', borderRadius: '6px',
  fontSize: '13px', fontFamily: 'var(--font)', outline: 'none',
  background: 'var(--bg)',
});

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: '14px' }}>
      <label style={{
        display: 'block', fontSize: '11px', fontWeight: 700,
        color: 'var(--text-muted)', textTransform: 'uppercase',
        letterSpacing: '0.06em', marginBottom: '5px',
      }}>{label}</label>
      {children}
    </div>
  );
}

function Hint({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '4px' }}>
      {children}
    </div>
  );
}

function TaxRuleSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [rules, setRules] = useState<any[]>([]);

  useEffect(() => {
    api.finance.listTaxRules().then((data: any) => {
      setRules(data.results ?? data ?? []);
    }).catch(() => {});
  }, []);

  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} style={inputStyle()}>
      <option value="">Use default tax rule</option>
      {rules.map((r: any) => (
        <option key={r.id} value={r.id}>{r.name}</option>
      ))}
    </select>
  );
}
