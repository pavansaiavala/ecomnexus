import { useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown, ChevronRight, Zap, Clock, Settings } from 'lucide-react';
import type { ConfigPlan } from '../../contexts/OnboardingContext';

interface ConfigPlanPreviewProps {
  plan: ConfigPlan | null;
  onStart: () => void;
  onBack: () => void;
  isGenerating: boolean;
}

function SkeletonCard() {
  return (
    <div style={{
      background: 'var(--bg)',
      border: '1px solid var(--border)',
      borderRadius: '12px',
      padding: '20px',
      marginBottom: '12px',
    }}>
      <div className="nx-skeleton" style={{ width: '40%', height: '16px', borderRadius: '6px', marginBottom: '12px' }} />
      <div className="nx-skeleton" style={{ width: '100%', height: '12px', borderRadius: '6px', marginBottom: '8px' }} />
      <div className="nx-skeleton" style={{ width: '80%', height: '12px', borderRadius: '6px' }} />
    </div>
  );
}

const STATUS_BADGE: Record<string, { label: string; bg: string; color: string }> = {
  auto: { label: 'AUTO', bg: 'var(--green-light)', color: 'var(--green-dark)' },
  input_needed: { label: 'INPUT', bg: 'var(--blue-light)', color: 'var(--blue-dark)' },
  optional: { label: 'OPTIONAL', bg: 'var(--bg-tertiary)', color: 'var(--text-muted)' },
};

export default function ConfigPlanPreview({ plan, onStart, onBack, isGenerating }: ConfigPlanPreviewProps) {
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set(['store', 'finance']));

  const toggleGroup = (id: string) => {
    setExpandedGroups(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      zIndex: 10000,
      background: 'var(--bg)',
      overflowY: 'auto',
      display: 'flex',
      flexDirection: 'column',
    }}>
      {/* Header */}
      <div style={{
        padding: '28px 40px 24px',
        borderBottom: '1px solid var(--border)',
        background: 'var(--bg)',
        position: 'sticky',
        top: 0,
        zIndex: 10,
      }}>
        <div style={{ maxWidth: '720px', margin: '0 auto' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
            <div>
              <p style={{
                fontSize: '11px',
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: 'var(--purple)',
                marginBottom: '6px',
              }}>
                Your Configuration Plan
              </p>
              <h1 style={{ fontSize: '26px', fontWeight: 800, letterSpacing: '-0.4px', color: 'var(--text-primary)' }}>
                Here's what we'll configure
              </h1>
            </div>

            {/* Summary stats */}
            {plan && !isGenerating && (
              <div style={{ display: 'flex', gap: '20px', flexShrink: 0 }}>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.5px' }}>
                    {plan.totalSteps}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 500 }}>total steps</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--green-dark)', letterSpacing: '-0.5px' }}>
                    {plan.autoSteps}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 500 }}>automatic</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--purple)', letterSpacing: '-0.5px' }}>
                    {plan.estimatedMinutes}m
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 500 }}>estimated</div>
                </div>
              </div>
            )}
          </div>

          {/* Meta chips */}
          {plan && !isGenerating && (
            <div style={{ display: 'flex', gap: '8px', marginTop: '14px', flexWrap: 'wrap' }}>
              <span style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '4px 10px',
                borderRadius: '20px',
                background: 'var(--green-light)',
                color: 'var(--green-dark)',
                fontSize: '12px',
                fontWeight: 600,
              }}>
                <Zap size={11} /> {plan.autoSteps} steps automatic
              </span>
              {plan.inputSteps > 0 && (
                <span style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '4px 10px',
                  borderRadius: '20px',
                  background: 'var(--blue-light)',
                  color: 'var(--blue-dark)',
                  fontSize: '12px',
                  fontWeight: 600,
                }}>
                  <Settings size={11} /> {plan.inputSteps} need your input
                </span>
              )}
              <span style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '4px 10px',
                borderRadius: '20px',
                background: 'var(--bg-secondary)',
                color: 'var(--text-secondary)',
                fontSize: '12px',
                fontWeight: 600,
              }}>
                <Clock size={11} /> ~{plan.estimatedMinutes} minutes
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Content */}
      <div style={{ flex: 1, padding: '32px 40px', maxWidth: '760px', margin: '0 auto', width: '100%' }}>
        {isGenerating || !plan ? (
          <>
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </>
        ) : (
          plan.groups.map(group => {
            const isOpen = expandedGroups.has(group.id);
            return (
              <div
                key={group.id}
                style={{
                  background: 'var(--bg)',
                  border: '1px solid var(--border)',
                  borderRadius: '12px',
                  marginBottom: '12px',
                  overflow: 'hidden',
                }}
              >
                {/* Group header */}
                <button
                  onClick={() => toggleGroup(group.id)}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '16px 20px',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    borderBottom: isOpen ? '1px solid var(--border-light)' : 'none',
                    textAlign: 'left',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '8px',
                      background: 'var(--purple-soft)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'var(--purple)',
                      fontSize: '14px',
                      fontWeight: 700,
                      flexShrink: 0,
                    }}>
                      {group.icon.charAt(0)}
                    </div>
                    <div>
                      <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>
                        {group.name}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {group.items.length} configuration {group.items.length === 1 ? 'step' : 'steps'}
                      </div>
                    </div>
                  </div>
                  {isOpen ? <ChevronDown size={16} color="var(--text-muted)" /> : <ChevronRight size={16} color="var(--text-muted)" />}
                </button>

                {/* Group items */}
                {isOpen && (
                  <div>
                    {group.items.map((item, idx) => {
                      const badge = STATUS_BADGE[item.status] || STATUS_BADGE.auto;
                      return (
                        <div
                          key={item.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '12px',
                            padding: '14px 20px',
                            borderBottom: idx < group.items.length - 1 ? '1px solid var(--border-light)' : 'none',
                          }}
                        >
                          <div style={{
                            width: '28px',
                            height: '28px',
                            borderRadius: '7px',
                            background: 'var(--bg-secondary)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            color: 'var(--text-secondary)',
                            fontSize: '13px',
                          }}>
                            {item.icon.charAt(0)}
                          </div>

                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '2px' }}>
                              {item.title}
                            </div>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                              {item.description}
                            </div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                            <span style={{
                              fontSize: '10px',
                              fontWeight: 700,
                              padding: '3px 7px',
                              borderRadius: '4px',
                              background: badge.bg,
                              color: badge.color,
                              letterSpacing: '0.04em',
                            }}>
                              {badge.label}
                            </span>
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                              ~{item.estimatedSeconds}s
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Sticky bottom CTA */}
      <div style={{
        position: 'sticky',
        bottom: 0,
        background: 'rgba(255,255,255,0.95)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        borderTop: '1px solid var(--border)',
        padding: '16px 40px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '16px',
      }}>
        <button
          onClick={onBack}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            color: 'var(--text-muted)',
            fontSize: '13px',
            fontWeight: 500,
          }}
        >
          <ArrowLeft size={14} /> Back to questions
        </button>

        <button
          className="nx-btn nx-btn-primary nx-btn-lg"
          onClick={onStart}
          disabled={isGenerating || !plan}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '12px 28px',
            fontSize: '15px',
            fontWeight: 700,
            borderRadius: '10px',
          }}
        >
          Start Setup
          <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
}
