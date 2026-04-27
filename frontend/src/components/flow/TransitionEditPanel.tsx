import { useState, useEffect } from 'react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

const ROLES = [
  { value: '',                    label: 'Any authenticated user' },
  { value: 'OWNER',               label: 'Owner only' },
  { value: 'SUPER_ADMIN',         label: 'Super Admin+' },
  { value: 'OPS_MANAGER',         label: 'Ops Manager+' },
  { value: 'FINANCE_MANAGER',     label: 'Finance Manager+' },
  { value: 'WAREHOUSE_OPERATOR',  label: 'Warehouse Operator+' },
  { value: 'CSR',                 label: 'CSR+' },
];

export default function TransitionEditPanel({
  flowId, transitionId, onUpdate, onDelete,
}: {
  flowId: string;
  transitionId: string;
  onUpdate: (tId: string, updates: any) => void;
  onDelete: () => void;
}) {
  const { success, error: showError } = useToast();
  const [transition, setTransition] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reasonInput, setReasonInput] = useState('');

  useEffect(() => {
    api.flows.get(flowId).then((flow: any) => {
      const t = flow.transitions.find((x: any) => x.id === transitionId);
      setTransition(t);
      setLoading(false);
    });
  }, [flowId, transitionId]);

  const updateField = (field: string, value: any) => {
    setTransition((t: any) => ({ ...t, [field]: value }));
  };

  const addReason = () => {
    if (!reasonInput.trim()) return;
    updateField('reason_choices', [...(transition.reason_choices ?? []), reasonInput.trim()]);
    setReasonInput('');
  };

  const removeReason = (idx: number) => {
    updateField('reason_choices', (transition.reason_choices ?? []).filter((_: any, i: number) => i !== idx));
  };

  const save = async () => {
    setSaving(true);
    try {
      await api.flows.updateTransition(flowId, transitionId, {
        label: transition.label,
        role_required: transition.role_required || '',
        requires_note: transition.requires_note,
        requires_reason: transition.requires_reason,
        reason_choices: transition.reason_choices ?? [],
        trigger_workflow_event: transition.trigger_workflow_event || '',
      });
      onUpdate(transitionId, transition);
      success('Transition updated');
    } catch (err: any) {
      showError(err?.response?.data?.error?.message ?? 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !transition) {
    return <div style={{ padding: '20px', color: 'var(--text-muted)' }}>Loading...</div>;
  }

  return (
    <div style={{ padding: '20px' }}>
      <div style={{ marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ fontSize: '14px', fontWeight: 700 }}>Transition Properties</h3>
        <button onClick={onDelete}
          style={{ background: 'none', border: '1px solid var(--red)', color: 'var(--red)',
            borderRadius: '6px', padding: '4px 10px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}
        >Delete</button>
      </div>

      <Field label="Button Label">
        <input
          type="text"
          value={transition.label}
          onChange={(e) => updateField('label', e.target.value)}
          style={inputStyle()}
          placeholder="e.g. Approve Design"
        />
        <Hint>Shown as the action button in order detail.</Hint>
      </Field>

      <Field label="Role Required">
        <select
          value={transition.role_required ?? ''}
          onChange={(e) => updateField('role_required', e.target.value)}
          style={inputStyle()}
        >
          {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
      </Field>

      <Field label="Require Note">
        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
          <input type="checkbox" checked={transition.requires_note}
            onChange={(e) => updateField('requires_note', e.target.checked)} />
          <span style={{ fontSize: '12px' }}>User must enter a text note to transition</span>
        </label>
      </Field>

      <Field label="Require Reason">
        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
          <input type="checkbox" checked={transition.requires_reason}
            onChange={(e) => updateField('requires_reason', e.target.checked)} />
          <span style={{ fontSize: '12px' }}>User must pick a reason from a list</span>
        </label>
      </Field>

      {transition.requires_reason && (
        <Field label="Reason Options">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '6px' }}>
            {(transition.reason_choices ?? []).map((r: string, i: number) => (
              <div key={i} style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '6px 10px', background: 'var(--cream2)', borderRadius: '6px', fontSize: '12px',
              }}>
                <span>{r}</span>
                <button onClick={() => removeReason(i)}
                  style={{ background: 'none', border: 'none', color: 'var(--red)', cursor: 'pointer', fontSize: '16px' }}>×</button>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: '4px' }}>
            <input
              type="text"
              value={reasonInput}
              onChange={(e) => setReasonInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addReason()}
              placeholder="Add reason and press Enter"
              style={{ ...inputStyle(), flex: 1 }}
            />
            <button onClick={addReason}
              style={{ padding: '8px 12px', background: 'var(--accent)', color: '#fff',
                border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
            >Add</button>
          </div>
        </Field>
      )}

      <Field label="Trigger Workflow Event">
        <input
          type="text"
          value={transition.trigger_workflow_event ?? ''}
          onChange={(e) => updateField('trigger_workflow_event', e.target.value)}
          style={inputStyle()}
          placeholder="e.g. order.design_approved"
        />
        <Hint>Workflow rules can subscribe to this event for automation.</Hint>
      </Field>

      <button onClick={save} disabled={saving}
        style={{
          width: '100%', marginTop: '16px', padding: '10px',
          background: 'var(--accent)', color: '#fff', border: 'none',
          borderRadius: '8px', fontSize: '13px', fontWeight: 600,
          cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.6 : 1,
        }}
      >{saving ? 'Saving...' : 'Save Transition'}</button>
    </div>
  );
}

const inputStyle = () => ({
  width: '100%', padding: '8px 10px',
  border: '1px solid var(--cream3)', borderRadius: '6px',
  fontSize: '13px', fontFamily: 'var(--font)', outline: 'none', background: 'var(--bg)',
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
    <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '4px' }}>{children}</div>
  );
}
