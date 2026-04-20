import { useState, useEffect, useCallback } from 'react';
import { Loader2, GitBranch, Plus, Trash2, Edit2 } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import EmptyState from '../../components/ui/EmptyState';
import FlowBuilder from './FlowBuilder';
import FlowAssignmentPanel from '../../components/flow/FlowAssignmentPanel';

interface FlowDefinition {
  id: string;
  name: string;
  description: string;
  is_active: boolean;
  is_default: boolean;
  status_count: number;
  transition_count: number;
  active_orders: number;
  created_at: string;
}

type PageTab = 'flows' | 'assignments';

export default function Flows() {
  const { hasRole } = useAuth();
  const { success, error: showError } = useToast();
  const [flows, setFlows] = useState<FlowDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingFlow, setEditingFlow] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<PageTab>('flows');
  const [assignmentFlowId, setAssignmentFlowId] = useState<string>('');

  const canEdit = hasRole('OPS_MANAGER') || hasRole('OWNER') || hasRole('SUPER_ADMIN');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.flows.list();
      setFlows(res.results ?? []);
    } catch {
      showError('Failed to load flows');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => { load(); }, [load]);

  const createNew = async () => {
    try {
      const flow = await api.flows.create({ name: 'New Flow', description: '', is_active: false });
      setEditingFlow(flow.id);
    } catch {
      showError('Failed to create flow');
    }
  };

  const deleteFlow = async (flow: FlowDefinition) => {
    if (flow.active_orders > 0) {
      alert(`Cannot delete: ${flow.active_orders} active orders use this flow`);
      return;
    }
    if (!confirm(`Delete "${flow.name}"?`)) return;
    try {
      await api.flows.delete(flow.id);
      success('Flow deleted');
      load();
    } catch {
      showError('Delete failed');
    }
  };

  if (editingFlow) {
    return <FlowBuilder flowId={editingFlow} onBack={() => { setEditingFlow(null); load(); }} />;
  }

  return (
    <div className="animate-fade-in" style={{ padding: '24px 28px 40px' }}>
      {/* Page header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700 }}>Order Flows</h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px' }}>
            Design custom order lifecycles for different products, categories, or channels
          </p>
        </div>
        {canEdit && activeTab === 'flows' && (
          <button onClick={createNew}
            style={{ padding: '10px 18px', background: 'var(--orange)', color: '#fff',
              border: 'none', borderRadius: '8px', fontWeight: 600, fontSize: '13px', cursor: 'pointer',
              display: 'flex', alignItems: 'center', gap: '8px' }}
          ><Plus size={16} /> New Flow</button>
        )}
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '4px', marginBottom: '16px', background: 'var(--card-bg)',
        border: '1px solid var(--card-border)', borderRadius: '10px', padding: '4px',
        width: 'fit-content', boxShadow: 'var(--shadow)' }}>
        {(['flows', 'assignments'] as PageTab[]).map(tab => (
          <button key={tab} onClick={() => setActiveTab(tab)} style={{
            padding: '8px 18px', borderRadius: '7px', border: 'none',
            fontSize: '13px', fontWeight: 600, cursor: 'pointer',
            background: activeTab === tab ? 'var(--orange)' : 'transparent',
            color: activeTab === tab ? '#fff' : 'var(--text-secondary)',
            textTransform: 'capitalize',
          }}>{tab === 'flows' ? 'Flows' : 'Assignments'}</button>
        ))}
      </div>

      {/* Flows tab */}
      {activeTab === 'flows' && (
        <div style={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)',
          borderRadius: 'var(--radius)', overflow: 'hidden' }}>
          {loading ? (
            <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto' }} />
              <p style={{ marginTop: '12px' }}>Loading flows...</p>
            </div>
          ) : flows.length === 0 ? (
            <EmptyState
              icon={<GitBranch size={48} style={{ color: 'var(--text-muted)' }} />}
              title="Design your first order flow"
              description="Configure custom lifecycles for different product types. Perfect for custom print, B2B, perishables, or any unique workflow."
              action={canEdit ? { label: '+ Create Flow', onClick: createNew } : undefined}
            />
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'rgba(0,0,0,0.02)', borderBottom: '1px solid rgba(0,0,0,0.06)' }}>
                  {['Name', 'Statuses', 'Transitions', 'Active Orders', 'Default', 'Status', 'Actions'].map(h => (
                    <th key={h} style={{
                      padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700,
                      textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)',
                    }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {flows.map(f => (
                  <tr key={f.id}
                    style={{ borderBottom: '1px solid rgba(0,0,0,0.04)', cursor: 'pointer' }}
                    onClick={() => setEditingFlow(f.id)}
                  >
                    <td style={{ padding: '14px 16px' }}>
                      <div style={{ fontSize: '14px', fontWeight: 600 }}>{f.name}</div>
                      {f.description && (
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                          {f.description}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '14px 16px', fontSize: '13px' }}>{f.status_count}</td>
                    <td style={{ padding: '14px 16px', fontSize: '13px' }}>{f.transition_count}</td>
                    <td style={{ padding: '14px 16px', fontSize: '13px', fontWeight: 600,
                      color: f.active_orders > 0 ? 'var(--blue)' : 'var(--text-muted)' }}>
                      {f.active_orders}
                    </td>
                    <td style={{ padding: '14px 16px' }}>
                      {f.is_default && (
                        <span style={{ padding: '2px 7px', borderRadius: '4px',
                          background: 'var(--lemon-light)', color: 'var(--lemon-dark)',
                          fontSize: '10px', fontWeight: 700 }}>DEFAULT</span>
                      )}
                    </td>
                    <td style={{ padding: '14px 16px' }}>
                      <span style={{
                        padding: '3px 8px', borderRadius: '4px', fontSize: '10px', fontWeight: 700,
                        background: f.is_active ? 'rgba(34,197,94,0.1)' : 'rgba(107,114,128,0.1)',
                        color: f.is_active ? '#15803d' : '#374151',
                      }}>{f.is_active ? 'PUBLISHED' : 'DRAFT'}</span>
                    </td>
                    <td style={{ padding: '14px 16px' }} onClick={(e) => e.stopPropagation()}>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button onClick={() => setEditingFlow(f.id)}
                          style={btnStyle()} title="Edit">
                          <Edit2 size={14} />
                        </button>
                        <button
                          onClick={() => { setAssignmentFlowId(f.id); setActiveTab('assignments'); }}
                          style={btnStyle()} title="Assignments">
                          <GitBranch size={14} />
                        </button>
                        {canEdit && (
                          <button onClick={() => deleteFlow(f)}
                            style={{ ...btnStyle(), color: 'var(--red)' }} title="Delete">
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Assignments tab */}
      {activeTab === 'assignments' && (
        <div>
          {/* Flow selector for assignments */}
          {flows.length > 0 && (
            <div style={{ marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
              <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)',
                textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Flow
              </label>
              <select
                value={assignmentFlowId}
                onChange={e => setAssignmentFlowId(e.target.value)}
                style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--card-border)',
                  fontSize: '13px', background: '#fff', fontWeight: 600, minWidth: '220px' }}
              >
                <option value="">— Select a flow —</option>
                {flows.map(f => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>
            </div>
          )}
          {assignmentFlowId ? (
            <FlowAssignmentPanel
              flowId={assignmentFlowId}
              flowName={flows.find(f => f.id === assignmentFlowId)?.name ?? ''}
            />
          ) : (
            <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)',
              background: 'var(--card-bg)', border: '1px solid var(--card-border)',
              borderRadius: 'var(--radius)', fontSize: '13px' }}>
              Select a flow above to manage its assignments.
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const btnStyle = () => ({
  padding: '6px 10px', background: '#fff', border: '1px solid var(--cream3)',
  borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
});
