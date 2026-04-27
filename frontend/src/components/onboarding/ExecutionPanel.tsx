import { useEffect, useRef, useState } from 'react';
import { CheckCircle, XCircle, Loader2, Circle, AlertTriangle, ChevronRight } from 'lucide-react';
import type { ExecutionState } from '../../contexts/OnboardingContext';

interface ExecutionPanelProps {
  executionState: ExecutionState;
  onRetry: (stepId: string) => void;
  onSubmitCredentials: (stepId: string, values: Record<string, string>) => void;
}

// ─── Step icon ────────────────────────────────────────────────────────────────

function StepIcon({ status }: { status: string }) {
  switch (status) {
    case 'done':
      return <CheckCircle size={16} color="var(--green)" />;
    case 'running':
      return <Loader2 size={16} color="var(--accent)" style={{ animation: 'spin 1s linear infinite' }} />;
    case 'error':
      return <XCircle size={16} color="var(--red)" />;
    case 'waiting_input':
      return <AlertTriangle size={16} color="var(--blue)" />;
    default:
      return <Circle size={16} color="var(--border)" />;
  }
}

// ─── Credential input form ────────────────────────────────────────────────────

interface CredentialInputProps {
  stepId: string;
  fields: Array<{ key: string; label: string; type: 'text' | 'password' | 'url'; placeholder?: string; required?: boolean }>;
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
  onConnect: () => void;
}

function CredentialInput({ fields, values, onChange, onConnect }: CredentialInputProps) {
  return (
    <div style={{
      marginTop: '10px',
      background: 'rgba(59, 130, 246, 0.06)',
      border: '1px solid var(--blue-light)',
      borderRadius: '8px',
      padding: '12px',
    }}>
      <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--blue-dark)', marginBottom: '8px' }}>
        Credentials required
      </div>
      {fields.map(field => (
        <div key={field.key} style={{ marginBottom: '8px' }}>
          <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>
            {field.label} {field.required && <span style={{ color: 'var(--red)' }}>*</span>}
          </label>
          <input
            type={field.type}
            value={values[field.key] || ''}
            onChange={e => onChange(field.key, e.target.value)}
            placeholder={field.placeholder}
            style={{
              width: '100%',
              padding: '7px 10px',
              border: '1px solid var(--border)',
              borderRadius: '7px',
              fontSize: '12px',
              background: 'var(--bg)',
              color: 'var(--text-primary)',
              boxSizing: 'border-box',
            }}
          />
        </div>
      ))}
      <button
        onClick={onConnect}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '5px',
          background: 'var(--grad-sun-veggie)',
          color: '#fff',
          border: 'none',
          borderRadius: '7px',
          padding: '7px 14px',
          fontSize: '12px',
          fontWeight: 600,
          cursor: 'pointer',
          marginTop: '4px',
        }}
      >
        Connect <ChevronRight size={12} />
      </button>
    </div>
  );
}

// ─── Log line colors ──────────────────────────────────────────────────────────

const LOG_COLORS: Record<string, string> = {
  info: '#a0a0a0',
  success: '#22c55e',
  error: '#ef4444',
  warn: '#f59e0b',
};

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function ExecutionPanel({ executionState, onRetry, onSubmitCredentials }: ExecutionPanelProps) {
  const logRef = useRef<HTMLDivElement>(null);
  const [localCreds, setLocalCreds] = useState<Record<string, Record<string, string>>>({});

  const { steps, currentStepIndex, overallStatus } = executionState;

  const currentStep = steps[currentStepIndex] || null;
  const doneCount = steps.filter(s => s.status === 'done').length;
  const progress = steps.length > 0 ? (doneCount / steps.length) * 100 : 0;

  // All log lines for current step
  const currentLogs = currentStep?.logLines || [];

  // Auto-scroll log to bottom
  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [currentLogs.length]);

  const updateCred = (stepId: string, key: string, value: string) => {
    setLocalCreds(prev => ({
      ...prev,
      [stepId]: { ...(prev[stepId] || {}), [key]: value },
    }));
  };

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      zIndex: 10000,
      background: 'var(--bg)',
      display: 'flex',
      flexDirection: 'column',
    }}>
      {/* Header */}
      <div style={{
        padding: '20px 28px',
        borderBottom: '1px solid var(--border)',
        background: 'var(--bg)',
        flexShrink: 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
          <div>
            <h2 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.3px' }}>
              Configuring your Nexus...
            </h2>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '2px' }}>
              Step {Math.min(currentStepIndex + 1, steps.length)} of {steps.length}
              {overallStatus === 'done' && ' — Complete!'}
            </p>
          </div>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '5px 12px',
            borderRadius: '20px',
            background: overallStatus === 'done' ? 'var(--green-light)' : overallStatus === 'running' ? 'var(--accent-soft)' : 'var(--bg-secondary)',
            fontSize: '12px',
            fontWeight: 600,
            color: overallStatus === 'done' ? 'var(--green-dark)' : overallStatus === 'running' ? 'var(--accent)' : 'var(--text-muted)',
          }}>
            {overallStatus === 'running' && <Loader2 size={12} style={{ animation: 'spin 1s linear infinite' }} />}
            {overallStatus === 'done' && <CheckCircle size={12} />}
            {overallStatus === 'running' ? 'Running' : overallStatus === 'done' ? 'Done' : overallStatus}
          </div>
        </div>

        {/* Progress bar */}
        <div style={{ height: '4px', background: 'var(--bg-tertiary)', borderRadius: '2px', overflow: 'hidden' }}>
          <div style={{
            height: '100%',
            width: `${progress}%`,
            background: 'var(--grad-sun-veggie)',
            borderRadius: '2px',
            transition: 'width 0.5s ease',
          }} />
        </div>
      </div>

      {/* Two-column body */}
      <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
        {/* Left: Step list (35%) */}
        <div style={{
          width: '35%',
          borderRight: '1px solid var(--border)',
          overflowY: 'auto',
          padding: '16px',
          background: 'var(--bg-secondary)',
          flexShrink: 0,
        }}>
          {steps.map((step, i) => {
            const isActive = i === currentStepIndex;
            const needsCreds = step.status === 'waiting_input' && step.credentialFields && step.credentialFields.length > 0;

            return (
              <div
                key={step.id}
                style={{
                  padding: '12px',
                  borderRadius: '10px',
                  marginBottom: '6px',
                  background: isActive ? 'var(--bg)' : 'transparent',
                  border: isActive ? '1.5px solid var(--accent-light)' : '1.5px solid transparent',
                  transition: 'all 0.2s',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <StepIcon status={step.status} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{
                      fontSize: '12px',
                      fontWeight: isActive ? 700 : 500,
                      color: step.status === 'done' ? 'var(--text-muted)' : 'var(--text-primary)',
                      lineHeight: 1.3,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}>
                      {step.title}
                    </div>
                    <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '1px' }}>
                      {step.groupName}
                    </div>
                  </div>
                  {step.status === 'error' && (
                    <button
                      onClick={() => onRetry(step.id)}
                      style={{
                        padding: '3px 8px',
                        borderRadius: '5px',
                        background: 'var(--red-light)',
                        color: 'var(--red-dark)',
                        border: 'none',
                        fontSize: '10px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      Retry
                    </button>
                  )}
                </div>

                {/* Credential input inline */}
                {needsCreds && step.credentialFields && (
                  <CredentialInput
                    stepId={step.id}
                    fields={step.credentialFields}
                    values={localCreds[step.id] || {}}
                    onChange={(key, val) => updateCred(step.id, key, val)}
                    onConnect={() => onSubmitCredentials(step.id, localCreds[step.id] || {})}
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* Right: Execution log (65%) */}
        <div style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          background: '#0f0e11',
          minWidth: 0,
        }}>
          {/* Log header */}
          <div style={{
            padding: '12px 20px',
            borderBottom: '1px solid rgba(255,255,255,0.06)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            flexShrink: 0,
          }}>
            <div style={{ display: 'flex', gap: '6px' }}>
              {['#ff5f57', '#ffbd2e', '#28c840'].map((c, i) => (
                <div key={i} style={{ width: '10px', height: '10px', borderRadius: '50%', background: c }} />
              ))}
            </div>
            <span style={{ fontSize: '12px', color: 'rgba(255,255,255,0.35)', fontFamily: 'var(--mono)', marginLeft: '6px' }}>
              nexus-setup — configuration log
            </span>
          </div>

          {/* Log lines */}
          <div
            ref={logRef}
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: '20px',
              fontFamily: 'var(--mono)',
              fontSize: '13px',
              lineHeight: 1.6,
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
            }}
          >
            {steps.flatMap(step =>
              step.logLines.map(line => {
                const ts = new Date(line.timestamp).toLocaleTimeString('en-US', { hour12: false });
                return (
                  <div key={line.id} style={{ display: 'flex', gap: '12px', alignItems: 'baseline' }}>
                    <span style={{ color: 'rgba(255,255,255,0.2)', fontSize: '11px', flexShrink: 0, userSelect: 'none' }}>
                      {ts}
                    </span>
                    <span style={{ color: LOG_COLORS[line.type] || '#a0a0a0', wordBreak: 'break-all' }}>
                      {line.type === 'success' ? '✓ ' : line.type === 'error' ? '✗ ' : line.type === 'warn' ? '⚠ ' : '› '}
                      {line.text}
                    </span>
                  </div>
                );
              })
            )}

            {overallStatus === 'idle' && steps.length > 0 && (
              <div style={{ color: 'rgba(255,255,255,0.25)', fontSize: '12px', marginTop: '8px' }}>
                Waiting to start...
              </div>
            )}

            {overallStatus === 'done' && (
              <div style={{ color: '#22c55e', fontWeight: 700, marginTop: '12px' }}>
                ✓ All steps completed successfully.
              </div>
            )}

            {/* Blinking cursor */}
            {overallStatus === 'running' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '4px' }}>
                <span style={{ color: 'rgba(255,255,255,0.4)' }}>›</span>
                <div style={{
                  width: '8px',
                  height: '14px',
                  background: 'rgba(255,255,255,0.5)',
                  animation: 'pulse 1s ease-in-out infinite',
                }} />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
