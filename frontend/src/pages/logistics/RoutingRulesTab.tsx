import React, { useState, useEffect, useCallback } from 'react';
import {
  Plus, Loader2, RefreshCw, Route, ChevronUp, ChevronDown,
  Trash2, X, Check, ToggleLeft, ToggleRight,
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

const cardStyle = {
  background: 'var(--card-bg)', border: '1px solid var(--card-border)',
  borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)',
};

const btnPrimary = {
  padding: '8px 14px', background: 'var(--grad-sun-veggie)', color: '#fff', border: 'none',
  borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
  display: 'flex', alignItems: 'center', gap: '6px',
};

const btnSecondary = {
  padding: '8px 14px', background: 'var(--card-bg)', border: '1px solid var(--card-border)',
  borderRadius: '8px', fontSize: '13px', color: 'var(--text-secondary)', cursor: 'pointer',
  display: 'flex', alignItems: 'center', gap: '6px',
};

const inp = {
  width: '100%', padding: '10px 12px', borderRadius: '8px',
  border: '1px solid var(--card-border)', fontSize: '13px', boxSizing: 'border-box' as const,
};

const CONDITION_FIELDS = [
  { value: 'shipping_state', label: 'Shipping State' },
  { value: 'shipping_city', label: 'Shipping City' },
  { value: 'grand_total_paise', label: 'Grand Total (paise)' },
  { value: 'weight_grams', label: 'Weight (grams)' },
  { value: 'carrier_code', label: 'Carrier Code' },
  { value: 'payment_method', label: 'Payment Method' },
  { value: 'pincode', label: 'Pincode' },
  { value: 'product_category', label: 'Product Category' },
];

const OPERATORS = [
  { value: 'equals', label: '= equals' },
  { value: 'not_equals', label: '≠ not equals' },
  { value: 'contains', label: 'contains' },
  { value: 'less_than', label: '< less than' },
  { value: 'greater_than', label: '> greater than' },
  { value: 'less_than_or_equal', label: '≤ ≤' },
  { value: 'greater_than_or_equal', label: '≥ ≥' },
  { value: 'in', label: 'in list' },
];

const CARRIERS = ['DELHIVERY', 'SHIPROCKET', 'BLUEDART', 'DTDC', 'ECOM_EXPRESS', 'SHADOWFAX', 'XPRESSBEES'];

type Condition = { field: string; operator: string; value: string };

const EMPTY_CONDITION: Condition = { field: 'shipping_state', operator: 'equals', value: '' };

const RoutingRulesTab = () => {
  const [rules, setRules] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);
  const [reordering, setReordering] = useState<string | null>(null);
  const { success, error: toastError } = useToast();

  const [form, setForm] = useState({
    name: '',
    priority: 100,
    assigned_carrier: '',
    conditions: [{ ...EMPTY_CONDITION }] as Condition[],
  });

  const load = useCallback(() => {
    setLoading(true);
    api.logistics.listRoutingRules()
      .then((d: any) => {
        const list = d.results ?? (Array.isArray(d) ? d : []);
        setRules(list.sort((a: any, b: any) => (a.priority ?? 0) - (b.priority ?? 0)));
      })
      .catch(() => toastError('Failed to load routing rules'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleToggle = async (rule: any) => {
    setToggling(rule.id);
    const next = !rule.is_active;
    setRules((prev) => prev.map((r) => r.id === rule.id ? { ...r, is_active: next } : r));
    try {
      await api.logistics.updateRoutingRule(rule.id, { is_active: next });
      success(`Rule ${next ? 'enabled' : 'disabled'}`);
    } catch {
      setRules((prev) => prev.map((r) => r.id === rule.id ? { ...r, is_active: rule.is_active } : r));
      toastError('Failed to update rule');
    } finally {
      setToggling(null);
    }
  };

  const handleReorder = async (rule: any, direction: 'up' | 'down') => {
    const sorted = [...rules].sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
    const idx = sorted.findIndex((r) => r.id === rule.id);
    if (direction === 'up' && idx === 0) return;
    if (direction === 'down' && idx === sorted.length - 1) return;

    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    const swapRule = sorted[swapIdx];
    const newPriority = swapRule.priority ?? swapIdx * 10;
    const oldPriority = rule.priority ?? idx * 10;

    setReordering(rule.id);
    // Optimistic update
    setRules((prev) => prev.map((r) => {
      if (r.id === rule.id) return { ...r, priority: newPriority };
      if (r.id === swapRule.id) return { ...r, priority: oldPriority };
      return r;
    }).sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0)));

    try {
      await Promise.all([
        api.logistics.updateRoutingRule(rule.id, { priority: newPriority }),
        api.logistics.updateRoutingRule(swapRule.id, { priority: oldPriority }),
      ]);
      success('Priority updated');
    } catch {
      toastError('Failed to reorder rule');
      load(); // revert
    } finally {
      setReordering(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this routing rule?')) return;
    try {
      await api.logistics.deleteRoutingRule(id);
      success('Rule deleted');
      load();
    } catch {
      toastError('Failed to delete rule');
    }
  };

  const handleCreate = async () => {
    if (!form.name || !form.assigned_carrier) return;
    setSaving(true);
    try {
      await api.logistics.createRoutingRule({
        name: form.name,
        priority: form.priority,
        assigned_carrier: form.assigned_carrier,
        conditions: form.conditions.filter((c) => c.value.trim()),
        is_active: true,
      });
      success('Routing rule created');
      setShowModal(false);
      setForm({ name: '', priority: 100, assigned_carrier: '', conditions: [{ ...EMPTY_CONDITION }] });
      load();
    } catch {
      toastError('Failed to create rule');
    } finally {
      setSaving(false);
    }
  };

  const addCondition = () =>
    setForm((f) => ({ ...f, conditions: [...f.conditions, { ...EMPTY_CONDITION }] }));

  const removeCondition = (i: number) =>
    setForm((f) => ({ ...f, conditions: f.conditions.filter((_, idx) => idx !== i) }));

  const updateCondition = (i: number, key: keyof Condition, val: string) =>
    setForm((f) => ({
      ...f,
      conditions: f.conditions.map((c, idx) => idx === i ? { ...c, [key]: val } : c),
    }));

  const formatConditions = (rule: any): string => {
    if (rule.conditions_summary) return rule.conditions_summary;
    if (Array.isArray(rule.conditions)) {
      return rule.conditions
        .map((c: Condition) => `${c.field} ${c.operator} ${c.value}`)
        .join(' AND ');
    }
    if (rule.conditions && typeof rule.conditions === 'object') {
      return JSON.stringify(rule.conditions).slice(0, 80);
    }
    return '—';
  };

  const th = {
    padding: '10px 16px', textAlign: 'left' as const, fontSize: '11px',
    fontWeight: 600, textTransform: 'uppercase' as const, color: 'var(--text-muted)',
    background: 'var(--cream2)',
  };
  const td = { padding: '11px 16px', fontSize: '13px', borderBottom: '1px solid rgba(0,0,0,0.04)' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Route size={18} style={{ color: 'var(--purple)' }} />
            <h3 style={{ fontSize: '15px', fontWeight: 700 }}>Routing Rules</h3>
          </div>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
            Lower priority number = evaluated first. First matching rule wins.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button onClick={load} style={btnSecondary}><RefreshCw size={13} /> Refresh</button>
          <button onClick={() => setShowModal(true)} style={btnPrimary}><Plus size={14} /> Add Rule</button>
        </div>
      </div>

      {/* Rules Table */}
      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={{ ...th, width: '80px', textAlign: 'center' }}>Priority</th>
              <th style={th}>Rule Name</th>
              <th style={th}>Conditions</th>
              <th style={th}>Assign To</th>
              <th style={{ ...th, textAlign: 'center' }}>Enabled</th>
              <th style={{ ...th, textAlign: 'center' }}>Reorder</th>
              <th style={{ ...th, textAlign: 'center' }}>Delete</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '48px' }}>
                  <Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} />
                </td>
              </tr>
            )}
            {!loading && rules.length === 0 && (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>
                  No routing rules configured. The default carrier will be used for all shipments.
                </td>
              </tr>
            )}
            {!loading && rules.map((rule, idx) => (
              <tr key={rule.id} style={{ opacity: rule.is_active ? 1 : 0.55 }}>
                <td style={{ ...td, textAlign: 'center' }}>
                  <span style={{
                    display: 'inline-block', minWidth: '36px', padding: '3px 8px',
                    borderRadius: '6px', fontFamily: 'var(--mono)', fontWeight: 700, fontSize: '13px',
                    background: 'var(--cream2)', color: 'var(--text-primary)',
                  }}>
                    {rule.priority ?? idx + 1}
                  </span>
                </td>
                <td style={{ ...td, fontWeight: 700 }}>{rule.name}</td>
                <td style={{ ...td, fontSize: '12px', color: 'var(--text-secondary)', maxWidth: '260px' }}>
                  <span style={{ wordBreak: 'break-word' }}>{formatConditions(rule)}</span>
                </td>
                <td style={td}>
                  <span style={{
                    fontSize: '12px', fontWeight: 700, padding: '3px 10px', borderRadius: '20px',
                    background: 'var(--purple-light)', color: 'var(--purple)',
                  }}>
                    {rule.assigned_carrier || rule.assign_carrier || rule.action || '—'}
                  </span>
                </td>
                <td style={{ ...td, textAlign: 'center' }}>
                  <button
                    onClick={() => handleToggle(rule)}
                    disabled={toggling === rule.id}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px', color: rule.is_active ? 'var(--green)' : 'var(--text-muted)' }}
                  >
                    {rule.is_active
                      ? <ToggleRight size={22} />
                      : <ToggleLeft size={22} />}
                  </button>
                </td>
                <td style={{ ...td, textAlign: 'center' }}>
                  <div style={{ display: 'flex', gap: '2px', justifyContent: 'center' }}>
                    <button
                      onClick={() => handleReorder(rule, 'up')}
                      disabled={idx === 0 || reordering === rule.id}
                      style={{ background: 'none', border: 'none', cursor: idx === 0 ? 'default' : 'pointer', padding: '2px', color: idx === 0 ? 'var(--text-muted)' : 'var(--text-secondary)', opacity: idx === 0 ? 0.3 : 1 }}
                    >
                      <ChevronUp size={16} />
                    </button>
                    <button
                      onClick={() => handleReorder(rule, 'down')}
                      disabled={idx === rules.length - 1 || reordering === rule.id}
                      style={{ background: 'none', border: 'none', cursor: idx === rules.length - 1 ? 'default' : 'pointer', padding: '2px', color: idx === rules.length - 1 ? 'var(--text-muted)' : 'var(--text-secondary)', opacity: idx === rules.length - 1 ? 0.3 : 1 }}
                    >
                      <ChevronDown size={16} />
                    </button>
                  </div>
                </td>
                <td style={{ ...td, textAlign: 'center' }}>
                  <button
                    onClick={() => handleDelete(rule.id)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--red)', padding: '4px' }}
                  >
                    <Trash2 size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Default carrier info */}
      <div style={{ padding: '12px 16px', background: 'rgba(59,130,246,0.06)', border: '1px solid rgba(59,130,246,0.2)', borderRadius: '8px', fontSize: '12px', color: 'var(--text-secondary)' }}>
        Fallback carrier (no rules match): <strong style={{ color: 'var(--blue)' }}>DELHIVERY</strong>
      </div>

      {/* Add Rule Modal */}
      {showModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div role="dialog" aria-modal={true} style={{ background: 'var(--bg)', borderRadius: 'var(--radius)', padding: '24px', width: '560px', maxWidth: '94vw', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
              <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Add Routing Rule</h3>
              <button onClick={() => setShowModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}>
                <X size={20} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Name + Priority */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Rule Name *</label>
                  <input
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    style={inp}
                    placeholder="e.g. Shiprocket for Maharashtra"
                  />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Priority</label>
                  <input
                    type="number"
                    min="1"
                    value={form.priority}
                    onChange={(e) => setForm((f) => ({ ...f, priority: Number(e.target.value) }))}
                    style={inp}
                  />
                </div>
              </div>

              {/* Assigned Carrier */}
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Assign to Carrier *</label>
                <select
                  value={form.assigned_carrier}
                  onChange={(e) => setForm((f) => ({ ...f, assigned_carrier: e.target.value }))}
                  style={inp}
                >
                  <option value="">Select carrier...</option>
                  {CARRIERS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>

              {/* Conditions */}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <label style={{ fontSize: '12px', fontWeight: 600 }}>Conditions</label>
                  <button onClick={addCondition} style={{ ...btnSecondary, padding: '4px 10px', fontSize: '11px' }}>
                    <Plus size={12} /> Add Condition
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {form.conditions.map((cond, i) => (
                    <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 32px', gap: '8px', alignItems: 'center' }}>
                      <select value={cond.field} onChange={(e) => updateCondition(i, 'field', e.target.value)} style={{ ...inp, padding: '8px 10px' }}>
                        {CONDITION_FIELDS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                      </select>
                      <select value={cond.operator} onChange={(e) => updateCondition(i, 'operator', e.target.value)} style={{ ...inp, padding: '8px 10px' }}>
                        {OPERATORS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                      <input
                        value={cond.value}
                        onChange={(e) => updateCondition(i, 'value', e.target.value)}
                        style={{ ...inp, padding: '8px 10px' }}
                        placeholder="Value"
                      />
                      <button
                        onClick={() => removeCondition(i)}
                        disabled={form.conditions.length === 1}
                        style={{ background: 'none', border: 'none', cursor: form.conditions.length === 1 ? 'default' : 'pointer', color: 'var(--red)', padding: '4px', opacity: form.conditions.length === 1 ? 0.3 : 1 }}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '6px' }}>
                  All conditions must match (AND logic). Empty value conditions are ignored.
                </p>
              </div>

              <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                <button onClick={() => setShowModal(false)} style={{ ...btnSecondary, flex: 1, justifyContent: 'center' }}>
                  Cancel
                </button>
                <button
                  onClick={handleCreate}
                  disabled={!form.name || !form.assigned_carrier || saving}
                  style={{ ...btnPrimary, flex: 1, justifyContent: 'center', opacity: form.name && form.assigned_carrier ? 1 : 0.5 }}
                >
                  {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                  Create Rule
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default RoutingRulesTab;
