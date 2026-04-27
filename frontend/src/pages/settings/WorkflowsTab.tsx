import { useState, useEffect, useCallback } from 'react';
import { 
  Loader2, Plus, X, Save, Play, Trash2, Edit2, ChevronDown, ChevronRight,
  Activity, Zap, Mail, Bell, Tag, User, Truck, Package, AlertCircle
} from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import EmptyState from '../../components/ui/EmptyState';
import Modal from '../../components/ui/Modal';

// 17 Trigger Events
const TRIGGER_EVENTS = [
  { value: 'order.created', label: 'Order Created', category: 'Order' },
  { value: 'order.paid', label: 'Order Paid', category: 'Order' },
  { value: 'order.shipped', label: 'Order Shipped', category: 'Order' },
  { value: 'order.delivered', label: 'Order Delivered', category: 'Order' },
  { value: 'order.cancelled', label: 'Order Cancelled', category: 'Order' },
  { value: 'order.returned', label: 'Order Returned', category: 'Order' },
  { value: 'order.sla_breach', label: 'SLA Breach Warning', category: 'Order' },
  { value: 'inventory.low_stock', label: 'Low Stock Alert', category: 'Inventory' },
  { value: 'inventory.out_of_stock', label: 'Out of Stock', category: 'Inventory' },
  { value: 'payment.received', label: 'Payment Received', category: 'Payment' },
  { value: 'payment.failed', label: 'Payment Failed', category: 'Payment' },
  { value: 'payment.refund_required', label: 'Refund Required', category: 'Payment' },
  { value: 'customer.signup', label: 'Customer Signup', category: 'Customer' },
  { value: 'customer.vip_threshold', label: 'VIP Threshold Reached', category: 'Customer' },
  { value: 'shipment.ndr', label: 'NDR Reported', category: 'Logistics' },
  { value: 'shipment.rto', label: 'RTO Initiated', category: 'Logistics' },
  { value: 'return.received', label: 'Return Received', category: 'Returns' },
];

// 14 Action Types
const ACTION_TYPES = [
  { value: 'send_email', label: 'Send Email', icon: Mail, category: 'Notification' },
  { value: 'send_sms', label: 'Send SMS', icon: Bell, category: 'Notification' },
  { value: 'send_whatsapp', label: 'Send WhatsApp', icon: MessageIcon, category: 'Notification' },
  { value: 'notify_team', label: 'Notify Team (In-app)', icon: Bell, category: 'Notification' },
  { value: 'webhook', label: 'Call Webhook', icon: Zap, category: 'Integration' },
  { value: 'update_order_status', label: 'Update Order Status', icon: Activity, category: 'Order' },
  { value: 'assign_to_user', label: 'Assign to User', icon: User, category: 'Order' },
  { value: 'add_tag', label: 'Add Tag to Order', icon: Tag, category: 'Order' },
  { value: 'set_priority', label: 'Set Order Priority', icon: AlertCircle, category: 'Order' },
  { value: 'create_task', label: 'Create Task', icon: Activity, category: 'Task' },
  { value: 'delay', label: 'Delay (Wait)', icon: ClockIcon, category: 'Flow' },
  { value: 'branch', label: 'Conditional Branch', icon: BranchIcon, category: 'Flow' },
  { value: 'create_po', label: 'Create Purchase Order', icon: Package, category: 'Inventory' },
  { value: 'update_stock', label: 'Update Stock', icon: Package, category: 'Inventory' },
];

// Condition Operators
const CONDITION_OPERATORS = [
  { value: 'eq', label: 'equals' },
  { value: 'ne', label: 'does not equal' },
  { value: 'gt', label: 'greater than' },
  { value: 'gte', label: 'greater than or equal' },
  { value: 'lt', label: 'less than' },
  { value: 'lte', label: 'less than or equal' },
  { value: 'contains', label: 'contains' },
  { value: 'starts_with', label: 'starts with' },
  { value: 'ends_with', label: 'ends with' },
  { value: 'in', label: 'is in list' },
  { value: 'not_in', label: 'is not in list' },
  { value: 'is_empty', label: 'is empty' },
  { value: 'is_not_empty', label: 'is not empty' },
];

// Condition Fields by category
const CONDITION_FIELDS = [
  { value: 'order.total_amount', label: 'Order Total', type: 'number' },
  { value: 'order.status', label: 'Order Status', type: 'string' },
  { value: 'order.payment_method', label: 'Payment Method', type: 'string' },
  { value: 'order.channel', label: 'Sales Channel', type: 'string' },
  { value: 'order.tags', label: 'Order Tags', type: 'array' },
  { value: 'customer.email', label: 'Customer Email', type: 'string' },
  { value: 'customer.phone', label: 'Customer Phone', type: 'string' },
  { value: 'customer.total_orders', label: 'Customer Order Count', type: 'number' },
  { value: 'customer.lifetime_value', label: 'Customer LTV', type: 'number' },
  { value: 'customer.segment', label: 'Customer Segment', type: 'string' },
  { value: 'product.category', label: 'Product Category', type: 'string' },
  { value: 'product.sku', label: 'Product SKU', type: 'string' },
  { value: 'inventory.stock_level', label: 'Stock Level', type: 'number' },
  { value: 'shipment.carrier', label: 'Shipping Carrier', type: 'string' },
  { value: 'shipment.zone', label: 'Shipping Zone', type: 'string' },
];

interface WorkflowRule {
  id?: string;
  name: string;
  description: string;
  trigger_event: string;
  is_active: boolean;
  conditions: Condition[];
  actions: Action[];
}

interface Condition {
  id: string;
  field: string;
  operator: string;
  value: string;
  logic: 'AND' | 'OR';
}

interface Action {
  id: string;
  type: string;
  config: Record<string, any>;
}

// Icon components
function MessageIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>
    </svg>
  );
}

function ClockIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="10"/>
      <path d="M12 6v6l4 2"/>
    </svg>
  );
}

function BranchIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M6 3v12"/>
      <circle cx="18" cy="6" r="3"/>
      <circle cx="6" cy="18" r="3"/>
      <path d="M18 9a9 9 0 0 1-9 9"/>
    </svg>
  );
}

export default function WorkflowsTab() {
  const { hasRole } = useAuth();
  const { success, error: showError } = useToast();
  const [rules, setRules] = useState<WorkflowRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingRule, setEditingRule] = useState<WorkflowRule | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  const [testModalOpen, setTestModalOpen] = useState(false);
  const [testResult, setTestResult] = useState<any>(null);
  const [expandedRules, setExpandedRules] = useState<Set<string>>(new Set());

  const canEdit = hasRole('OPS_MANAGER') || hasRole('OWNER') || hasRole('SUPER_ADMIN');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.workflows.list().catch(() => ({ results: [] }));
      const list = (data as any).results ?? (Array.isArray(data) ? data : []);
      setRules(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleToggle = async (id: string, current: boolean) => {
    try {
      await api.workflows.update(id, { is_active: !current });
      success('Workflow rule updated');
      load();
    } catch { showError('Failed to update rule'); }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this workflow rule?')) return;
    try {
      await api.workflows.delete(id);
      success('Rule deleted');
      load();
    } catch { showError('Delete failed'); }
  };

  const toggleExpand = (id: string) => {
    setExpandedRules(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openEditor = (rule?: WorkflowRule) => {
    if (rule) {
      setEditingRule({ ...rule });
    } else {
      setEditingRule({
        name: '',
        description: '',
        trigger_event: '',
        is_active: true,
        conditions: [{ id: crypto.randomUUID(), field: '', operator: 'eq', value: '', logic: 'AND' }],
        actions: [{ id: crypto.randomUUID(), type: '', config: {} }],
      });
    }
    setShowEditor(true);
  };

  const saveRule = async () => {
    if (!editingRule?.name || !editingRule?.trigger_event) {
      showError('Name and trigger event are required');
      return;
    }
    try {
      if (editingRule.id) {
        await api.workflows.update(editingRule.id, editingRule);
      } else {
        await api.workflows.create(editingRule);
      }
      success('Rule saved');
      setShowEditor(false);
      setEditingRule(null);
      load();
    } catch (err: any) {
      showError(err?.response?.data?.error?.message ?? 'Save failed');
    }
  };

  const testRule = async () => {
    if (!editingRule?.id) {
      showError('Save the rule first before testing');
      return;
    }
    try {
      const result = await api.workflows.test(editingRule.id, { sample_order_id: '' });
      setTestResult(result);
      setTestModalOpen(true);
    } catch { showError('Test failed'); }
  };

  const addCondition = () => {
    if (!editingRule) return;
    setEditingRule({
      ...editingRule,
      conditions: [...editingRule.conditions, { 
        id: crypto.randomUUID(), 
        field: '', 
        operator: 'eq', 
        value: '', 
        logic: editingRule.conditions.length > 0 ? 'AND' : 'AND' 
      }],
    });
  };

  const removeCondition = (id: string) => {
    if (!editingRule) return;
    setEditingRule({
      ...editingRule,
      conditions: editingRule.conditions.filter(c => c.id !== id),
    });
  };

  const updateCondition = (id: string, updates: Partial<Condition>) => {
    if (!editingRule) return;
    setEditingRule({
      ...editingRule,
      conditions: editingRule.conditions.map(c => c.id === id ? { ...c, ...updates } : c),
    });
  };

  const addAction = () => {
    if (!editingRule) return;
    setEditingRule({
      ...editingRule,
      actions: [...editingRule.actions, { id: crypto.randomUUID(), type: '', config: {} }],
    });
  };

  const removeAction = (id: string) => {
    if (!editingRule) return;
    setEditingRule({
      ...editingRule,
      actions: editingRule.actions.filter(a => a.id !== id),
    });
  };

  const updateAction = (id: string, updates: Partial<Action>) => {
    if (!editingRule) return;
    setEditingRule({
      ...editingRule,
      actions: editingRule.actions.map(a => a.id === id ? { ...a, ...updates } : a),
    });
  };

  const updateActionConfig = (id: string, key: string, value: any) => {
    if (!editingRule) return;
    setEditingRule({
      ...editingRule,
      actions: editingRule.actions.map(a => a.id === id ? { 
        ...a, 
        config: { ...a.config, [key]: value } 
      } : a),
    });
  };

  if (showEditor && editingRule) {
    return (
      <div className="animate-fade-in">
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
          <div>
            <h2 style={{ fontSize: '18px', fontWeight: 700 }}>
              {editingRule.id ? 'Edit Workflow Rule' : 'New Workflow Rule'}
            </h2>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px' }}>
              Define when this rule triggers and what actions to take
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={() => setShowEditor(false)}
              style={{ padding: '10px 16px', background: 'var(--bg)', border: '1px solid var(--card-border)',
                borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>
              Cancel
            </button>
            {editingRule.id && (
              <button onClick={testRule}
                style={{ padding: '10px 16px', background: 'var(--blue)', color: '#fff',
                  border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600,
                  cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Play size={14} /> Test
              </button>
            )}
            <button onClick={saveRule}
              style={{ padding: '10px 16px', background: 'var(--grad-sun-veggie)', color: '#fff',
                border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600,
                cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Save size={14} /> Save Rule
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
          {/* Left Column: Trigger & Conditions */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Basic Info */}
            <div style={cardStyle}>
              <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '16px' }}>Rule Details</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div>
                  <label style={labelStyle}>Rule Name *</label>
                  <input
                    value={editingRule.name}
                    onChange={(e) => setEditingRule({ ...editingRule, name: e.target.value })}
                    style={inputStyle}
                    placeholder="e.g. VIP Customer Notification"
                  />
                </div>
                <div>
                  <label style={labelStyle}>Description</label>
                  <textarea
                    value={editingRule.description}
                    onChange={(e) => setEditingRule({ ...editingRule, description: e.target.value })}
                    style={{ ...inputStyle, minHeight: '60px' }}
                    placeholder="What does this rule do?"
                  />
                </div>
              </div>
            </div>

            {/* Trigger */}
            <div style={cardStyle}>
              <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '16px' }}>When (Trigger)</h3>
              <div>
                <label style={labelStyle}>Trigger Event *</label>
                <select
                  value={editingRule.trigger_event}
                  onChange={(e) => setEditingRule({ ...editingRule, trigger_event: e.target.value })}
                  style={inputStyle}
                >
                  <option value="">Select an event...</option>
                  {['Order', 'Inventory', 'Payment', 'Customer', 'Logistics', 'Returns'].map(cat => (
                    <optgroup key={cat} label={cat}>
                      {TRIGGER_EVENTS.filter(t => t.category === cat).map(t => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
            </div>

            {/* Conditions */}
            <div style={cardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <h3 style={{ fontSize: '14px', fontWeight: 600 }}>If (Conditions)</h3>
                <button onClick={addCondition}
                  style={{ padding: '6px 12px', background: 'var(--cream2)', border: 'none',
                    borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}>
                  + Add Condition
                </button>
              </div>
              
              {editingRule.conditions.length === 0 ? (
                <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                  No conditions. Rule will trigger for every {editingRule.trigger_event || 'event'}.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {editingRule.conditions.map((cond, idx) => (
                    <div key={cond.id} style={{ 
                      padding: '12px', background: 'var(--cream)', borderRadius: '8px',
                      border: '1px solid var(--cream3)'
                    }}>
                      {idx > 0 && (
                        <select
                          value={cond.logic}
                          onChange={(e) => updateCondition(cond.id, { logic: e.target.value as 'AND' | 'OR' })}
                          style={{ ...inputStyle, width: '80px', marginBottom: '8px', fontSize: '11px' }}
                        >
                          <option value="AND">AND</option>
                          <option value="OR">OR</option>
                        </select>
                      )}
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr auto', gap: '8px', alignItems: 'center' }}>
                        <select
                          value={cond.field}
                          onChange={(e) => updateCondition(cond.id, { field: e.target.value })}
                          style={{ ...inputStyle, fontSize: '12px' }}
                        >
                          <option value="">Select field...</option>
                          {CONDITION_FIELDS.map(f => (
                            <option key={f.value} value={f.value}>{f.label}</option>
                          ))}
                        </select>
                        <select
                          value={cond.operator}
                          onChange={(e) => updateCondition(cond.id, { operator: e.target.value })}
                          style={{ ...inputStyle, fontSize: '12px' }}
                        >
                          {CONDITION_OPERATORS.map(op => (
                            <option key={op.value} value={op.value}>{op.label}</option>
                          ))}
                        </select>
                        {!['is_empty', 'is_not_empty'].includes(cond.operator) && (
                          <input
                            value={cond.value}
                            onChange={(e) => updateCondition(cond.id, { value: e.target.value })}
                            style={{ ...inputStyle, fontSize: '12px' }}
                            placeholder="Value"
                          />
                        )}
                        <button onClick={() => removeCondition(cond.id)}
                          style={{ padding: '6px', background: 'none', border: 'none', color: 'var(--red)', cursor: 'pointer' }}>
                          <X size={16} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Actions */}
          <div style={cardStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ fontSize: '14px', fontWeight: 600 }}>Then (Actions)</h3>
              <button onClick={addAction}
                style={{ padding: '6px 12px', background: 'var(--cream2)', border: 'none',
                  borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}>
                + Add Action
              </button>
            </div>

            {editingRule.actions.length === 0 ? (
              <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                No actions defined. Add at least one action.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {editingRule.actions.map((action, idx) => (
                  <ActionEditor
                    key={action.id}
                    action={action}
                    index={idx}
                    onUpdate={(updates) => updateAction(action.id, updates)}
                    onUpdateConfig={(key, value) => updateActionConfig(action.id, key, value)}
                    onRemove={() => removeAction(action.id)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button onClick={() => openEditor()}
          style={{
            padding: '10px 16px', background: 'var(--grad-sun-veggie)', color: '#fff', border: 'none',
            borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
            display: 'flex', alignItems: 'center', gap: '8px'
          }}><Plus size={14} /> New Rule</button>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}>
          <Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} />
        </div>
      ) : rules.length === 0 ? (
        <EmptyState
          icon={Activity}
          title="No workflow rules yet"
          description="Create rules to automate actions based on order events, inventory alerts, and more."
          actionLabel={canEdit ? '+ Create Rule' : undefined}
          onAction={canEdit ? () => openEditor() : undefined}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {rules.map(rule => {
            const isActive = rule.is_active ?? false;
            const isExpanded = expandedRules.has(rule.id || '');
            return (
              <div key={rule.id} style={{ ...cardStyle, padding: 0, overflow: 'hidden', opacity: isActive ? 1 : 0.7 }}>
                <div 
                  style={{ 
                    padding: '16px 20px', 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                    background: isExpanded ? 'var(--cream)' : 'transparent'
                  }}
                  onClick={() => toggleExpand(rule.id || '')}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <button style={{
                      width: '24px', height: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)'
                    }}>
                      {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                    </button>
                    <div style={{
                      width: '40px', height: '40px', borderRadius: '10px',
                      background: isActive ? 'rgba(200,64,10,0.1)' : 'var(--cream2)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center'
                    }}>
                      <Activity size={20} style={{ color: isActive ? 'var(--purple)' : 'var(--text-muted)' }} />
                    </div>
                    <div>
                      <h4 style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{rule.name}</h4>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                        <span style={{ fontSize: '11px', padding: '2px 8px', background: 'var(--cream2)', borderRadius: '4px' }}>
                          {TRIGGER_EVENTS.find(t => t.value === rule.trigger_event)?.label || rule.trigger_event}
                        </span>
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {rule.conditions?.length || 0} conditions · {rule.actions?.length || 0} actions
                        </span>
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <button
                      onClick={(e) => { e.stopPropagation(); handleToggle(rule.id!, isActive); }}
                      style={{
                        width: '44px', height: '24px', borderRadius: '12px', padding: '2px',
                        background: isActive ? 'var(--green)' : 'var(--text-muted)',
                        border: 'none', cursor: 'pointer'
                      }}
                    >
                      <div style={{
                        width: '20px', height: '20px', borderRadius: '50%', background: 'var(--bg)',
                        transform: isActive ? 'translateX(20px)' : 'translateX(0)', transition: 'transform 0.2s'
                      }} />
                    </button>
                    {canEdit && (
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button onClick={(e) => { e.stopPropagation(); openEditor(rule); }}
                          style={{ ...btnStyle(), padding: '6px' }} title="Edit">
                          <Edit2 size={14} />
                        </button>
                        <button onClick={(e) => { e.stopPropagation(); handleDelete(rule.id!); }}
                          style={{ ...btnStyle(), padding: '6px', color: 'var(--red)' }} title="Delete">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                
                {isExpanded && (
                  <div style={{ padding: '16px 20px 20px 56px', background: 'var(--cream)', borderTop: '1px solid var(--cream3)' }}>
                    {rule.description && (
                      <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                        {rule.description}
                      </p>
                    )}
                    
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
                      <div>
                        <h5 style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: '8px' }}>
                          Conditions ({rule.conditions?.length || 0})
                        </h5>
                        {rule.conditions?.length > 0 ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            {rule.conditions.map((cond, i) => (
                              <div key={i} style={{ fontSize: '12px', padding: '6px 10px', background: 'var(--bg)', borderRadius: '6px' }}>
                                {i > 0 && <span style={{ color: 'var(--purple)', fontWeight: 600, marginRight: '8px' }}>{cond.logic}</span>}
                                <span style={{ color: 'var(--text-secondary)' }}>
                                  {CONDITION_FIELDS.find(f => f.value === cond.field)?.label || cond.field}
                                </span>
                                <span style={{ color: 'var(--text-muted)', margin: '0 4px' }}>
                                  {CONDITION_OPERATORS.find(o => o.value === cond.operator)?.label || cond.operator}
                                </span>
                                <span style={{ fontWeight: 600 }}>{cond.value}</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>No conditions - triggers on every event</p>
                        )}
                      </div>
                      
                      <div>
                        <h5 style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: '8px' }}>
                          Actions ({rule.actions?.length || 0})
                        </h5>
                        {rule.actions?.length > 0 ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            {rule.actions.map((action, i) => (
                              <div key={i} style={{ fontSize: '12px', padding: '6px 10px', background: 'var(--bg)', borderRadius: '6px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                {(() => {
                                  const ActionIcon = ACTION_TYPES.find(a => a.value === action.type)?.icon || Zap;
                                  return <ActionIcon size={14} style={{ color: 'var(--purple)' }} />;
                                })()}
                                {ACTION_TYPES.find(a => a.value === action.type)?.label || action.type}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>No actions defined</p>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Test Result Modal */}
      <Modal
        open={testModalOpen}
        onClose={() => setTestModalOpen(false)}
        title="Test Result"
      >
        <div style={{ padding: '20px' }}>
          {testResult ? (
            <div>
              <div style={{ 
                padding: '12px', 
                borderRadius: '8px', 
                background: testResult.would_trigger ? 'rgba(34,197,94,0.1)' : 'rgba(107,114,128,0.1)',
                marginBottom: '16px'
              }}>
                <span style={{ 
                  fontWeight: 600, 
                  color: testResult.would_trigger ? 'var(--green)' : 'var(--text-muted)'
                }}>
                  {testResult.would_trigger ? '✓ Rule would trigger' : '✗ Rule would not trigger'}
                </span>
              </div>
              
              <h4 style={{ fontSize: '13px', fontWeight: 600, marginBottom: '8px' }}>Condition Results:</h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
                {testResult.condition_results?.map((r: any, i: number) => (
                  <div key={i} style={{ fontSize: '12px', padding: '8px', background: 'var(--cream)', borderRadius: '6px' }}>
                    <span style={{ color: r.matched ? 'var(--green)' : 'var(--red)' }}>
                      {r.matched ? '✓' : '✗'}
                    </span>
                    <span style={{ marginLeft: '8px' }}>{r.condition}</span>
                  </div>
                ))}
              </div>

              {testResult.would_trigger && testResult.actions?.length > 0 && (
                <>
                  <h4 style={{ fontSize: '13px', fontWeight: 600, marginBottom: '8px' }}>Actions that would execute:</h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {testResult.actions.map((a: any, i: number) => (
                      <div key={i} style={{ fontSize: '12px', padding: '8px', background: 'var(--cream)', borderRadius: '6px' }}>
                        {ACTION_TYPES.find(at => at.value === a.type)?.label || a.type}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : (
            <p style={{ color: 'var(--text-muted)' }}>No test result available</p>
          )}
        </div>
      </Modal>
    </div>
  );
}

// Action Editor Component
function ActionEditor({ action, index, onUpdate, onUpdateConfig, onRemove }: {
  action: Action;
  index: number;
  onUpdate: (updates: Partial<Action>) => void;
  onUpdateConfig: (key: string, value: any) => void;
  onRemove: () => void;
}) {
  const actionDef = ACTION_TYPES.find(a => a.value === action.type);
  const ActionIcon = actionDef?.icon || Zap;

  return (
    <div style={{ padding: '16px', background: 'var(--cream)', borderRadius: '8px', border: '1px solid var(--cream3)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
        <span style={{ 
          width: '24px', height: '24px', borderRadius: '50%', background: 'var(--grad-sun-veggie)', color: '#fff',
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', fontWeight: 700
        }}>
          {index + 1}
        </span>
        <select
          value={action.type}
          onChange={(e) => onUpdate({ type: e.target.value, config: {} })}
          style={{ ...inputStyle, flex: 1 }}
        >
          <option value="">Select action...</option>
          {['Notification', 'Order', 'Task', 'Inventory', 'Flow', 'Integration'].map(cat => (
            <optgroup key={cat} label={cat}>
              {ACTION_TYPES.filter(a => a.category === cat).map(a => (
                <option key={a.value} value={a.value}>{a.label}</option>
              ))}
            </optgroup>
          ))}
        </select>
        <button onClick={onRemove}
          style={{ padding: '6px', background: 'none', border: 'none', color: 'var(--red)', cursor: 'pointer' }}>
          <X size={16} />
        </button>
      </div>

      {action.type && (
        <div style={{ marginLeft: '32px' }}>
          {action.type === 'send_email' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <input
                value={action.config.to || ''}
                onChange={(e) => onUpdateConfig('to', e.target.value)}
                style={inputStyle}
                placeholder="To (email or {{customer.email}})"
              />
              <input
                value={action.config.subject || ''}
                onChange={(e) => onUpdateConfig('subject', e.target.value)}
                style={inputStyle}
                placeholder="Subject"
              />
              <textarea
                value={action.config.body || ''}
                onChange={(e) => onUpdateConfig('body', e.target.value)}
                style={{ ...inputStyle, minHeight: '80px' }}
                placeholder="Email body (use {{variable}} for dynamic content)"
              />
            </div>
          )}

          {action.type === 'send_sms' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <input
                value={action.config.to || ''}
                onChange={(e) => onUpdateConfig('to', e.target.value)}
                style={inputStyle}
                placeholder="To (phone or {{customer.phone}})"
              />
              <textarea
                value={action.config.message || ''}
                onChange={(e) => onUpdateConfig('message', e.target.value)}
                style={{ ...inputStyle, minHeight: '60px' }}
                placeholder="SMS message (max 160 chars)"
                maxLength={160}
              />
            </div>
          )}

          {action.type === 'webhook' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <select
                value={action.config.method || 'POST'}
                onChange={(e) => onUpdateConfig('method', e.target.value)}
                style={inputStyle}
              >
                <option value="POST">POST</option>
                <option value="GET">GET</option>
                <option value="PUT">PUT</option>
                <option value="PATCH">PATCH</option>
              </select>
              <input
                value={action.config.url || ''}
                onChange={(e) => onUpdateConfig('url', e.target.value)}
                style={inputStyle}
                placeholder="Webhook URL"
              />
              <textarea
                value={action.config.payload || ''}
                onChange={(e) => onUpdateConfig('payload', e.target.value)}
                style={{ ...inputStyle, minHeight: '80px', fontFamily: 'var(--mono)' }}
                placeholder='JSON payload {"key": "value"}'
              />
            </div>
          )}

          {action.type === 'update_order_status' && (
            <input
              value={action.config.status || ''}
              onChange={(e) => onUpdateConfig('status', e.target.value)}
              style={inputStyle}
              placeholder="New status (e.g. CONFIRMED)"
            />
          )}

          {action.type === 'add_tag' && (
            <input
              value={action.config.tag || ''}
              onChange={(e) => onUpdateConfig('tag', e.target.value)}
              style={inputStyle}
              placeholder="Tag to add"
            />
          )}

          {action.type === 'set_priority' && (
            <select
              value={action.config.priority || 'NORMAL'}
              onChange={(e) => onUpdateConfig('priority', e.target.value)}
              style={inputStyle}
            >
              <option value="LOW">Low</option>
              <option value="NORMAL">Normal</option>
              <option value="HIGH">High</option>
              <option value="URGENT">Urgent</option>
            </select>
          )}

          {action.type === 'assign_to_user' && (
            <input
              value={action.config.user_id || ''}
              onChange={(e) => onUpdateConfig('user_id', e.target.value)}
              style={inputStyle}
              placeholder="User ID or {{user.current}}"
            />
          )}

          {action.type === 'delay' && (
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                type="number"
                value={action.config.minutes || ''}
                onChange={(e) => onUpdateConfig('minutes', parseInt(e.target.value))}
                style={{ ...inputStyle, flex: 1 }}
                placeholder="Minutes"
              />
            </div>
          )}

          {action.type === 'create_task' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <input
                value={action.config.title || ''}
                onChange={(e) => onUpdateConfig('title', e.target.value)}
                style={inputStyle}
                placeholder="Task title"
              />
              <textarea
                value={action.config.description || ''}
                onChange={(e) => onUpdateConfig('description', e.target.value)}
                style={{ ...inputStyle, minHeight: '60px' }}
                placeholder="Task description"
              />
              <select
                value={action.config.priority || 'NORMAL'}
                onChange={(e) => onUpdateConfig('priority', e.target.value)}
                style={inputStyle}
              >
                <option value="LOW">Low Priority</option>
                <option value="NORMAL">Normal Priority</option>
                <option value="HIGH">High Priority</option>
              </select>
            </div>
          )}

          {['notify_team', 'update_stock', 'create_po'].includes(action.type) && (
            <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              Configure this action in the action details panel.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

const cardStyle: React.CSSProperties = {
  background: 'var(--card-bg)', 
  border: '1px solid var(--card-border)',
  borderRadius: 'var(--radius)', 
  boxShadow: 'var(--shadow)', 
  padding: '20px'
};

const inputStyle: React.CSSProperties = {
  width: '100%', 
  padding: '8px 12px', 
  borderRadius: '6px',
  border: '1px solid var(--card-border)', 
  fontSize: '13px',
  background: 'var(--bg)',
  fontFamily: 'var(--font)'
};

const labelStyle: React.CSSProperties = {
  display: 'block', 
  fontSize: '11px', 
  fontWeight: 700,
  color: 'var(--text-muted)', 
  textTransform: 'uppercase',
  letterSpacing: '0.06em', 
  marginBottom: '6px'
};

const btnStyle = () => ({
  padding: '6px 10px', 
  background: 'var(--bg)', 
  border: '1px solid var(--cream3)',
  borderRadius: '6px', 
  fontSize: '11px', 
  fontWeight: 600, 
  cursor: 'pointer',
});
