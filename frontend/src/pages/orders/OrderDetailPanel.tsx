import { useState, useEffect, useCallback } from 'react';
import { Loader2, X, Clock, User, Package, MapPin, CreditCard, FileText, Tag, Sparkles, Shield, GitBranch, ChevronDown } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';
import type { Order, OrderStatus } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import TransitionBar from '../../components/orders/TransitionBar';
import { OrderRiskBadge } from '../../components/ui/AIBadge';
import SLABadge from '../../components/ui/SLABadge';
import CreateShipmentModal from './CreateShipmentModal';

interface OrderDetailPanelProps {
  order: Order;
  onClose: () => void;
  onUpdate: (updated: Order) => void;
}

// Channel badge colours
const CHANNEL_COLORS: Record<string, { bg: string; color: string }> = {
  AMAZON:   { bg: 'rgba(245,158,11,0.12)',  color: 'var(--amber)' },
  SHOPIFY:  { bg: 'rgba(34,197,94,0.12)',   color: 'var(--green)' },
  FLIPKART: { bg: 'rgba(20,184,166,0.12)',  color: 'var(--teal)' },
  WEBSITE:  { bg: 'rgba(59,130,246,0.12)',  color: 'var(--blue)' },
  MANUAL:   { bg: 'rgba(148,163,184,0.15)', color: 'var(--text-muted)' },
};

// Status badge colours (reuse Orders.tsx palette)
const STATUS_COLORS: Record<string, { bg: string; color: string }> = {
  PENDING:          { bg: 'rgba(245,158,11,0.1)',  color: 'var(--amber)' },
  PENDING_PAYMENT:  { bg: 'rgba(245,158,11,0.1)',  color: 'var(--amber)' },
  CONFIRMED:        { bg: 'rgba(59,130,246,0.1)',  color: 'var(--blue)' },
  PROCESSING:       { bg: 'rgba(200,64,10,0.08)',  color: 'var(--purple)' },
  PACKED:           { bg: 'rgba(20,184,166,0.1)',  color: 'var(--teal)' },
  READY_FOR_PICKUP: { bg: 'rgba(20,184,166,0.1)',  color: 'var(--teal)' },
  IN_LOGISTICS:     { bg: 'rgba(59,130,246,0.1)',  color: 'var(--blue)' },
  SHIPPED:          { bg: 'rgba(59,130,246,0.1)',  color: 'var(--blue)' },
  OUT_FOR_DELIVERY: { bg: 'rgba(200,64,10,0.08)',  color: 'var(--purple)' },
  DELIVERED:        { bg: 'rgba(34,197,94,0.1)',   color: 'var(--green)' },
  CANCELLED:        { bg: 'rgba(239,68,68,0.1)',   color: 'var(--red)' },
  RTO_INITIATED:    { bg: 'rgba(239,68,68,0.1)',   color: 'var(--red)' },
  RTO_DELIVERED:    { bg: 'rgba(239,68,68,0.1)',   color: 'var(--red)' },
  UNDER_REVIEW:     { bg: 'rgba(245,158,11,0.1)',  color: 'var(--amber)' },
  ON_HOLD:          { bg: 'var(--cream2)',           color: 'var(--text-muted)' },
};

// Priority colors
const PRIORITY_COLORS: Record<string, { bg: string; color: string; border: string }> = {
  LOW:    { bg: 'rgba(148,163,184,0.1)', color: 'var(--text-muted)', border: 'rgba(148,163,184,0.3)' },
  NORMAL: { bg: 'rgba(59,130,246,0.1)',  color: 'var(--blue)',       border: 'rgba(59,130,246,0.3)' },
  HIGH:   { bg: 'rgba(245,158,11,0.1)',  color: 'var(--amber)',      border: 'rgba(245,158,11,0.3)' },
  URGENT: { bg: 'rgba(239,68,68,0.1)',   color: 'var(--red)',        border: 'rgba(239,68,68,0.3)' },
};



const CANCEL_REASONS = [
  { value: 'CUSTOMER_REQUEST', label: 'Customer Request' },
  { value: 'OUT_OF_STOCK',     label: 'Out of Stock' },
  { value: 'FRAUD',            label: 'Fraud' },
  { value: 'DUPLICATE',        label: 'Duplicate Order' },
  { value: 'OTHER',            label: 'Other' },
];

const TIMELINE_STEPS: OrderStatus[] = [
  'CONFIRMED', 'PROCESSING', 'PACKED', 'IN_LOGISTICS',
  'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED',
];

const sectionLabel: React.CSSProperties = {
  fontSize: '11px', fontWeight: 700, textTransform: 'uppercase',
  letterSpacing: '0.06em', color: 'var(--text-muted)', marginBottom: '10px',
};

interface OrderNote {
  id?: string;
  text?: string;
  note?: string;
  content?: string;
  pinned?: boolean;
  is_pinned?: boolean;
  created_at?: string;
  author?: string;
  created_by?: string;
}

// ── AI Risk Panel ─────────────────────────────────────────────────────────────
function AIRiskPanel({ order, onUpdate }: { order: Order; onUpdate: (o: Order) => void }) {
  const [markingReviewed, setMarkingReviewed] = useState(false);
  const { success, error: toastError } = useToast();

  const riskScore = (order as any).ai_risk_score ?? (order as any).risk_score ?? 0;
  const riskReason = (order as any).ai_risk_reason ?? (order as any).risk_reason;
  const riskFactors: string[] = (order as any).risk_factors ?? [];
  const isReviewed = !!(order as any).risk_reviewed_at;

  const riskColor = riskScore >= 80 ? '#ef4444' : riskScore >= 50 ? '#eab308' : '#22c55e';

  const handleMarkReviewed = async () => {
    setMarkingReviewed(true);
    try {
      await api.post(`/orders/${order.id}/mark-risk-reviewed/`);
      onUpdate({ ...order, risk_reviewed_at: new Date().toISOString() } as any);
      success('Marked as reviewed');
    } catch {
      toastError('Failed to mark as reviewed');
    } finally {
      setMarkingReviewed(false);
    }
  };

  return (
    <div style={{
      padding: '14px',
      background: 'linear-gradient(135deg, rgba(99,102,241,0.04), rgba(99,102,241,0.06))',
      border: '1px solid rgba(99,102,241,0.18)',
      borderRadius: '10px',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
        <span style={{ fontSize: '14px' }}>✨</span>
        <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--ai, #6366F1)' }}>Zeron Risk Analysis</span>
        {isReviewed && (
          <span style={{ fontSize: '10px', padding: '1px 7px', borderRadius: '10px', background: 'rgba(34,197,94,0.1)', color: '#15803d', fontWeight: 700 }}>
            REVIEWED
          </span>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: riskReason ? '10px' : '0' }}>
        <div style={{ fontSize: '22px', fontWeight: 800, color: riskColor }}>{riskScore}</div>
        <div style={{ flex: 1, height: '6px', background: 'var(--cream2)', borderRadius: '3px', overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${riskScore}%`, background: riskColor, borderRadius: '3px' }} />
        </div>
        <OrderRiskBadge riskScore={riskScore} size="sm" />
      </div>

      {riskReason && (
        <div style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: '10px', padding: '8px 10px', background: 'var(--bg)', borderRadius: '6px', border: '1px solid var(--cream3)' }}>
          {riskReason}
        </div>
      )}

      {riskFactors.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginBottom: '10px' }}>
          {riskFactors.map((f: string, i: number) => (
            <span key={i} style={{ fontSize: '10px', padding: '2px 8px', background: 'rgba(239,68,68,0.08)', color: '#b91c1c', borderRadius: '10px', border: '1px solid rgba(239,68,68,0.15)' }}>
              {f}
            </span>
          ))}
        </div>
      )}

      {riskScore >= 50 && !isReviewed && (
        <button
          onClick={handleMarkReviewed}
          disabled={markingReviewed}
          style={{
            padding: '7px 14px', background: 'var(--ai, #6366F1)', color: '#fff',
            border: 'none', borderRadius: '7px', fontSize: '12px', fontWeight: 600,
            cursor: markingReviewed ? 'not-allowed' : 'pointer',
            opacity: markingReviewed ? 0.7 : 1,
            display: 'flex', alignItems: 'center', gap: '5px',
          }}
        >
          {markingReviewed && <Loader2 size={12} className="animate-spin" />}
          ✓ Mark as Reviewed
        </button>
      )}
    </div>
  );
}

export default function OrderDetailPanel({ order, onClose, onUpdate }: OrderDetailPanelProps) {
  const [transitioning, setTransitioning] = useState(false);
  const [showCancel, setShowCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [note, setNote] = useState('');
  const [addingNote, setAddingNote] = useState(false);
  const [loadingNotes, setLoadingNotes] = useState(false);
  const [orderNotes, setOrderNotes] = useState<OrderNote[]>([]);
  // Reassign flow state
  const [showReassign, setShowReassign] = useState(false);
  const [publishedFlows, setPublishedFlows] = useState<any[]>([]);
  const [selectedNewFlow, setSelectedNewFlow] = useState('');
  const [reassigning, setReassigning] = useState(false);
  const { success, error: toastError } = useToast();
  const [showEditAddress, setShowEditAddress] = useState(false);
  const [addressForm, setAddressForm] = useState({
    address_line_1: order.shipping_address?.address_line_1 || '',
    address_line_2: order.shipping_address?.address_line_2 || '',
    city: order.shipping_address?.city || '',
    state: order.shipping_address?.state || '',
    pincode: order.shipping_address?.pincode || '',
    country: order.shipping_address?.country || 'India',
  });
  const [savingAddress, setSavingAddress] = useState(false);
  const [showShipmentModal, setShowShipmentModal] = useState(false);

  const orderWithFlow = order as any;

  // Load published flows when reassign panel opens
  useEffect(() => {
    if (!showReassign) return;
    api.flows.list({ is_active: true }).then((res: any) => {
      setPublishedFlows(res.results ?? []);
    }).catch(() => {});
  }, [showReassign]);

  const handleReassignFlow = useCallback(async () => {
    if (!selectedNewFlow) return;
    if (!confirm('This will reset the order\'s flow status to the new flow\'s initial state. Continue?')) return;
    setReassigning(true);
    try {
      const updated = await api.orders.update(String(order.id), { flow_definition_id: selectedNewFlow });
      onUpdate(updated as Order);
      success('Flow reassigned successfully');
      setShowReassign(false);
      setSelectedNewFlow('');
    } catch (err: any) {
      toastError(err?.response?.data?.error?.message ?? 'Reassign failed');
    } finally {
      setReassigning(false);
    }
  }, [order.id, selectedNewFlow, onUpdate, success, toastError]);


  
  // Use is_cancellable if the API provides it, otherwise derive from status
  const isCancellable = (order as any).is_cancellable !== undefined
    ? Boolean((order as any).is_cancellable)
    : !['DELIVERED', 'CANCELLED', 'RTO_DELIVERED', 'LOST_IN_TRANSIT'].includes(order.status);

  const currentStepIndex = TIMELINE_STEPS.indexOf(order.status as OrderStatus);

  // Fetch notes on mount
  useEffect(() => {
    fetchNotes();
  }, [order.id]);

  const fetchNotes = async () => {
    try {
      setLoadingNotes(true);
      // Fetch fresh order data to get latest notes
      const freshOrder = await api.orders.get(String(order.id));
      const notes: OrderNote[] = (freshOrder as any).order_notes || (freshOrder as any).notes_list || [];
      setOrderNotes(notes);
    } catch (err) {
      console.error('Failed to fetch notes:', err);
    } finally {
      setLoadingNotes(false);
    }
  };

  const handleTransition = async (nextStatus: OrderStatus) => {
    setTransitioning(true);
    try {
      const updated = await api.orders.transition(String(order.id), nextStatus);
      onUpdate(updated as Order);
      success(`Status updated to ${nextStatus.replace(/_/g, ' ')}`);
    } catch (err) { 
      console.error('Transition failed:', err);
      toastError('Transition failed'); 
    } finally { 
      setTransitioning(false); 
    }
  };

  const handleCancel = async () => {
    if (!cancelReason) return;
    setCancelling(true);
    try {
      const updated = await api.orders.cancel(String(order.id), cancelReason);
      onUpdate(updated as Order);
      success('Order cancelled');
      setShowCancel(false);
    } catch (err) { 
      console.error('Cancel failed:', err);
      toastError('Cancel failed'); 
    } finally { 
      setCancelling(false); 
    }
  };

  const handleAddNote = async () => {
    if (!note.trim()) return;
    setAddingNote(true);
    try {
      await api.orders.addNote(String(order.id), note.trim());
      success('Note added');
      setNote('');
      // Refresh notes
      await fetchNotes();
    } catch (err) { 
      console.error('Failed to add note:', err);
      toastError('Failed to add note'); 
    } finally { 
      setAddingNote(false); 
    }
  };

  const handlePriorityChange = async (priority: string) => {
    try {
      const updated = await api.orders.setPriority(String(order.id), priority as 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT');
      onUpdate({ ...order, priority: priority as any } as Order);
      success('Priority updated');
    } catch (err) { 
      console.error('Failed to set priority:', err);
      toastError('Failed to set priority'); 
    }
  };

  const handleSaveAddress = async () => {
    setSavingAddress(true);
    try {
      const updated = await api.orders.update(String(order.id), {
        shipping_address: addressForm,
      });
      onUpdate(updated as Order);
      setShowEditAddress(false);
      success('Shipping address updated');
    } catch {
      toastError('Failed to update address');
    } finally {
      setSavingAddress(false);
    }
  };

  const customer = order.customer as any;
  const address = order.shipping_address as any;

  // Channel badge
  const channelKey = (order.channel || '').toUpperCase();
  const channelCfg = CHANNEL_COLORS[channelKey] || CHANNEL_COLORS.MANUAL;

  // Status badge
  const statusCfg = STATUS_COLORS[order.status] || { bg: 'var(--cream2)', color: 'var(--text-muted)' };

  // Priority config
  const currentPriority = (order as any).priority || 'NORMAL';
  const priorityCfg = PRIORITY_COLORS[currentPriority] || PRIORITY_COLORS.NORMAL;

  return (
    <>
      {/* Backdrop */}
      <div
        style={{ position: 'fixed', inset: 0, background: 'rgba(15,10,30,0.28)', backdropFilter: 'blur(3px)', WebkitBackdropFilter: 'blur(3px)', zIndex: 9000 }}
        onClick={onClose}
      />

      {/* Panel */}
      <div role="dialog" aria-modal={true} style={{
        position: 'fixed', top: 0, right: 0, width: '520px', height: '100vh',
        background: 'var(--bg)', zIndex: 9001, display: 'flex', flexDirection: 'column',
        boxShadow: '-4px 0 32px rgba(0,0,0,0.12)',
        animation: 'slide-in-right 0.25s ease-out',
      }}>
        {/* ── Header ── */}
        <div style={{
          padding: '18px 20px', borderBottom: '1px solid rgba(0,0,0,0.07)',
          display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexShrink: 0,
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' }}>
              <span style={{ fontFamily: 'var(--mono)', fontWeight: 800, fontSize: '15px', color: 'var(--purple)' }}>
                {order.order_number}
              </span>
              {/* Channel badge */}
              <span style={{
                fontSize: '10px', fontWeight: 700, padding: '2px 8px', borderRadius: '20px',
                background: channelCfg.bg, color: channelCfg.color,
              }}>
                {order.channel || 'DIRECT'}
              </span>
              {/* Status badge */}
              <span style={{
                fontSize: '10px', fontWeight: 700, padding: '2px 8px', borderRadius: '20px',
                background: statusCfg.bg, color: statusCfg.color,
              }}>
                {order.status.replace(/_/g, ' ')}
              </span>
              {/* Priority badge */}
              <span style={{
                fontSize: '9px', fontWeight: 700, padding: '1px 6px', borderRadius: '4px',
                background: priorityCfg.bg, color: priorityCfg.color, border: `1px solid ${priorityCfg.border}`,
              }}>
                {currentPriority}
              </span>
            </div>
            {order.created_at && (
              <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Clock size={12} />
                {new Date(order.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
              </div>
            )}
          </div>
          <button onClick={onClose} style={{
            background: 'var(--cream2)', border: '1px solid var(--cream3)',
            borderRadius: '8px', padding: '6px', cursor: 'pointer', display: 'flex', flexShrink: 0,
          }}>
            <X size={16} style={{ color: 'var(--text-muted)' }} />
          </button>
        </div>

        {/* ── Scrollable body ── */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px', display: 'flex', flexDirection: 'column', gap: '20px' }}>

          {/* Status Timeline */}
          <div>
            <div style={sectionLabel}>Progress</div>
            <div style={{ display: 'flex', alignItems: 'flex-start' }}>
              {TIMELINE_STEPS.map((step, idx) => {
                const done   = currentStepIndex > idx;
                const active = currentStepIndex === idx;
                return (
                  <div key={step} style={{ display: 'flex', alignItems: 'flex-start', flex: idx < TIMELINE_STEPS.length - 1 ? 1 : 'none' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                      <div style={{
                        width: '20px', height: '20px', borderRadius: '50%', flexShrink: 0,
                        background: done ? 'var(--green)' : active ? 'var(--purple)' : 'var(--cream2)',
                        border: `2px solid ${done ? 'var(--green)' : active ? 'var(--purple)' : 'var(--cream3)'}`,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}>
                        {done && (
                          <svg viewBox="0 0 20 20" fill="white" style={{ width: '10px', height: '10px' }}>
                            <path d="M4 10l5 5 7-9" strokeWidth="2" stroke="white" fill="none" />
                          </svg>
                        )}
                      </div>
                      <span style={{
                        fontSize: '8px', fontWeight: active ? 700 : 500,
                        color: active ? 'var(--purple)' : done ? 'var(--green)' : 'var(--text-muted)',
                        whiteSpace: 'nowrap', textAlign: 'center', maxWidth: '50px', lineHeight: 1.2,
                      }}>
                        {step.replace(/_/g, ' ')}
                      </span>
                    </div>
                    {idx < TIMELINE_STEPS.length - 1 && (
                      <div style={{
                        flex: 1, height: '2px',
                        background: done ? 'var(--green)' : 'var(--cream2)',
                        margin: '9px 2px 0',
                      }} />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Version pin banner */}
          {orderWithFlow.flow_definition_id && orderWithFlow.flow_version != null &&
           orderWithFlow.current_flow_version != null &&
           orderWithFlow.flow_version !== orderWithFlow.current_flow_version && (
            <div style={{
              padding: '10px 14px',
              background: 'rgba(59,130,246,0.05)',
              border: '1px solid rgba(59,130,246,0.2)',
              borderRadius: '8px',
              fontSize: '12px',
              color: 'var(--blue)',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              flexWrap: 'wrap',
            }}>
              <GitBranch size={13} />
              <span>
                This order is locked to flow version <strong>{orderWithFlow.flow_version}</strong>.
                The flow has been updated since this order was created.
              </span>
              <button
                onClick={() => setShowReassign(true)}
                style={{
                  background: 'none', border: 'none',
                  color: 'var(--blue)', textDecoration: 'underline',
                  cursor: 'pointer', fontSize: '12px', padding: 0,
                }}
              >
                Migrate to current version
              </button>
            </div>
          )}

          {/* Dynamic Transition Bar from Flow */}
          <TransitionBar
            order={order}
            onUpdate={onUpdate}
            compact={false}
          />

          {/* Reassign Flow panel */}
          {orderWithFlow.flow_definition_id && (
            <div>
              {!showReassign ? (
                <button
                  onClick={() => setShowReassign(true)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '6px',
                    padding: '8px 14px', background: 'var(--bg)',
                    border: '1px solid var(--cream3)', borderRadius: '7px',
                    fontSize: '12px', fontWeight: 600, cursor: 'pointer',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <GitBranch size={13} />
                  Reassign Flow
                  <ChevronDown size={12} />
                </button>
              ) : (
                <div style={{
                  padding: '14px 16px',
                  background: 'rgba(245,158,11,0.04)',
                  border: '1px solid rgba(245,158,11,0.25)',
                  borderRadius: '10px',
                }}>
                  <div style={{ fontSize: '13px', fontWeight: 700, marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <GitBranch size={14} style={{ color: 'var(--amber)' }} />
                    Reassign Flow
                  </div>
                  <p style={{ fontSize: '11px', color: 'var(--amber)', marginBottom: '10px', lineHeight: 1.5 }}>
                    Warning: This will reset the order's flow status to the new flow's initial state.
                  </p>
                  <select
                    value={selectedNewFlow}
                    onChange={e => setSelectedNewFlow(e.target.value)}
                    style={{
                      width: '100%', padding: '9px 12px', borderRadius: '7px',
                      border: '1px solid var(--cream3)', fontSize: '13px',
                      background: 'var(--bg)', marginBottom: '10px', boxSizing: 'border-box',
                    }}
                  >
                    <option value="">— Select a published flow —</option>
                    {publishedFlows.map((f: any) => (
                      <option key={f.id} value={f.id}>{f.name}</option>
                    ))}
                  </select>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      onClick={handleReassignFlow}
                      disabled={!selectedNewFlow || reassigning}
                      style={{
                        flex: 1, padding: '9px',
                        background: 'var(--purple)', color: '#fff',
                        border: 'none', borderRadius: '7px',
                        fontWeight: 600, fontSize: '12px',
                        cursor: selectedNewFlow && !reassigning ? 'pointer' : 'not-allowed',
                        opacity: selectedNewFlow && !reassigning ? 1 : 0.5,
                        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                      }}
                    >
                      {reassigning && <Loader2 size={12} className="animate-spin" />}
                      Confirm Reassign
                    </button>
                    <button
                      onClick={() => { setShowReassign(false); setSelectedNewFlow(''); }}
                      style={{
                        flex: 1, padding: '9px', background: 'var(--bg)',
                        border: '1px solid var(--cream3)', borderRadius: '7px',
                        fontWeight: 600, fontSize: '12px', cursor: 'pointer',
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* AI Risk Score */}
          {((order as any).risk_score !== undefined || (order as any).ai_risk_score !== undefined) && (
            <AIRiskPanel order={order} onUpdate={onUpdate} />
          )}

          {/* SLA Badges */}
          {(order.sla_ship_deadline || order.sla_deliver_deadline) && (
            <div style={{
              padding: '12px',
              background: 'var(--cream)',
              borderRadius: '8px',
              display: 'flex',
              flexWrap: 'wrap',
              gap: '16px'
            }}>
              {order.sla_ship_deadline && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Clock size={14} style={{ color: 'var(--text-muted)' }} />
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Ship by:</span>
                  <SLABadge deadline={order.sla_ship_deadline} type="ship" size="sm" />
                </div>
              )}
              {order.sla_deliver_deadline && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Clock size={14} style={{ color: 'var(--text-muted)' }} />
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Deliver by:</span>
                  <SLABadge deadline={order.sla_deliver_deadline} type="deliver" size="sm" />
                </div>
              )}
            </div>
          )}

          <div style={{ height: '1px', background: 'rgba(0,0,0,0.06)' }} />

          {/* Customer */}
          {customer && (
            <div>
              <div style={{ ...sectionLabel, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <User size={12} />
                Customer
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{
                  width: '36px', height: '36px', borderRadius: '50%',
                  background: 'var(--grad-sun-veggie)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontWeight: 700, fontSize: '13px', color: '#fff', flexShrink: 0,
                }}>
                  {customer.first_name?.[0]}{customer.last_name?.[0]}
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '14px' }}>{customer.first_name} {customer.last_name}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    {customer.phone}{customer.email ? ` · ${customer.email}` : ''}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Line Items */}
          <div>
            <div style={{ ...sectionLabel, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Package size={12} />
              Items
            </div>
            <div style={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '8px', overflow: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                <thead>
                  <tr style={{ background: 'var(--cream2)' }}>
                    {['Product', 'SKU', 'Qty', 'Unit Price', 'Total'].map(h => (
                      <th key={h} style={{
                        padding: '8px 12px', textAlign: h === 'Qty' || h === 'Unit Price' || h === 'Total' ? 'right' : 'left',
                        fontSize: '10px', fontWeight: 700, textTransform: 'uppercase',
                        color: 'var(--text-muted)', whiteSpace: 'nowrap',
                      }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(order.line_items || []).length === 0 && (
                    <tr>
                      <td colSpan={5} style={{ padding: '16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>No items</td>
                    </tr>
                  )}
                  {(order.line_items || []).map((item: any, idx: number) => (
                    <tr key={idx} style={{ borderTop: '1px solid rgba(0,0,0,0.04)' }}>
                      <td style={{ padding: '10px 12px', fontWeight: 600 }}>
                        {item.product_name || item.name || '—'}
                        {item.variant_name && item.variant_name !== item.product_name && (
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 400 }}>{item.variant_name}</div>
                        )}
                      </td>
                      <td style={{ padding: '10px 12px', fontFamily: 'var(--mono)', fontSize: '11px', color: 'var(--text-secondary)' }}>
                        {item.sku || '—'}
                      </td>
                      <td style={{ padding: '10px 12px', textAlign: 'right' }}>{item.quantity}</td>
                      <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                        {formatCurrency(item.unit_price || 0)}
                      </td>
                      <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700 }}>
                        {formatCurrency(item.total || item.unit_price * item.quantity || 0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Order Totals */}
            <div style={{ marginTop: '10px', padding: '12px 16px', background: 'var(--cream)', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px' }}>
              {[
                { label: 'Subtotal',    value: (order as any).subtotal },
                { label: 'Shipping',    value: (order as any).shipping_charge },
                { label: 'Tax',         value: (order as any).tax_total },
                { label: 'Discount',    value: (order as any).discount_total, neg: true },
              ].filter(r => r.value != null && r.value !== 0).map(r => (
                <div key={r.label} style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                  <span>{r.label}</span>
                  <span>{r.neg ? '−' : ''}{formatCurrency(r.value)}</span>
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '15px', borderTop: '1px solid rgba(0,0,0,0.08)', paddingTop: '8px', marginTop: '2px' }}>
                <span>Grand Total</span>
                <span style={{ color: 'var(--purple)' }}>{formatCurrency(order.grand_total || 0)}</span>
              </div>
            </div>
          </div>

          {/* Shipping Address */}
          {address && (
            <div>
              <div style={{ ...sectionLabel, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <MapPin size={12} />
                Ship To
                <button
                  onClick={() => setShowEditAddress(v => !v)}
                  style={{ fontSize: '11px', padding: '2px 8px', borderRadius: 6, background: 'transparent', border: '1px solid var(--border)', cursor: 'pointer', color: 'var(--text-secondary)' }}
                >
                  {showEditAddress ? 'Cancel' : 'Edit'}
                </button>
              </div>
              <div style={{ background: 'var(--cream)', borderRadius: '8px', padding: '12px', fontSize: '13px', lineHeight: 1.65 }}>
                <div style={{ fontWeight: 700 }}>
                  {address.name || `${customer?.first_name || ''} ${customer?.last_name || ''}`}
                </div>
                <div style={{ color: 'var(--text-secondary)' }}>
                  {[
                    address.address_line_1 || address.line1,
                    address.address_line_2 || address.line2,
                    address.city,
                    address.state,
                    address.pincode,
                    address.country,
                  ].filter(Boolean).join(', ')}
                </div>
                {(address.phone) && (
                  <div style={{ color: 'var(--text-muted)', fontSize: '12px', marginTop: '2px' }}>{address.phone}</div>
                )}
              </div>
              {showEditAddress && (
                <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <input
                    value={addressForm.address_line_1}
                    onChange={e => setAddressForm(f => ({ ...f, address_line_1: e.target.value }))}
                    placeholder="Address Line 1"
                    style={{ padding: '8px 10px', borderRadius: 7, border: '1px solid var(--border)', fontSize: 12, width: '100%' }}
                  />
                  <input
                    value={addressForm.address_line_2}
                    onChange={e => setAddressForm(f => ({ ...f, address_line_2: e.target.value }))}
                    placeholder="Address Line 2 (optional)"
                    style={{ padding: '8px 10px', borderRadius: 7, border: '1px solid var(--border)', fontSize: 12, width: '100%' }}
                  />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <input value={addressForm.city} onChange={e => setAddressForm(f => ({ ...f, city: e.target.value }))} placeholder="City" style={{ padding: '8px 10px', borderRadius: 7, border: '1px solid var(--border)', fontSize: 12 }} />
                    <input value={addressForm.state} onChange={e => setAddressForm(f => ({ ...f, state: e.target.value }))} placeholder="State" style={{ padding: '8px 10px', borderRadius: 7, border: '1px solid var(--border)', fontSize: 12 }} />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <input value={addressForm.pincode} onChange={e => setAddressForm(f => ({ ...f, pincode: e.target.value }))} placeholder="Pincode" maxLength={6} style={{ padding: '8px 10px', borderRadius: 7, border: '1px solid var(--border)', fontSize: 12 }} />
                    <input value={addressForm.country} onChange={e => setAddressForm(f => ({ ...f, country: e.target.value }))} placeholder="Country" style={{ padding: '8px 10px', borderRadius: 7, border: '1px solid var(--border)', fontSize: 12 }} />
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      onClick={handleSaveAddress}
                      disabled={savingAddress}
                      style={{ padding: '7px 14px', background: 'var(--grad-sun-veggie)', color: '#fff', border: 'none', borderRadius: 7, fontSize: 12, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}
                    >
                      {savingAddress && <Loader2 size={11} className="animate-spin" />}
                      {savingAddress ? 'Saving…' : 'Save Address'}
                    </button>
                    <button onClick={() => setShowEditAddress(false)} style={{ padding: '7px 12px', background: 'transparent', border: '1px solid var(--border)', borderRadius: 7, fontSize: 12, cursor: 'pointer' }}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Payment Info */}
          <div>
            <div style={{ ...sectionLabel, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <CreditCard size={12} />
              Payment
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px', background: 'var(--cream)', borderRadius: '8px' }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: '13px' }}>{order.payment_method || 'Online'}</div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  Status: <span style={{ 
                    color: order.payment_status === 'PAID' ? 'var(--green)' : order.payment_status === 'FAILED' ? 'var(--red)' : 'var(--amber)',
                    fontWeight: 600 
                  }}>{order.payment_status}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Priority */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px', background: 'var(--cream)', borderRadius: '8px' }}>
            <Tag size={14} style={{ color: 'var(--text-muted)' }} />
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 700, width: '72px' }}>Priority</span>
            <select
              value={currentPriority}
              onChange={e => handlePriorityChange(e.target.value)}
              style={{ 
                padding: '6px 12px', borderRadius: '6px', border: '1px solid var(--cream3)', 
                fontSize: '12px', fontWeight: 600, background: 'var(--bg)', cursor: 'pointer',
                color: PRIORITY_COLORS[currentPriority]?.color || 'inherit'
              }}
            >
              {['LOW', 'NORMAL', 'HIGH', 'URGENT'].map(p => (
                <option key={p} value={p} style={{ color: PRIORITY_COLORS[p]?.color }}>{p}</option>
              ))}
            </select>
          </div>

          {/* Notes */}
          <div>
            <div style={{ ...sectionLabel, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <FileText size={12} />
              Notes
            </div>
            {/* Existing notes */}
            {loadingNotes ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '12px', color: 'var(--text-muted)' }}>
                <Loader2 size={14} className="animate-spin" />
                Loading notes...
              </div>
            ) : orderNotes.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}>
                {orderNotes.map((n: OrderNote, idx: number) => (
                  <div key={n.id || idx} style={{
                    padding: '10px 12px', background: 'var(--cream)', borderRadius: '8px', fontSize: '13px',
                    borderLeft: (n.is_pinned || n.pinned) ? '3px solid var(--amber)' : '3px solid var(--cream3)',
                  }}>
                    <div style={{ color: 'var(--text-primary)', lineHeight: 1.5 }}>
                      {n.text || n.note || n.content || ''}
                    </div>
                    {(n.created_at || n.created_by || n.author) && (
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '6px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {n.created_at && (
                          <span>{new Date(n.created_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}</span>
                        )}
                        {(n.author || n.created_by) && (
                          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <User size={10} />
                            {n.author || n.created_by}
                          </span>
                        )}
                        {(n.is_pinned || n.pinned) && (
                          <span style={{ fontSize: '9px', padding: '1px 6px', background: 'var(--amber)', color: '#fff', borderRadius: '4px', fontWeight: 600 }}>
                            PINNED
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '12px', padding: '8px 0' }}>No notes yet.</p>
            )}
            <textarea
              value={note}
              onChange={e => setNote(e.target.value)}
              rows={3}
              placeholder="Add an internal note..."
              style={{
                width: '100%', padding: '10px 12px', borderRadius: '8px',
                border: '1px solid var(--card-border)', fontSize: '13px',
                resize: 'vertical', boxSizing: 'border-box', fontFamily: 'var(--font)',
              }}
            />
            <div style={{ marginTop: '8px', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <input type="checkbox" disabled style={{ cursor: 'not-allowed' }} />
                Pin note
              </label>
              <button
                onClick={handleAddNote}
                disabled={!note.trim() || addingNote}
                style={{
                  padding: '8px 18px', background: 'var(--purple)', color: '#fff',
                  border: 'none', borderRadius: '7px', fontSize: '12px', fontWeight: 600,
                  cursor: note.trim() ? 'pointer' : 'not-allowed', opacity: note.trim() ? 1 : 0.5,
                  display: 'flex', alignItems: 'center', gap: '6px',
                }}
              >
                {addingNote && <Loader2 size={12} className="animate-spin" />}
                Add Note
              </button>
            </div>
          </div>

          {/* Create Shipment */}
          {['PACKED', 'READY_FOR_PICKUP', 'PROCESSING'].includes(order.status) && (
            <button
              onClick={() => setShowShipmentModal(true)}
              style={{
                display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px',
                background: 'var(--grad-sun-veggie)', color: '#fff', border: 'none',
                borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: 'pointer',
              }}
            >
              <Package size={13} /> Create Shipment
            </button>
          )}

          {/* Cancel Order */}
          {isCancellable && (
            <div>
              {!showCancel ? (
                <button
                  onClick={() => setShowCancel(true)}
                  style={{
                    width: '100%', padding: '12px', background: 'rgba(239,68,68,0.06)',
                    color: 'var(--red)', border: '1px solid rgba(239,68,68,0.2)',
                    borderRadius: '8px', fontWeight: 600, fontSize: '13px', cursor: 'pointer',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                  }}
                >
                  <X size={16} />
                  Cancel Order
                </button>
              ) : (
                <div style={{
                  background: 'rgba(239,68,68,0.04)', border: '1px solid rgba(239,68,68,0.15)',
                  borderRadius: '10px', padding: '16px',
                }}>
                  <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--red)', marginBottom: '12px' }}>
                    Confirm Cancellation
                  </div>
                  <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px', color: 'var(--text-secondary)' }}>
                    Reason for Cancellation
                  </label>
                  <select
                    value={cancelReason}
                    onChange={e => setCancelReason(e.target.value)}
                    style={{
                      width: '100%', padding: '10px 12px', borderRadius: '7px',
                      border: '1px solid rgba(239,68,68,0.25)', fontSize: '13px',
                      background: 'var(--bg)', marginBottom: '12px', boxSizing: 'border-box',
                    }}
                  >
                    <option value="">— Select a reason —</option>
                    {CANCEL_REASONS.map(r => (
                      <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                  </select>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      onClick={handleCancel}
                      disabled={!cancelReason || cancelling}
                      style={{
                        flex: 1, padding: '10px', background: 'var(--red)', color: '#fff',
                        border: 'none', borderRadius: '7px', fontWeight: 600, fontSize: '13px',
                        cursor: cancelReason ? 'pointer' : 'not-allowed', opacity: cancelReason ? 1 : 0.5,
                      }}
                    >
                      {cancelling ? 'Cancelling…' : 'Confirm Cancel'}
                    </button>
                    <button
                      onClick={() => { setShowCancel(false); setCancelReason(''); }}
                      style={{
                        flex: 1, padding: '10px', background: 'var(--bg)',
                        border: '1px solid var(--cream3)', borderRadius: '7px',
                        fontWeight: 600, fontSize: '13px', cursor: 'pointer',
                      }}
                    >
                      Keep Order
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Bottom spacer */}
          <div style={{ height: '8px' }} />
        </div>
      </div>
      {showShipmentModal && (
        <CreateShipmentModal
          orderId={order.id}
          orderNumber={order.order_number}
          onClose={() => setShowShipmentModal(false)}
          onCreated={(shipment) => {
            setShowShipmentModal(false);
            onUpdate({ ...order, shipment_id: shipment.id } as any);
            success(`Shipment created · AWB: ${shipment.awb_number || shipment.tracking_number || 'Pending'}`);
          }}
        />
      )}
    </>
  );
}
