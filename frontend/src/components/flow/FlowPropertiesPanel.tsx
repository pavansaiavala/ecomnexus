import { useState, useEffect } from 'react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

interface Assignment {
  id?: string;
  scope: 'PRODUCT' | 'CATEGORY' | 'CHANNEL' | 'DEFAULT';
  product_id?: string;
  category_id?: string;
  channel?: string;
  priority: number;
}

export default function FlowPropertiesPanel({
  flow, onUpdate,
}: {
  flow: any;
  onUpdate: (updates: any) => void;
}) {
  const { success, error: showError } = useToast();
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState(flow.name);
  const [description, setDescription] = useState(flow.description ?? '');
  const [isDefault, setIsDefault] = useState(flow.is_default);

  useEffect(() => {
    api.flows.listAssignments(flow.id).then((res: any) => {
      setAssignments(res.results ?? []);
    });
  }, [flow.id]);

  const save = async () => {
    setSaving(true);
    try {
      await api.flows.update(flow.id, { name, description, is_default: isDefault });
      onUpdate({ name, description, is_default: isDefault });
      success('Flow updated');
    } catch {
      showError('Save failed');
    } finally {
      setSaving(false);
    }
  };

  const addAssignment = async (scope: Assignment['scope']) => {
    const data: any = { scope, priority: 100 };
    if (scope === 'CHANNEL') data.channel = 'WEBSITE';
    if (scope === 'DEFAULT') { /* no extra field */ }
    
    try {
      const res = await api.flows.setAssignment(flow.id, data);
      setAssignments(prev => [...prev, res.data ?? data]);
    } catch {
      showError('Failed to add assignment');
    }
  };

  return (
    <div style={{ padding: '20px' }}>
      <h3 style={{ fontSize: '14px', fontWeight: 700, marginBottom: '16px' }}>Flow Properties</h3>

      <Field label="Flow Name">
        <input value={name} onChange={(e) => setName(e.target.value)}
          style={inputStyle()} placeholder="e.g. Custom Print Production" />
      </Field>

      <Field label="Description">
        <textarea value={description} onChange={(e) => setDescription(e.target.value)}
          style={{ ...inputStyle(), minHeight: '60px', fontFamily: 'var(--font)' }}
          placeholder="When is this flow used?" />
      </Field>

      <Field label="Default Flow">
        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
          <input type="checkbox" checked={isDefault}
            onChange={(e) => setIsDefault(e.target.checked)} />
          <span style={{ fontSize: '12px' }}>
            Use this flow for all orders that don't match other assignments
          </span>
        </label>
      </Field>

      <button onClick={save} disabled={saving}
        style={{
          width: '100%', marginTop: '8px', padding: '10px',
          background: 'var(--purple)', color: '#fff', border: 'none',
          borderRadius: '8px', fontSize: '13px', fontWeight: 600,
          cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.6 : 1,
        }}
      >{saving ? 'Saving...' : 'Save Flow Details'}</button>

      <hr style={{ margin: '24px 0', border: 'none', borderTop: '1px solid var(--cream3)' }} />

      <h4 style={{ fontSize: '13px', fontWeight: 700, marginBottom: '8px' }}>Assignments</h4>
      <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '12px' }}>
        Which orders should use this flow? Priority: Product → Category → Channel → Default.
      </p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '12px' }}>
        {assignments.length === 0 ? (
          <div style={{ padding: '12px', background: 'var(--cream2)', borderRadius: '6px',
            fontSize: '11px', color: 'var(--text-muted)', textAlign: 'center' }}>
            No assignments. This flow is not currently used by any orders.
          </div>
        ) : (
          assignments.map((a, i) => (
            <div key={i} style={{ padding: '8px 10px', background: 'var(--cream2)', borderRadius: '6px',
              fontSize: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>
                <strong>{a.scope}</strong>
                {a.channel && <span style={{ marginLeft: '6px', fontFamily: 'var(--mono)' }}>{a.channel}</span>}
              </span>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Priority: {a.priority}</span>
            </div>
          ))
        )}
      </div>

      <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
        <button onClick={() => addAssignment('DEFAULT')} style={addBtnStyle()}>+ Default</button>
        <button onClick={() => addAssignment('CHANNEL')} style={addBtnStyle()}>+ Channel</button>
      </div>
    </div>
  );
}

const inputStyle = () => ({
  width: '100%', padding: '8px 10px',
  border: '1px solid var(--cream3)', borderRadius: '6px',
  fontSize: '13px', fontFamily: 'var(--font)', outline: 'none', background: 'var(--bg)',
});

const addBtnStyle = () => ({
  padding: '6px 10px', background: 'var(--bg)',
  border: '1px dashed var(--cream3)', color: 'var(--text-secondary)',
  borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer',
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
