import React, { useState, useEffect, useCallback } from 'react';
import {
  Plus, Loader2, Activity, ChevronDown, ChevronRight,
  Edit2, Trash2, Clock, CheckCircle2, XCircle, AlertCircle,
  RefreshCw, Zap
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';
import RuleBuilderModal, {
  TRIGGER_EVENTS, ACTION_TYPES,
  type WorkflowRuleForm
} from '../../components/workflows/RuleBuilderModal';

// ─── Styles ───────────────────────────────────────────────────────────────────

const cardStyle: React.CSSProperties = {
  background: 'var(--card-bg)', border: '1px solid var(--card-border)',
  borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)',
};

const thStyle: React.CSSProperties = {
  padding: '10px 16px', textAlign: 'left', fontSize: '11px',
  fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em',
  color: 'var(--text-muted)', background: 'var(--cream-2)',
  whiteSpace: 'nowrap',
};

const tdStyle: React.CSSProperties = {
  padding: '13px 16px', fontSize: '13px', verticalAlign: 'middle',
};

const btnPrimary: React.CSSProperties = {
  padding: '9px 16px', background: 'var(--orange)', color: '#fff', border: 'none',
  borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
  display: 'flex', alignItems: 'center', gap: '6px',
};

const btnSecondary: React.CSSProperties = {
  padding: '6px 12px', background: 'var(--card-bg)', border: '1px solid var(--card-border)',
  borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer',
  display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--text-secondary)',
};

// ─── Execution History Row ────────────────────────────────────────────────────

function ExecutionHistory({ ruleId }: { ruleId: string }) {
  const [executions, setExecutions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api.workflows
      .list({ params: { rule: ruleId, page_size: 5 } })
      .then((res: any) => {
        if (!cancelled) {
          // Try dedicated executions endpoint first, fall back gracefully
          const items = res.results ?? (Array.isArray(res) ? res : []);
          setExecutions(items);
        }
      })
      .catch(() => {
        if (!cancelled) setExecutions([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    // Fetch from the executions endpoint if available
    const token = localStorage.getItem('nexus_access_token');
    fetch(`/api/workflow-rules/${ruleId}/executions/?page_size=5`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (!cancelled && data) {
          setExecutions(data.results ?? (Array.isArray(data) ? data : []));
        }
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [ruleId]);

  if (loading) {
    return (
      <div style={{ padding: '20px', textAlign: 'center' }}>
        <Loader2 size={18} className="animate-spin" style={{ color: 'var(--orange)' }} />
      </div>
    );
  }

  if (executions.length === 0) {
    return (
      <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
        No execution history yet.
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {executions.slice(0, 5).map((ex: any, i: number) => {
        const succeeded = ex.outcome === 'success' || ex.status === 'SUCCESS';
        const ts = ex.timestamp || ex.created_at || ex.executed_at;
        return (
          <div
            key={ex.id || i}
            style={{
              padding: '10px 20px 10px 56px',
              borderBottom: i < executions.length - 1 ? '1px solid var(--cream-2)' : 'none',
              display: 'flex', alignItems: 'flex-start', gap: '10px',
            }}
          >
            {succeeded
              ? <CheckCircle2 size={15} style={{ color: 'var(--green)', flexShrink: 0, marginTop: '1px' }} />
              : <XCircle size={15} style={{ color: 'var(--red)', flexShrink: 0, marginTop: '1px' }} />
            }
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{
                  fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '20px',
                  background: succeeded ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)',
                  color: succeeded ? 'var(--green)' : 'var(--red)',
                }}>
                  {ex.outcome || ex.status || 'unknown'}
                </span>
                {ts && (
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Clock size={11} />
                    {new Date(ts).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                  </span>
                )}
              </div>
              {ex.error && (
                <p style={{ fontSize: '12px', color: 'var(--red)', marginTop: '4px', display: 'flex', alignItems: 'flex-start', gap: '4px' }}>
                  <AlertCircle size={12} style={{ flexShrink: 0, marginTop: '1px' }} />
                  {ex.error}
                </p>
              )}
              {ex.trigger_data && (
                <details style={{ marginTop: '4px' }}>
                  <summary style={{ fontSize: '11px', color: 'var(--text-muted)', cursor: 'pointer' }}>Trigger data</summary>
                  <pre style={{
                    fontSize: '11px', fontFamily: 'var(--mono)', background: 'var(--cream-2)',
                    padding: '8px', borderRadius: '6px', marginTop: '4px',
                    overflowX: 'auto', maxHeight: '120px',
                  }}>
                    {JSON.stringify(ex.trigger_data, null, 2)}
                  </pre>
                </details>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── Toggle Switch ────────────────────────────────────────────────────────────

function ToggleSwitch({ checked, onChange, disabled }: { checked: boolean; onChange: () => void; disabled?: boolean }) {
  return (
    <button
      onClick={onChange}
      disabled={disabled}
      aria-label={checked ? 'Deactivate rule' : 'Activate rule'}
      style={{
        width: '42px', height: '23px', borderRadius: '12px', padding: '2px',
        background: checked ? 'var(--green)' : '#cbd5e1',
        border: 'none', cursor: disabled ? 'not-allowed' : 'pointer',
        transition: 'background 0.2s', flexShrink: 0,
        opacity: disabled ? 0.6 : 1,
      }}
    >
      <div style={{
        width: '19px', height: '19px', borderRadius: '50%', background: '#fff',
        transform: checked ? 'translateX(19px)' : 'translateX(0)',
        transition: 'transform 0.2s',
        boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
      }} />
    </button>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function Workflows() {
  const { success, error: toastError } = useToast();

  const [rules, setRules] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [expandedHistory, setExpandedHistory] = useState<Set<string>>(new Set());

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);

  // Delete confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await api.workflows.list().catch(() => ({ results: [] }));
      setRules(res.results ?? (Array.isArray(res) ? res : []));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleToggleActive = async (rule: any) => {
    setTogglingId(rule.id);
    try {
      await api.workflows.update(rule.id, { is_active: !rule.is_active });
      success(rule.is_active ? 'Rule deactivated' : 'Rule activated');
      load();
    } catch {
      toastError('Failed to update rule');
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setDeleting(true);
    try {
      await api.workflows.delete(id);
      success('Rule deleted');
      setConfirmDeleteId(null);
      load();
    } catch {
      toastError('Failed to delete rule');
    } finally {
      setDeleting(false);
    }
  };

  const openCreate = () => {
    setEditingRule(null);
    setModalOpen(true);
  };

  const openEdit = (rule: any) => {
    setEditingRule(rule);
    setModalOpen(true);
  };

  const handleSave = async (form: WorkflowRuleForm) => {
    setSaving(true);
    try {
      if (editingRule?.id) {
        await api.workflows.update(editingRule.id, form);
        success('Rule updated');
      } else {
        await api.workflows.create(form);
        success('Rule created');
      }
      setModalOpen(false);
      setEditingRule(null);
      load();
    } catch (e: any) {
      toastError(e?.response?.data?.detail ?? e?.message ?? 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const toggleHistory = (id: string) => {
    setExpandedHistory(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const getTriggerLabel = (value: string) =>
    TRIGGER_EVENTS.find(t => t.value === value)?.label ?? value;

  const getActionLabel = (type: string) =>
    ACTION_TYPES.find(a => a.value === type)?.label ?? type;

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

      {/* Page Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
            <div style={{
              width: '36px', height: '36px', borderRadius: '10px',
              background: 'rgba(255,107,53,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <Zap size={18} style={{ color: 'var(--orange)' }} />
            </div>
            <h1 style={{ fontSize: '20px', fontWeight: 800, margin: 0 }}>Workflow Rules</h1>
          </div>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0, maxWidth: '480px' }}>
            Automate actions based on order events, inventory alerts, customer registrations, and more.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
          <button onClick={load} style={btnSecondary} title="Refresh">
            <RefreshCw size={13} />
          </button>
          <button onClick={openCreate} style={btnPrimary}>
            <Plus size={14} /> Create Rule
          </button>
        </div>
      </div>

      {/* Stats */}
      {!loading && rules.length > 0 && (
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
          {[
            { label: 'Total Rules', value: rules.length },
            { label: 'Active', value: rules.filter(r => r.is_active).length, color: 'var(--green)' },
            { label: 'Inactive', value: rules.filter(r => !r.is_active).length, color: 'var(--text-muted)' },
          ].map(stat => (
            <div key={stat.label} style={{
              ...cardStyle, padding: '14px 20px', display: 'flex', alignItems: 'center', gap: '10px', minWidth: '120px',
            }}>
              <span style={{ fontSize: '22px', fontWeight: 800, color: stat.color ?? 'var(--text-primary)' }}>
                {stat.value}
              </span>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>{stat.label}</span>
            </div>
          ))}
        </div>
      )}

      {/* Table / Empty */}
      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '64px 0' }}>
          <Loader2 size={28} className="animate-spin" style={{ color: 'var(--orange)' }} />
        </div>
      ) : rules.length === 0 ? (
        <div style={{ ...cardStyle, padding: '64px 32px', textAlign: 'center' }}>
          <div style={{
            width: '64px', height: '64px', borderRadius: '16px',
            background: 'rgba(255,107,53,0.1)', display: 'flex', alignItems: 'center',
            justifyContent: 'center', margin: '0 auto 16px',
          }}>
            <Activity size={32} style={{ color: 'var(--orange)', opacity: 0.6 }} />
          </div>
          <h3 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '8px' }}>No workflow rules yet</h3>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '24px', maxWidth: '360px', margin: '0 auto 24px' }}>
            Create rules to automatically trigger actions like sending emails, updating order status, or calling webhooks.
          </p>
          <button onClick={openCreate} style={{ ...btnPrimary, margin: '0 auto' }}>
            <Plus size={14} /> Create First Rule
          </button>
        </div>
      ) : (
        <div style={{ ...cardStyle, overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={thStyle}>Rule</th>
                <th style={thStyle}>Trigger</th>
                <th style={{ ...thStyle, textAlign: 'center' }}>Conditions</th>
                <th style={thStyle}>Action(s)</th>
                <th style={thStyle}>Last Triggered</th>
                <th style={{ ...thStyle, textAlign: 'center' }}>Active</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rules.map((rule, idx) => {
                const isActive = rule.is_active ?? false;
                const histOpen = expandedHistory.has(rule.id);
                const condCount = rule.conditions?.length ?? 0;
                const actions = rule.actions ?? (rule.action ? [{ type: rule.action }] : []);
                const lastTriggered = rule.last_triggered_at ?? rule.last_triggered ?? null;

                return (
                  <React.Fragment key={rule.id}>
                    <tr
                      style={{
                        borderTop: idx > 0 ? '1px solid var(--cream-2)' : 'none',
                        background: histOpen ? 'rgba(255,107,53,0.02)' : 'transparent',
                        transition: 'background 0.15s',
                      }}
                    >
                      {/* Rule name */}
                      <td style={tdStyle}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <div style={{
                            width: '32px', height: '32px', borderRadius: '8px', flexShrink: 0,
                            background: isActive ? 'rgba(255,107,53,0.1)' : 'var(--cream-2)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                          }}>
                            <Activity size={15} style={{ color: isActive ? 'var(--orange)' : 'var(--text-muted)' }} />
                          </div>
                          <div>
                            <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{rule.name}</div>
                            {rule.description && (
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px', maxWidth: '220px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {rule.description}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Trigger */}
                      <td style={tdStyle}>
                        <span style={{
                          fontSize: '11px', padding: '3px 8px', borderRadius: '4px',
                          background: 'var(--cream-2)', color: 'var(--text-secondary)', fontWeight: 600,
                        }}>
                          {getTriggerLabel(rule.trigger_event ?? rule.trigger ?? '')}
                        </span>
                      </td>

                      {/* Conditions count */}
                      <td style={{ ...tdStyle, textAlign: 'center' }}>
                        <span style={{
                          fontSize: '13px', fontWeight: 700,
                          color: condCount > 0 ? 'var(--text-primary)' : 'var(--text-muted)',
                        }}>
                          {condCount > 0 ? condCount : '—'}
                        </span>
                      </td>

                      {/* Actions */}
                      <td style={tdStyle}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                          {actions.length > 0 ? actions.slice(0, 2).map((a: any, i: number) => (
                            <span key={i} style={{
                              fontSize: '11px', padding: '2px 8px', borderRadius: '4px',
                              background: 'rgba(255,107,53,0.1)', color: 'var(--orange)', fontWeight: 600,
                            }}>
                              {getActionLabel(a.type ?? a.action_type ?? a)}
                            </span>
                          )) : (
                            <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>—</span>
                          )}
                          {actions.length > 2 && (
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>+{actions.length - 2}</span>
                          )}
                        </div>
                      </td>

                      {/* Last triggered */}
                      <td style={tdStyle}>
                        <span style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <Clock size={12} />
                          {lastTriggered
                            ? new Date(lastTriggered).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
                            : 'Never'
                          }
                        </span>
                      </td>

                      {/* Active toggle */}
                      <td style={{ ...tdStyle, textAlign: 'center' }}>
                        <div style={{ display: 'flex', justifyContent: 'center' }}>
                          <ToggleSwitch
                            checked={isActive}
                            onChange={() => handleToggleActive(rule)}
                            disabled={togglingId === rule.id}
                          />
                        </div>
                      </td>

                      {/* Row actions */}
                      <td style={{ ...tdStyle, textAlign: 'right' }}>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px', alignItems: 'center' }}>
                          <button
                            onClick={() => toggleHistory(rule.id)}
                            title="View execution history"
                            style={{
                              ...btnSecondary,
                              color: histOpen ? 'var(--orange)' : 'var(--text-secondary)',
                              borderColor: histOpen ? 'var(--orange)' : 'var(--card-border)',
                            }}
                          >
                            {histOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                            History
                          </button>
                          <button
                            onClick={() => openEdit(rule)}
                            title="Edit rule"
                            style={btnSecondary}
                          >
                            <Edit2 size={13} /> Edit
                          </button>
                          <button
                            onClick={() => setConfirmDeleteId(rule.id)}
                            title="Delete rule"
                            style={{
                              ...btnSecondary,
                              color: 'var(--red)',
                              borderColor: 'rgba(239,68,68,0.3)',
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* Execution History (expandable) */}
                    {histOpen && (
                      <tr style={{ borderTop: '1px solid var(--cream-2)' }}>
                        <td colSpan={7} style={{ padding: 0, background: 'var(--cream)' }}>
                          <div style={{ borderLeft: '3px solid var(--orange)', marginLeft: '20px' }}>
                            <div style={{ padding: '8px 20px 4px 16px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <Clock size={13} style={{ color: 'var(--orange)' }} />
                              <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>
                                Last 5 Executions
                              </span>
                            </div>
                            <ExecutionHistory ruleId={rule.id} />
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Rule Builder Modal */}
      <RuleBuilderModal
        open={modalOpen}
        onClose={() => { if (!saving) { setModalOpen(false); setEditingRule(null); } }}
        onSave={handleSave}
        initialData={editingRule ?? undefined}
        saving={saving}
      />

      {/* Delete Confirmation */}
      {confirmDeleteId && (
        <div
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)',
            zIndex: 400, display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
          onClick={() => !deleting && setConfirmDeleteId(null)}
        >
          <div
            style={{
              background: '#fff', borderRadius: '12px', padding: '28px',
              width: '380px', boxShadow: '0 16px 48px rgba(0,0,0,0.18)',
            }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
              <div style={{
                width: '40px', height: '40px', borderRadius: '10px',
                background: 'rgba(239,68,68,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <Trash2 size={20} style={{ color: 'var(--red)' }} />
              </div>
              <h3 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>Delete Workflow Rule</h3>
            </div>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '24px' }}>
              This action cannot be undone. The rule and all its execution history will be permanently deleted.
            </p>
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button
                onClick={() => setConfirmDeleteId(null)}
                disabled={deleting}
                style={{
                  padding: '9px 18px', background: 'var(--cream)', border: '1px solid var(--card-border)',
                  borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                onClick={() => handleDelete(confirmDeleteId)}
                disabled={deleting}
                style={{
                  padding: '9px 18px', background: 'var(--red)', color: '#fff', border: 'none',
                  borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
                  display: 'flex', alignItems: 'center', gap: '6px',
                }}
              >
                {deleting ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
