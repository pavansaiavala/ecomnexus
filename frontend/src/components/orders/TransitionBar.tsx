import { useState, useEffect, useCallback } from 'react';
import { Loader2, GitBranch, AlertCircle, CheckCircle2 } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import type { Order, OrderStatus } from '../../types';

// ── Legacy fallback map ─────────────────────────────────────────────────────

const VALID_TRANSITIONS: Partial<Record<OrderStatus, OrderStatus[]>> = {
  PENDING_PAYMENT: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED:       ['PROCESSING', 'CANCELLED', 'ON_HOLD'],
  PROCESSING:      ['PACKED', 'CANCELLED', 'ON_HOLD'],
  PACKED:          ['IN_LOGISTICS', 'SHIPPED', 'CANCELLED'],
  IN_LOGISTICS:    ['SHIPPED'],
  SHIPPED:         ['OUT_FOR_DELIVERY'],
  OUT_FOR_DELIVERY:['DELIVERED', 'RTO_INITIATED'],
  ON_HOLD:         ['CONFIRMED', 'CANCELLED'],
  UNDER_REVIEW:    ['CONFIRMED', 'CANCELLED'],
  RTO_INITIATED:   ['RTO_IN_TRANSIT'],
  RTO_IN_TRANSIT:  ['RTO_DELIVERED'],
};

// ── Types ───────────────────────────────────────────────────────────────────

interface ValidTransition {
  id: string;
  to_status_code: string;
  to_status_label: string;
  to_status_color: string;
  label: string;
  role_required: string;
  requires_note: boolean;
  requires_reason: boolean;
  reason_choices: string[];
  trigger_workflow_event: string;
}

interface FlowOrderFields {
  flow_definition_id?: string | null;
  flow_status_code?: string;
  flow_status_label?: string;
}

interface TransitionBarProps {
  order: Order & FlowOrderFields;
  onUpdate: (updated: Order) => void;
  compact?: boolean;
}

interface ModalState {
  transition: ValidTransition;
  note: string;
  reason: string;
}

// ── Main component ──────────────────────────────────────────────────────────

export default function TransitionBar({ order, onUpdate, compact = false }: TransitionBarProps) {
  const { hasRole } = useAuth();
  const { success, error: showError } = useToast();

  const [flowTransitions, setFlowTransitions] = useState<ValidTransition[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [transitioning, setTransitioning] = useState<string | null>(null);
  const [modalState, setModalState] = useState<ModalState | null>(null);
  const [flowName, setFlowName] = useState<string>('');

  const fetchTransitions = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.flows.getValidTransitionsForOrder(String(order.id)) as any;
      setFlowTransitions(data.transitions ?? []);
      if (data.flow_name) setFlowName(data.flow_name);
    } catch {
      // API failed — fall back to legacy
      setFlowTransitions(null);
    } finally {
      setLoading(false);
    }
  }, [order.id]);

  useEffect(() => {
    fetchTransitions();
  }, [fetchTransitions, order.status, (order as FlowOrderFields).flow_status_code]);

  // ── Execute a flow transition ──────────────────────────────────────────────

  const executeFlowTransition = async (t: ValidTransition, note = '', _reason = '') => {
    setTransitioning(t.id);
    try {
      const updated = await api.orders.transitionFlow(String(order.id), t.to_status_code, note);
      onUpdate(updated as Order);
      success(`Order moved to ${t.to_status_label}`);
      setModalState(null);
    } catch (err: any) {
      showError(err?.response?.data?.error?.message ?? 'Transition failed');
    } finally {
      setTransitioning(null);
    }
  };

  // ── Execute a legacy transition ────────────────────────────────────────────

  const executeLegacyTransition = async (toStatus: OrderStatus) => {
    setTransitioning(toStatus);
    try {
      const updated = await api.orders.transition(String(order.id), toStatus);
      onUpdate(updated as Order);
      success(`Status updated to ${toStatus.replace(/_/g, ' ')}`);
    } catch (err: any) {
      showError(err?.response?.data?.error?.message ?? 'Transition failed');
    } finally {
      setTransitioning(null);
    }
  };

  const handleFlowClick = (t: ValidTransition) => {
    if (t.requires_note || t.requires_reason) {
      setModalState({ transition: t, note: '', reason: t.reason_choices[0] ?? '' });
    } else {
      executeFlowTransition(t);
    }
  };

  // ── Loading state ──────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div style={{
        display: 'flex', alignItems: 'center', gap: '8px',
        padding: compact ? '8px 12px' : '12px 16px',
        background: 'var(--card-bg)', borderRadius: 'var(--radius-sm)',
        border: '1px solid var(--card-border)',
      }}>
        <Loader2 size={14} className="animate-spin" style={{ color: 'var(--purple)' }} />
        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Loading transitions...</span>
      </div>
    );
  }

  // ── Flow-based path ────────────────────────────────────────────────────────

  const orderWithFlow = order as FlowOrderFields & Order;

  if (orderWithFlow.flow_definition_id && flowTransitions !== null) {
    const currentLabel = orderWithFlow.flow_status_label || orderWithFlow.flow_status_code || order.status;

    if (flowTransitions.length === 0) {
      return (
        <div style={{
          display: 'flex', alignItems: 'center', gap: '8px',
          padding: '12px 16px', background: 'var(--cream2)',
          borderRadius: 'var(--radius-sm)', border: '1px solid var(--cream3)',
        }}>
          <CheckCircle2 size={14} style={{ color: 'var(--green)' }} />
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            No further transitions from {currentLabel}
          </span>
        </div>
      );
    }

    return (
      <>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {/* Flow name badge */}
          {flowName && (
            <div style={{
              display: 'flex', alignItems: 'center', gap: '6px',
              padding: '5px 10px', background: 'rgba(200,64,10,0.06)',
              borderRadius: '6px', fontSize: '11px', color: 'var(--text-secondary)',
            }}>
              <GitBranch size={11} style={{ color: 'var(--purple)' }} />
              <span style={{ fontWeight: 600 }}>{flowName}</span>
            </div>
          )}

          {/* Transition buttons */}
          <div style={{
            display: 'flex', gap: '8px', flexWrap: 'wrap',
            padding: compact ? '8px' : '12px',
            background: 'var(--card-bg)', borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--card-border)',
          }}>
            {flowTransitions.map(t => {
              const canExecute = !t.role_required || hasRole(t.role_required);
              const isRunning = transitioning === t.id;
              const bg = t.to_status_color || 'var(--purple)';

              return (
                <button
                  key={t.id}
                  onClick={() => canExecute && !isRunning && handleFlowClick(t)}
                  disabled={!!transitioning || !canExecute}
                  title={!canExecute ? `Requires ${t.role_required} role` : t.label}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '6px',
                    padding: compact ? '8px 14px' : '10px 18px',
                    background: canExecute ? bg : 'var(--cream2)',
                    color: canExecute ? '#fff' : 'var(--text-muted)',
                    border: 'none', borderRadius: '8px',
                    fontSize: '12px', fontWeight: 600,
                    cursor: (transitioning || !canExecute) ? 'not-allowed' : 'pointer',
                    opacity: (transitioning && !isRunning) || !canExecute ? 0.6 : 1,
                    transition: 'opacity 0.15s ease',
                  }}
                >
                  {isRunning && <Loader2 size={12} className="animate-spin" />}
                  {t.label}
                  <span style={{ fontSize: '10px', opacity: 0.85 }}>→ {t.to_status_label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Note / Reason confirmation modal */}
        {modalState && (
          <TransitionConfirmModal
            transition={modalState.transition}
            onConfirm={(note, reason) => executeFlowTransition(modalState.transition, note, reason)}
            onCancel={() => setModalState(null)}
            submitting={transitioning === modalState.transition.id}
          />
        )}
      </>
    );
  }

  // ── Legacy path ────────────────────────────────────────────────────────────

  const legacyTargets = VALID_TRANSITIONS[order.status as OrderStatus] ?? [];

  if (legacyTargets.length === 0) {
    return (
      <div style={{
        display: 'flex', alignItems: 'center', gap: '8px',
        padding: '12px 16px', background: 'var(--cream2)',
        borderRadius: 'var(--radius-sm)', border: '1px solid var(--cream3)',
      }}>
        <AlertCircle size={14} style={{ color: 'var(--text-muted)' }} />
        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
          No further actions available for this order
        </span>
      </div>
    );
  }

  return (
    <div style={{
      display: 'flex', gap: '8px', flexWrap: 'wrap',
      padding: compact ? '8px' : '12px',
      background: 'var(--card-bg)', borderRadius: 'var(--radius-sm)',
      border: '1px solid var(--card-border)',
    }}>
      {legacyTargets.map(target => {
        const isRunning = transitioning === target;
        return (
          <button
            key={target}
            onClick={() => !transitioning && executeLegacyTransition(target)}
            disabled={!!transitioning}
            style={{
              display: 'flex', alignItems: 'center', gap: '6px',
              padding: compact ? '8px 14px' : '10px 18px',
              background: 'rgba(200,64,10,0.1)', color: 'var(--purple)',
              border: '1px solid rgba(200,64,10,0.3)', borderRadius: '8px',
              fontSize: '12px', fontWeight: 600,
              cursor: transitioning ? 'not-allowed' : 'pointer',
              opacity: transitioning && !isRunning ? 0.6 : 1,
            }}
          >
            {isRunning && <Loader2 size={12} className="animate-spin" />}
            {target.replace(/_/g, ' ')}
          </button>
        );
      })}
    </div>
  );
}

// ── Confirmation modal ──────────────────────────────────────────────────────

function TransitionConfirmModal({
  transition,
  onConfirm,
  onCancel,
  submitting,
}: {
  transition: ValidTransition;
  onConfirm: (note: string, reason: string) => void;
  onCancel: () => void;
  submitting: boolean;
}) {
  const [note, setNote] = useState('');
  const [reason, setReason] = useState(transition.reason_choices[0] ?? '');

  const canSubmit =
    (!transition.requires_note || note.trim().length > 0) &&
    (!transition.requires_reason || reason.length > 0);

  return (
    <>
      <div
        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 70 }}
        onClick={onCancel}
      />
      <div style={{
        position: 'fixed', top: '100px', left: '50%', transform: 'translateX(-50%)',
        width: '480px', maxWidth: 'calc(100vw - 40px)',
        background: 'var(--bg)', borderRadius: '12px',
        padding: '24px', zIndex: 71, boxShadow: '0 20px 60px rgba(0,0,0,0.25)',
      }}>
        <h3 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '4px' }}>
          {transition.label}
        </h3>
        <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
          Moving order to <strong>{transition.to_status_label}</strong>
        </p>

        {transition.requires_reason && (
          <div style={{ marginBottom: '12px' }}>
            <label style={{
              fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)',
              textTransform: 'uppercase', display: 'block', marginBottom: '4px',
            }}>
              Reason <span style={{ color: 'var(--red)' }}>*</span>
            </label>
            <select
              value={reason}
              onChange={e => setReason(e.target.value)}
              style={{
                width: '100%', padding: '9px 12px',
                border: '1px solid var(--cream3)', borderRadius: '6px',
                fontSize: '13px', outline: 'none', background: 'var(--bg)',
              }}
            >
              <option value="">Select a reason...</option>
              {transition.reason_choices.map(r => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
        )}

        {transition.requires_note && (
          <div style={{ marginBottom: '12px' }}>
            <label style={{
              fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)',
              textTransform: 'uppercase', display: 'block', marginBottom: '4px',
            }}>
              Note <span style={{ color: 'var(--red)' }}>*</span>
            </label>
            <textarea
              value={note}
              onChange={e => setNote(e.target.value)}
              placeholder="Add a note for the audit log..."
              rows={3}
              style={{
                width: '100%', padding: '9px 12px',
                border: '1px solid var(--cream3)', borderRadius: '6px',
                fontSize: '13px', outline: 'none', fontFamily: 'var(--font)',
                resize: 'vertical', boxSizing: 'border-box',
              }}
            />
          </div>
        )}

        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '4px' }}>
          <button
            onClick={onCancel}
            disabled={submitting}
            style={{
              padding: '9px 16px', background: 'var(--bg)',
              border: '1px solid var(--cream3)', borderRadius: '6px',
              fontSize: '13px', fontWeight: 600, cursor: 'pointer',
            }}
          >
            Cancel
          </button>
          <button
            onClick={() => onConfirm(note, reason)}
            disabled={!canSubmit || submitting}
            style={{
              padding: '9px 18px', background: 'var(--purple)', color: '#fff',
              border: 'none', borderRadius: '6px',
              fontSize: '13px', fontWeight: 600,
              cursor: canSubmit && !submitting ? 'pointer' : 'not-allowed',
              opacity: canSubmit && !submitting ? 1 : 0.6,
              display: 'flex', alignItems: 'center', gap: '6px',
            }}
          >
            {submitting && <Loader2 size={12} className="animate-spin" />}
            Confirm
          </button>
        </div>
      </div>
    </>
  );
}
