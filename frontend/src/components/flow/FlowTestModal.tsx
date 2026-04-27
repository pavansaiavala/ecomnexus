import { useState, useEffect } from 'react';
import { X, GitBranch, RotateCcw } from 'lucide-react';
import api from '../../services/api';

interface FlowTestModalProps {
  flowId: string;
  flowName: string;
  onClose: () => void;
}

interface MockOrder {
  grand_total_paise: number;
  payment_method: string;
  channel: string;
  is_b2b: boolean;
  shipping_address: { pincode: string; state: string };
}

interface HistoryEntry {
  from: string;
  fromLabel: string;
  to: string;
  toLabel: string;
  transitionLabel: string;
  timestamp: string;
}

export default function FlowTestModal({ flowId, flowName, onClose }: FlowTestModalProps) {
  const [flow, setFlow] = useState<any>(null);
  const [currentStatusCode, setCurrentStatusCode] = useState<string>('');
  const [validTransitions, setValidTransitions] = useState<any[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [mockOrder, setMockOrder] = useState<MockOrder>({
    grand_total_paise: 500000,
    payment_method: 'COD',
    channel: 'WEBSITE',
    is_b2b: false,
    shipping_address: { pincode: '400001', state: 'Maharashtra' },
  });

  // Load flow data
  useEffect(() => {
    api.flows.get(flowId).then((data: any) => {
      setFlow(data);
      const initial = (data.statuses ?? []).find((s: any) => s.status_type === 'INITIAL');
      if (initial) setCurrentStatusCode(initial.code);
    });
  }, [flowId]);

  // Compute valid transitions whenever status changes
  useEffect(() => {
    if (!flow || !currentStatusCode) return;
    const currentNode = (flow.statuses ?? []).find((s: any) => s.code === currentStatusCode);
    if (!currentNode) return;
    const outgoing = (flow.transitions ?? []).filter(
      (t: any) => t.from_status_id === currentNode.id
    );
    const withTargets = outgoing.map((t: any) => ({
      ...t,
      target: (flow.statuses ?? []).find((s: any) => s.id === t.to_status_id),
    })).filter((t: any) => t.target);
    setValidTransitions(withTargets);
  }, [flow, currentStatusCode]);

  const currentNode = flow
    ? (flow.statuses ?? []).find((s: any) => s.code === currentStatusCode)
    : null;

  const isTerminal = currentNode?.status_type?.startsWith('TERMINAL');

  const simulateTransition = (transition: any) => {
    setHistory(h => [
      ...h,
      {
        from: currentStatusCode,
        fromLabel: currentNode?.label ?? currentStatusCode,
        to: transition.target.code,
        toLabel: transition.target.label,
        transitionLabel: transition.label,
        timestamp: new Date().toISOString(),
      },
    ]);
    setCurrentStatusCode(transition.target.code);
  };

  const restart = () => {
    if (!flow) return;
    const initial = (flow.statuses ?? []).find((s: any) => s.status_type === 'INITIAL');
    if (initial) {
      setCurrentStatusCode(initial.code);
      setHistory([]);
    }
  };

  return (
    <>
      <div
        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 59 }}
        onClick={onClose}
      />
      <div style={modalStyle}>
        {/* Header */}
        <div style={{
          padding: '20px 24px', borderBottom: '1px solid var(--cream3)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          flexShrink: 0,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{
              width: '36px', height: '36px', borderRadius: '8px',
              background: 'rgba(200,64,10,0.1)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--purple)',
            }}>
              <GitBranch size={18} />
            </div>
            <div>
              <h2 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>
                Test: {flowName}
              </h2>
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '2px 0 0 0' }}>
                Dry-run simulator — no real changes are made
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'var(--cream2)', border: 'none', borderRadius: '8px',
              padding: '8px', cursor: 'pointer', color: 'var(--text-muted)',
              display: 'flex',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px' }}>
          {!flow ? (
            <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
              Loading flow...
            </div>
          ) : (
            <>
              {/* Mock order + current status, side by side */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '20px' }}>
                {/* Mock Order Payload */}
                <div>
                  <div style={{
                    fontSize: '11px', fontWeight: 700, textTransform: 'uppercase',
                    color: 'var(--text-muted)', letterSpacing: '0.05em', marginBottom: '8px',
                  }}>
                    Mock Order Payload
                  </div>
                  <div style={{
                    background: 'var(--cream2)', padding: '12px', borderRadius: '8px',
                    fontSize: '11px', fontFamily: 'var(--mono)', lineHeight: 1.7,
                  }}>
                    <div>Total: ₹{(mockOrder.grand_total_paise / 100).toLocaleString('en-IN')}</div>
                    <div>Payment: {mockOrder.payment_method}</div>
                    <div>Channel: {mockOrder.channel}</div>
                    <div>State: {mockOrder.shipping_address.state}</div>
                    <div>B2B: {mockOrder.is_b2b ? 'Yes' : 'No'}</div>
                  </div>
                  <div style={{ marginTop: '8px', display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                    <button
                      onClick={() => setMockOrder(m => ({ ...m, grand_total_paise: 500000 }))}
                      style={miniBtn}
                    >₹5,000</button>
                    <button
                      onClick={() => setMockOrder(m => ({ ...m, grand_total_paise: 5000000 }))}
                      style={miniBtn}
                    >₹50,000</button>
                    <button
                      onClick={() => setMockOrder(m => ({
                        ...m,
                        payment_method: m.payment_method === 'COD' ? 'UPI' : 'COD',
                      }))}
                      style={miniBtn}
                    >COD / UPI</button>
                    <button
                      onClick={() => setMockOrder(m => ({ ...m, is_b2b: !m.is_b2b }))}
                      style={miniBtn}
                    >Toggle B2B</button>
                  </div>
                </div>

                {/* Current Status */}
                <div>
                  <div style={{
                    fontSize: '11px', fontWeight: 700, textTransform: 'uppercase',
                    color: 'var(--text-muted)', letterSpacing: '0.05em', marginBottom: '8px',
                  }}>
                    Current Status
                  </div>
                  {currentNode ? (
                    <div style={{
                      padding: '14px 16px',
                      border: `2px solid ${currentNode.color ?? '#6b7280'}`,
                      borderRadius: '10px', background: 'var(--bg)',
                    }}>
                      <div style={{ fontSize: '14px', fontWeight: 700, marginBottom: '4px' }}>
                        {currentNode.label}
                      </div>
                      <div style={{
                        fontSize: '10px', color: 'var(--text-muted)',
                        fontFamily: 'var(--mono)', marginBottom: '6px',
                      }}>
                        {currentNode.code} · {currentNode.status_type}
                      </div>
                      {currentNode.sla_hours && (
                        <div style={{ fontSize: '11px', color: 'var(--amber)', fontWeight: 600 }}>
                          SLA: {currentNode.sla_hours}h
                        </div>
                      )}
                    </div>
                  ) : (
                    <div style={{
                      padding: '14px', background: 'var(--cream2)', borderRadius: '8px',
                      fontSize: '12px', color: 'var(--text-muted)',
                    }}>
                      No status selected
                    </div>
                  )}
                </div>
              </div>

              {/* Available Transitions */}
              <div style={{
                fontSize: '11px', fontWeight: 700, textTransform: 'uppercase',
                color: 'var(--text-muted)', letterSpacing: '0.05em', marginBottom: '8px',
              }}>
                Available Transitions
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '20px' }}>
                {validTransitions.length === 0 ? (
                  <div style={{
                    padding: '12px 16px', background: 'var(--cream2)', borderRadius: '6px',
                    fontSize: '12px', color: 'var(--text-muted)', fontStyle: 'italic', width: '100%',
                  }}>
                    {isTerminal
                      ? 'Terminal status — no further transitions'
                      : 'No transitions defined from this status'}
                  </div>
                ) : (
                  validTransitions.map(t => (
                    <button
                      key={t.id}
                      onClick={() => simulateTransition(t)}
                      style={{
                        padding: '10px 16px',
                        background: t.target.color ?? 'var(--purple)',
                        color: '#fff', border: 'none', borderRadius: '8px',
                        fontSize: '12px', fontWeight: 600, cursor: 'pointer',
                        display: 'flex', alignItems: 'center', gap: '6px',
                      }}
                    >
                      {t.label}
                      <span style={{ fontSize: '10px', opacity: 0.85 }}>→ {t.target.label}</span>
                    </button>
                  ))
                )}
              </div>

              {/* Transition History / Timeline */}
              <div style={{
                fontSize: '11px', fontWeight: 700, textTransform: 'uppercase',
                color: 'var(--text-muted)', letterSpacing: '0.05em', marginBottom: '8px',
              }}>
                Transition History
              </div>
              {history.length === 0 ? (
                <div style={{
                  fontSize: '12px', color: 'var(--text-muted)', fontStyle: 'italic',
                  padding: '12px 0',
                }}>
                  No transitions yet — click a button above to simulate.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  {history.map((entry, i) => (
                    <div key={i} style={{
                      padding: '8px 12px', background: 'var(--cream2)',
                      borderRadius: '6px', fontSize: '11px',
                      display: 'flex', alignItems: 'center', gap: '8px',
                    }}>
                      <span style={{
                        fontSize: '9px', fontWeight: 700, color: 'var(--text-muted)',
                        fontFamily: 'var(--mono)', minWidth: '20px',
                      }}>#{i + 1}</span>
                      <span style={{ background: 'var(--bg)', borderRadius: '4px', padding: '2px 6px', fontSize: '10px', fontWeight: 600 }}>
                        {entry.fromLabel}
                      </span>
                      <span style={{ color: 'var(--text-muted)', fontSize: '10px' }}>
                        —{entry.transitionLabel}→
                      </span>
                      <span style={{ background: 'var(--bg)', borderRadius: '4px', padding: '2px 6px', fontSize: '10px', fontWeight: 600 }}>
                        {entry.toLabel}
                      </span>
                      <span style={{ marginLeft: 'auto', color: 'var(--text-muted)', fontFamily: 'var(--mono)', fontSize: '10px' }}>
                        {new Date(entry.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div style={{
          padding: '12px 24px', borderTop: '1px solid var(--cream3)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          flexShrink: 0,
        }}>
          <button
            onClick={restart}
            disabled={!flow}
            style={{
              padding: '8px 14px', background: 'var(--bg)', border: '1px solid var(--cream3)',
              borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer',
              display: 'flex', alignItems: 'center', gap: '6px',
            }}
          >
            <RotateCcw size={13} /> Restart
          </button>
          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
            Dry run — no orders are modified
          </span>
          <button
            onClick={onClose}
            style={{
              padding: '8px 16px', background: 'var(--cream2)',
              border: '1px solid var(--cream3)', borderRadius: '6px',
              fontSize: '12px', fontWeight: 600, cursor: 'pointer',
            }}
          >
            Close
          </button>
        </div>
      </div>
    </>
  );
}

// ── Style helpers ────────────────────────────────────────────────────────────

const modalStyle: React.CSSProperties = {
  position: 'fixed',
  top: '50%', left: '50%',
  transform: 'translate(-50%, -50%)',
  width: '760px', maxWidth: 'calc(100vw - 40px)',
  maxHeight: '85vh',
  background: 'var(--bg)', borderRadius: '12px', zIndex: 60,
  boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
  display: 'flex', flexDirection: 'column',
};

const miniBtn: React.CSSProperties = {
  padding: '3px 8px', background: 'var(--bg)',
  border: '1px solid var(--cream3)', borderRadius: '4px',
  fontSize: '10px', fontWeight: 600, cursor: 'pointer',
};
