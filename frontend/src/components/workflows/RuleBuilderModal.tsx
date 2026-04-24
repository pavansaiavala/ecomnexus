import React, { useState, useEffect } from 'react';
import {
  X, Plus, Trash2, Save, Loader2, Mail, MessageSquare, Phone,
  ArrowRight, Tag, User, AlertCircle, Globe, StopCircle,
  Zap, CheckSquare, Activity
} from 'lucide-react';

// ─── Constants ────────────────────────────────────────────────────────────────

export const TRIGGER_EVENTS = [
  { value: 'ORDER_CREATED', label: 'Order Created', category: 'Orders' },
  { value: 'ORDER_CONFIRMED', label: 'Order Confirmed', category: 'Orders' },
  { value: 'ORDER_SHIPPED', label: 'Order Shipped', category: 'Orders' },
  { value: 'ORDER_DELIVERED', label: 'Order Delivered', category: 'Orders' },
  { value: 'ORDER_CANCELLED', label: 'Order Cancelled', category: 'Orders' },
  { value: 'ORDER_PAYMENT_RECEIVED', label: 'Order Payment Received', category: 'Orders' },
  { value: 'RETURN_REQUESTED', label: 'Return Requested', category: 'Returns' },
  { value: 'RETURN_APPROVED', label: 'Return Approved', category: 'Returns' },
  { value: 'RETURN_REFUNDED', label: 'Return Refunded', category: 'Returns' },
  { value: 'STOCK_BELOW_REORDER', label: 'Stock Below Reorder Point', category: 'Inventory' },
  { value: 'CUSTOMER_REGISTERED', label: 'Customer Registered', category: 'Customers' },
  { value: 'INVOICE_OVERDUE', label: 'Invoice Overdue', category: 'Finance' },
  { value: 'HIGH_RISK_ORDER_DETECTED', label: 'High Risk Order Detected', category: 'Risk' },
  { value: 'NDR_CREATED', label: 'NDR Created', category: 'Logistics' },
  { value: 'SLA_BREACH_WARNING', label: 'SLA Breach Warning', category: 'SLA' },
];

const CONDITION_FIELDS: Record<string, { value: string; label: string; type: string }[]> = {
  ORDER: [
    { value: 'total_paise', label: 'Order Total (paise)', type: 'number' },
    { value: 'channel', label: 'Channel', type: 'string' },
    { value: 'payment_method', label: 'Payment Method', type: 'string' },
    { value: 'customer_tier', label: 'Customer Tier', type: 'string' },
    { value: 'risk_score', label: 'Risk Score', type: 'number' },
    { value: 'item_count', label: 'Item Count', type: 'number' },
    { value: 'state', label: 'Delivery State', type: 'string' },
  ],
  STOCK: [
    { value: 'sku', label: 'SKU', type: 'string' },
    { value: 'warehouse', label: 'Warehouse', type: 'string' },
    { value: 'quantity', label: 'Quantity', type: 'number' },
  ],
  CUSTOMER: [
    { value: 'email', label: 'Email', type: 'string' },
    { value: 'city', label: 'City', type: 'string' },
    { value: 'customer_tier', label: 'Tier', type: 'string' },
  ],
  DEFAULT: [
    { value: 'total_paise', label: 'Order Total (paise)', type: 'number' },
    { value: 'channel', label: 'Channel', type: 'string' },
    { value: 'payment_method', label: 'Payment Method', type: 'string' },
    { value: 'customer_tier', label: 'Customer Tier', type: 'string' },
    { value: 'risk_score', label: 'Risk Score', type: 'number' },
  ],
};

const OPERATORS = [
  { value: 'equals', label: 'equals' },
  { value: 'not_equals', label: 'not equals' },
  { value: 'greater_than', label: 'greater than' },
  { value: 'less_than', label: 'less than' },
  { value: 'contains', label: 'contains' },
  { value: 'in', label: 'in (comma-separated)' },
];

export const ACTION_TYPES = [
  { value: 'SEND_EMAIL', label: 'Send Email', icon: Mail, category: 'Notification' },
  { value: 'SEND_SMS', label: 'Send SMS', icon: Phone, category: 'Notification' },
  { value: 'SEND_WHATSAPP', label: 'Send WhatsApp', icon: MessageSquare, category: 'Notification' },
  { value: 'TRANSITION_ORDER', label: 'Transition Order Status', icon: ArrowRight, category: 'Order' },
  { value: 'SET_PRIORITY', label: 'Set Priority', icon: AlertCircle, category: 'Order' },
  { value: 'ADD_TAG', label: 'Add Tag', icon: Tag, category: 'Order' },
  { value: 'ASSIGN_TO_USER', label: 'Assign to User', icon: User, category: 'Order' },
  { value: 'CREATE_TASK', label: 'Create Task', icon: CheckSquare, category: 'Task' },
  { value: 'WEBHOOK_CALL', label: 'Webhook Call', icon: Globe, category: 'Integration' },
  { value: 'HOLD_ORDER', label: 'Hold Order', icon: StopCircle, category: 'Order' },
  { value: 'AUTO_CANCEL', label: 'Auto Cancel', icon: X, category: 'Order' },
];

const ORDER_STATUSES = [
  'PENDING', 'CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED',
  'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'RETURNED',
];

// ─── Types ────────────────────────────────────────────────────────────────────

export interface Condition {
  id: string;
  field: string;
  operator: string;
  value: string;
}

export interface ActionConfig {
  // Email/SMS/WhatsApp
  recipient?: string;
  subject?: string;
  body?: string;
  message?: string;
  // Transition
  target_status?: string;
  // Priority
  priority?: string;
  // Tag
  tag?: string;
  // Assign
  user_id?: string;
  // Task
  task_title?: string;
  task_description?: string;
  // Webhook
  url?: string;
  // Other
  [key: string]: any;
}

export interface RuleAction {
  id: string;
  type: string;
  config: ActionConfig;
}

export interface WorkflowRuleForm {
  name: string;
  description: string;
  trigger_event: string;
  conditions: Condition[];
  actions: RuleAction[];
  is_active: boolean;
}

interface RuleBuilderModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (form: WorkflowRuleForm) => Promise<void>;
  initialData?: Partial<WorkflowRuleForm> & { id?: string };
  saving?: boolean;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getFieldsForTrigger(trigger: string) {
  if (trigger.startsWith('ORDER') || trigger === 'HIGH_RISK_ORDER_DETECTED' || trigger === 'NDR_CREATED' || trigger === 'SLA_BREACH_WARNING' || trigger === 'INVOICE_OVERDUE') {
    return CONDITION_FIELDS.ORDER;
  }
  if (trigger.startsWith('STOCK')) return CONDITION_FIELDS.STOCK;
  if (trigger.startsWith('CUSTOMER')) return CONDITION_FIELDS.CUSTOMER;
  if (trigger.startsWith('RETURN')) return CONDITION_FIELDS.ORDER;
  return CONDITION_FIELDS.DEFAULT;
}

const newCondition = (): Condition => ({
  id: crypto.randomUUID(),
  field: '',
  operator: 'equals',
  value: '',
});

const newAction = (): RuleAction => ({
  id: crypto.randomUUID(),
  type: '',
  config: {},
});

// ─── Shared styles ────────────────────────────────────────────────────────────

const inp: React.CSSProperties = {
  width: '100%', padding: '8px 12px', borderRadius: '6px',
  border: '1px solid var(--card-border)', fontSize: '13px',
  background: 'var(--card-bg)', fontFamily: 'var(--font)',
  color: 'var(--text-primary)', boxSizing: 'border-box',
};

const labelSt: React.CSSProperties = {
  display: 'block', fontSize: '11px', fontWeight: 700,
  textTransform: 'uppercase', letterSpacing: '0.06em',
  color: 'var(--text-muted)', marginBottom: '6px',
};

const sectionCard: React.CSSProperties = {
  background: 'var(--card-bg)', border: '1px solid var(--card-border)',
  borderRadius: '10px', padding: '20px',
};

// ─── Action Config Fields ─────────────────────────────────────────────────────

function ActionConfigFields({ action, onChange }: {
  action: RuleAction;
  onChange: (key: string, value: string) => void;
}) {
  const set = (key: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    onChange(key, e.target.value);

  switch (action.type) {
    case 'SEND_EMAIL':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div>
            <label style={labelSt}>To (email or {'{{customer.email}}'})</label>
            <input value={action.config.recipient || ''} onChange={set('recipient')} style={inp} placeholder="e.g. {{customer.email}}" />
          </div>
          <div>
            <label style={labelSt}>Subject</label>
            <input value={action.config.subject || ''} onChange={set('subject')} style={inp} placeholder="Email subject" />
          </div>
          <div>
            <label style={labelSt}>Body</label>
            <textarea value={action.config.body || ''} onChange={set('body')} rows={3}
              style={{ ...inp, resize: 'vertical' }} placeholder="Email body. Use {{order_number}}, {{customer_name}}, etc." />
          </div>
        </div>
      );

    case 'SEND_SMS':
    case 'SEND_WHATSAPP':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div>
            <label style={labelSt}>To (phone or {'{{customer.phone}}'})</label>
            <input value={action.config.recipient || ''} onChange={set('recipient')} style={inp} placeholder="e.g. {{customer.phone}}" />
          </div>
          <div>
            <label style={labelSt}>Message</label>
            <textarea value={action.config.message || ''} onChange={set('message')} rows={3}
              style={{ ...inp, resize: 'vertical' }} placeholder="Message text" />
          </div>
        </div>
      );

    case 'TRANSITION_ORDER':
      return (
        <div>
          <label style={labelSt}>Target Status</label>
          <select value={action.config.target_status || ''} onChange={set('target_status')} style={inp}>
            <option value="">Select status...</option>
            {ORDER_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      );

    case 'SET_PRIORITY':
      return (
        <div>
          <label style={labelSt}>Priority Level</label>
          <select value={action.config.priority || ''} onChange={set('priority')} style={inp}>
            <option value="">Select priority...</option>
            <option value="LOW">Low</option>
            <option value="NORMAL">Normal</option>
            <option value="HIGH">High</option>
            <option value="URGENT">Urgent</option>
          </select>
        </div>
      );

    case 'ADD_TAG':
      return (
        <div>
          <label style={labelSt}>Tag</label>
          <input value={action.config.tag || ''} onChange={set('tag')} style={inp} placeholder="e.g. vip-order" />
        </div>
      );

    case 'ASSIGN_TO_USER':
      return (
        <div>
          <label style={labelSt}>User ID</label>
          <input value={action.config.user_id || ''} onChange={set('user_id')} style={inp} placeholder="User ID or {{user.current}}" />
        </div>
      );

    case 'CREATE_TASK':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div>
            <label style={labelSt}>Task Title</label>
            <input value={action.config.task_title || ''} onChange={set('task_title')} style={inp} placeholder="Task title" />
          </div>
          <div>
            <label style={labelSt}>Description</label>
            <textarea value={action.config.task_description || ''} onChange={set('task_description')} rows={2}
              style={{ ...inp, resize: 'vertical' }} placeholder="Task description" />
          </div>
        </div>
      );

    case 'WEBHOOK_CALL':
      return (
        <div>
          <label style={labelSt}>Webhook URL</label>
          <input value={action.config.url || ''} onChange={set('url')} style={inp} placeholder="https://your-server.com/webhook" />
        </div>
      );

    default:
      return null;
  }
}

// ─── Main Modal ───────────────────────────────────────────────────────────────

export default function RuleBuilderModal({ open, onClose, onSave, initialData, saving }: RuleBuilderModalProps) {
  const isEdit = Boolean(initialData?.id);

  const emptyForm = (): WorkflowRuleForm => ({
    name: '',
    description: '',
    trigger_event: '',
    conditions: [],
    actions: [newAction()],
    is_active: true,
  });

  const [form, setForm] = useState<WorkflowRuleForm>(emptyForm);

  useEffect(() => {
    if (open) {
      if (initialData) {
        setForm({
          name: initialData.name || '',
          description: initialData.description || '',
          trigger_event: initialData.trigger_event || '',
          conditions: (initialData.conditions || []).map((c: any) => ({
            id: c.id || crypto.randomUUID(),
            field: c.field || '',
            operator: c.operator || 'equals',
            value: c.value || '',
          })),
          actions: (initialData.actions || [newAction()]).map((a: any) => ({
            id: a.id || crypto.randomUUID(),
            type: a.type || '',
            config: a.config || {},
          })),
          is_active: initialData.is_active !== undefined ? initialData.is_active : true,
        });
      } else {
        setForm(emptyForm());
      }
    }
  }, [open, initialData]);

  if (!open) return null;

  const fields = getFieldsForTrigger(form.trigger_event);

  const addCondition = () =>
    setForm(f => ({ ...f, conditions: [...f.conditions, newCondition()] }));

  const removeCondition = (id: string) =>
    setForm(f => ({ ...f, conditions: f.conditions.filter(c => c.id !== id) }));

  const updateCondition = (id: string, key: keyof Condition, value: string) =>
    setForm(f => ({
      ...f,
      conditions: f.conditions.map(c => c.id === id ? { ...c, [key]: value } : c),
    }));

  const addAction = () =>
    setForm(f => ({ ...f, actions: [...f.actions, newAction()] }));

  const removeAction = (id: string) =>
    setForm(f => ({ ...f, actions: f.actions.filter(a => a.id !== id) }));

  const updateAction = (id: string, type: string) =>
    setForm(f => ({
      ...f,
      actions: f.actions.map(a => a.id === id ? { ...a, type, config: {} } : a),
    }));

  const updateActionConfig = (id: string, key: string, value: string) =>
    setForm(f => ({
      ...f,
      actions: f.actions.map(a => a.id === id ? { ...a, config: { ...a.config, [key]: value } } : a),
    }));

  const handleSubmit = () => onSave(form);

  const canSave = form.name.trim() && form.trigger_event;

  const triggerGroups = ['Orders', 'Returns', 'Inventory', 'Customers', 'Finance', 'Risk', 'Logistics', 'SLA'];

  return (
    <div
      style={{
        position: 'fixed', inset: 0, background: 'rgba(15,10,30,0.28)',
        backdropFilter: 'blur(3px)', WebkitBackdropFilter: 'blur(3px)',
        zIndex: 9000, display: 'flex', alignItems: 'center',
        justifyContent: 'center', padding: '24px 16px',
      }}
      onClick={(e) => { if (e.target === e.currentTarget && !saving) onClose(); }}
    >
      <div
        style={{
          background: 'var(--cream)', borderRadius: '14px', width: '100%',
          maxWidth: '860px', maxHeight: 'calc(100vh - 48px)',
          boxShadow: '0 24px 64px rgba(0,0,0,0.18)',
          display: 'flex', flexDirection: 'column', gap: 0,
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '20px 24px', borderBottom: '1px solid var(--card-border)',
          background: 'var(--card-bg)', borderRadius: '14px 14px 0 0',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{
              width: '36px', height: '36px', borderRadius: '10px',
              background: 'rgba(124, 58, 237, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}>
              <Zap size={18} style={{ color: 'var(--purple)' }} />
            </div>
            <div>
              <h2 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>
                {isEdit ? 'Edit Workflow Rule' : 'Create Workflow Rule'}
              </h2>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: 0, marginTop: '2px' }}>
                Define trigger, conditions, and action
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={saving}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: '4px' }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Modal Body */}
        <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px', overflowY: 'auto', flex: 1 }}>

          {/* Rule Name + Description */}
          <div style={sectionCard}>
            <h3 style={{ fontSize: '13px', fontWeight: 700, marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Activity size={15} style={{ color: 'var(--purple)' }} /> Rule Details
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <div>
                <label style={labelSt}>Rule Name *</label>
                <input
                  value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  style={inp}
                  placeholder="e.g. Notify on High-Risk Order"
                />
              </div>
              <div>
                <label style={labelSt}>Description</label>
                <input
                  value={form.description}
                  onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                  style={inp}
                  placeholder="Optional description"
                />
              </div>
            </div>
          </div>

          {/* Section 1: Trigger */}
          <div style={sectionCard}>
            <h3 style={{ fontSize: '13px', fontWeight: 700, marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{
                width: '20px', height: '20px', borderRadius: '50%', background: 'var(--grad-sun-veggie)',
                color: '#fff', fontSize: '11px', fontWeight: 700, display: 'inline-flex',
                alignItems: 'center', justifyContent: 'center', flexShrink: 0
              }}>1</span>
              Trigger Event
            </h3>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
              Select the event that starts this rule.
            </p>
            <div>
              <label style={labelSt}>When this happens... *</label>
              <select
                value={form.trigger_event}
                onChange={e => setForm(f => ({ ...f, trigger_event: e.target.value }))}
                style={inp}
              >
                <option value="">Select a trigger event...</option>
                {triggerGroups.map(group => {
                  const items = TRIGGER_EVENTS.filter(t => t.category === group);
                  if (items.length === 0) return null;
                  return (
                    <optgroup key={group} label={group}>
                      {items.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </optgroup>
                  );
                })}
              </select>
            </div>
          </div>

          {/* Section 2: Conditions */}
          <div style={sectionCard}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
              <h3 style={{ fontSize: '13px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}>
                <span style={{
                  width: '20px', height: '20px', borderRadius: '50%', background: 'var(--grad-sun-veggie)',
                  color: '#fff', fontSize: '11px', fontWeight: 700, display: 'inline-flex',
                  alignItems: 'center', justifyContent: 'center', flexShrink: 0
                }}>2</span>
                Conditions <span style={{ fontSize: '11px', fontWeight: 400, color: 'var(--text-muted)' }}>(optional)</span>
              </h3>
              <button
                onClick={addCondition}
                style={{
                  display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px',
                  background: 'var(--card-bg)', border: '1px solid var(--card-border)',
                  borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer',
                  color: 'var(--text-secondary)',
                }}
              >
                <Plus size={12} /> Add Condition
              </button>
            </div>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
              All conditions must match (AND logic). Leave empty to trigger on every event.
            </p>

            {form.conditions.length === 0 ? (
              <div style={{
                padding: '16px', textAlign: 'center', borderRadius: '8px',
                border: '1px dashed var(--card-border)', color: 'var(--text-muted)', fontSize: '13px',
              }}>
                No conditions — rule triggers on every {form.trigger_event ? TRIGGER_EVENTS.find(t => t.value === form.trigger_event)?.label : 'event'}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {form.conditions.map((cond, idx) => (
                  <div key={cond.id} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {idx > 0 && (
                      <span style={{
                        fontSize: '10px', fontWeight: 700, padding: '3px 8px',
                        background: 'rgba(124, 58, 237, 0.1)', color: 'var(--purple)',
                        borderRadius: '4px', flexShrink: 0
                      }}>AND</span>
                    )}
                    {idx === 0 && (
                      <span style={{
                        fontSize: '10px', fontWeight: 700, padding: '3px 8px',
                        background: 'var(--cream2)', color: 'var(--text-muted)',
                        borderRadius: '4px', flexShrink: 0
                      }}>IF</span>
                    )}
                    <select
                      value={cond.field}
                      onChange={e => updateCondition(cond.id, 'field', e.target.value)}
                      style={{ ...inp, flex: 2 }}
                    >
                      <option value="">Select field...</option>
                      {fields.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
                    </select>
                    <select
                      value={cond.operator}
                      onChange={e => updateCondition(cond.id, 'operator', e.target.value)}
                      style={{ ...inp, flex: 1.5 }}
                    >
                      {OPERATORS.map(op => <option key={op.value} value={op.value}>{op.label}</option>)}
                    </select>
                    <input
                      value={cond.value}
                      onChange={e => updateCondition(cond.id, 'value', e.target.value)}
                      style={{ ...inp, flex: 2 }}
                      placeholder="Value"
                    />
                    <button
                      onClick={() => removeCondition(cond.id)}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--red)', padding: '4px', flexShrink: 0 }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Section 3: Action */}
          <div style={sectionCard}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
              <h3 style={{ fontSize: '13px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}>
                <span style={{
                  width: '20px', height: '20px', borderRadius: '50%', background: 'var(--grad-sun-veggie)',
                  color: '#fff', fontSize: '11px', fontWeight: 700, display: 'inline-flex',
                  alignItems: 'center', justifyContent: 'center', flexShrink: 0
                }}>3</span>
                Action
              </h3>
              <button
                onClick={addAction}
                style={{
                  display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px',
                  background: 'var(--card-bg)', border: '1px solid var(--card-border)',
                  borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer',
                  color: 'var(--text-secondary)',
                }}
              >
                <Plus size={12} /> Add Action
              </button>
            </div>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
              What should happen when this rule fires?
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {form.actions.map((action, idx) => {
                const actionDef = ACTION_TYPES.find(a => a.value === action.type);
                const ActionIcon = actionDef?.icon || Zap;
                const actionGroups = ['Notification', 'Order', 'Task', 'Integration'];

                return (
                  <div key={action.id} style={{
                    border: '1px solid var(--card-border)', borderRadius: '10px',
                    background: 'var(--card-bg)', overflow: 'hidden',
                  }}>
                    <div style={{
                      display: 'flex', alignItems: 'center', gap: '10px',
                      padding: '12px 16px', borderBottom: action.type ? '1px solid var(--card-border)' : 'none',
                      background: 'var(--cream2)',
                    }}>
                      <span style={{
                        width: '24px', height: '24px', borderRadius: '50%',
                        background: action.type ? 'var(--purple)' : 'var(--text-muted)',
                        color: '#fff', fontSize: '11px', fontWeight: 700,
                        display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
                      }}>
                        {idx + 1}
                      </span>
                      {action.type && (
                        <ActionIcon size={15} style={{ color: 'var(--purple)', flexShrink: 0 }} />
                      )}
                      <select
                        value={action.type}
                        onChange={e => updateAction(action.id, e.target.value)}
                        style={{ ...inp, flex: 1 }}
                      >
                        <option value="">Select action...</option>
                        {actionGroups.map(group => {
                          const items = ACTION_TYPES.filter(a => a.category === group);
                          return (
                            <optgroup key={group} label={group}>
                              {items.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
                            </optgroup>
                          );
                        })}
                      </select>
                      {form.actions.length > 1 && (
                        <button
                          onClick={() => removeAction(action.id)}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--red)', padding: '4px', flexShrink: 0 }}
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                    {action.type && (
                      <div style={{ padding: '14px 16px' }}>
                        <ActionConfigFields
                          action={action}
                          onChange={(key, val) => updateActionConfig(action.id, key, val)}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '16px 24px', borderTop: '1px solid var(--card-border)',
          background: 'var(--card-bg)', borderRadius: '0 0 14px 14px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              onClick={() => setForm(f => ({ ...f, is_active: !f.is_active }))}
              style={{
                width: '40px', height: '22px', borderRadius: '11px', padding: '2px',
                background: form.is_active ? 'var(--green)' : 'var(--text-muted)',
                border: 'none', cursor: 'pointer', transition: 'background 0.2s', flexShrink: 0,
              }}
            >
              <div style={{
                width: '18px', height: '18px', borderRadius: '50%', background: '#fff',
                transform: form.is_active ? 'translateX(18px)' : 'translateX(0)', transition: 'transform 0.2s',
              }} />
            </button>
            <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
              Rule is {form.is_active ? 'active' : 'inactive'}
            </span>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={onClose}
              disabled={saving}
              style={{
                padding: '10px 20px', background: 'var(--cream)', border: '1px solid var(--card-border)',
                borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
              }}
            >
              Cancel
            </button>
            <button
              onClick={handleSubmit}
              disabled={!canSave || saving}
              style={{
                padding: '10px 20px', background: 'var(--grad-sun-veggie)', color: '#fff', border: 'none',
                borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
                display: 'flex', alignItems: 'center', gap: '8px',
                opacity: canSave ? 1 : 0.5,
              }}
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              {isEdit ? 'Save Changes' : 'Create Rule'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
