import { useEffect, useRef, useState } from 'react';
import { Package, ShoppingBag, Truck, RefreshCw, Store, Globe } from 'lucide-react';
import type { BusinessProfile } from '../../contexts/OnboardingContext';

interface BusinessProfilePanelProps {
  profile: BusinessProfile;
  isVisible: boolean;
}

function SkeletonLine({ width = '100%', height = 14, radius = 6 }: { width?: string | number; height?: number; radius?: number }) {
  return (
    <div
      className="nx-skeleton"
      style={{ width, height: `${height}px`, borderRadius: `${radius}px`, marginBottom: '8px' }}
    />
  );
}

const MODULE_ICONS: Record<string, React.ReactNode> = {
  inventory: <Package size={14} />,
  orders: <ShoppingBag size={14} />,
  logistics: <Truck size={14} />,
  channels: <RefreshCw size={14} />,
  marketplace: <Store size={14} />,
  website: <Globe size={14} />,
};

const COMPLEXITY_LABELS: Record<string, { label: string; color: string; bg: string }> = {
  simple: { label: 'Simple', color: 'var(--green-dark)', bg: 'var(--green-light)' },
  moderate: { label: 'Moderate', color: 'var(--blue-dark)', bg: 'var(--blue-light)' },
  complex: { label: 'Complex', color: 'var(--purple-dark)', bg: 'var(--purple-light)' },
  enterprise: { label: 'Enterprise', color: 'var(--purple-dark)', bg: 'var(--purple-soft)' },
};

function ComplexityBar({ score }: { score: number }) {
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
        <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          Complexity Score
        </span>
        <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-primary)' }}>
          {score}/100
        </span>
      </div>
      <div style={{ height: '6px', background: 'var(--bg-tertiary)', borderRadius: '3px', overflow: 'hidden' }}>
        <div style={{
          height: '100%',
          width: `${score}%`,
          background: 'var(--grad-sun-veggie)',
          borderRadius: '3px',
          transition: 'width 0.8s ease',
        }} />
      </div>
    </div>
  );
}

export default function BusinessProfilePanel({ profile, isVisible }: BusinessProfilePanelProps) {
  const prevProfileRef = useRef(profile);
  const [flashIds, setFlashIds] = useState<Set<string>>(new Set());

  // Flash changed elements
  useEffect(() => {
    if (!isVisible) return;
    const prev = prevProfileRef.current;
    const changed = new Set<string>();

    if (prev.archetype !== profile.archetype) changed.add('archetype');
    if (prev.complexityScore !== profile.complexityScore) changed.add('complexity');
    if (prev.channelsDetected.length !== profile.channelsDetected.length) changed.add('channels');
    if (prev.modulesActivating.length !== profile.modulesActivating.length) changed.add('modules');

    if (changed.size > 0) {
      setFlashIds(changed);
      const t = setTimeout(() => setFlashIds(new Set()), 800);
      prevProfileRef.current = profile;
      return () => clearTimeout(t);
    }
    prevProfileRef.current = profile;
  }, [profile, isVisible]);

  const flash = (id: string) => flashIds.has(id) ? {
    transition: 'background 0.3s ease',
    background: 'rgba(124, 58, 237, 0.06)',
    borderRadius: '8px',
  } : {};

  if (!isVisible) {
    return (
      <div style={{
        width: '40%',
        borderLeft: '1px solid var(--border)',
        padding: '28px 24px',
        background: 'var(--bg-secondary)',
        height: '100%',
        overflowY: 'auto',
      }}>
        <SkeletonLine width="60%" height={12} />
        <div style={{ marginBottom: '20px' }} />
        <SkeletonLine width="90%" height={80} radius={12} />
        <div style={{ marginBottom: '16px' }} />
        <SkeletonLine width="100%" height={40} radius={8} />
        <div style={{ marginBottom: '16px' }} />
        <SkeletonLine width="80%" height={12} />
        <SkeletonLine width="60%" height={12} />
        <SkeletonLine width="70%" height={12} />
      </div>
    );
  }

  const complexityInfo = COMPLEXITY_LABELS[profile.complexityLevel] || COMPLEXITY_LABELS.simple;

  return (
    <div style={{
      width: '40%',
      borderLeft: '1px solid var(--border)',
      padding: '28px 24px',
      background: 'var(--bg-secondary)',
      height: '100%',
      overflowY: 'auto',
      display: 'flex',
      flexDirection: 'column',
      gap: '20px',
    }}>
      {/* Header */}
      <div>
        <p style={{
          fontSize: '10px',
          fontWeight: 700,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          color: 'var(--text-muted)',
          marginBottom: '4px',
        }}>
          What we're setting up for you
        </p>
      </div>

      {/* Archetype card */}
      <div style={{ ...flash('archetype') }}>
        {profile.archetype !== 'unknown' ? (
          <div style={{
            background: 'var(--grad-sun-veggie)',
            borderRadius: '12px',
            padding: '16px',
            color: '#fff',
          }}>
            <div style={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', opacity: 0.8, marginBottom: '4px' }}>
              Business Type Detected
            </div>
            <div style={{ fontSize: '20px', fontWeight: 800, letterSpacing: '-0.3px' }}>
              {profile.archetypeLabel}
            </div>
            <div style={{
              marginTop: '8px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '3px 10px',
              background: 'rgba(255,255,255,0.2)',
              borderRadius: '20px',
              fontSize: '11px',
              fontWeight: 600,
            }}>
              <span style={{
                width: '6px',
                height: '6px',
                borderRadius: '50%',
                background: complexityInfo.color === 'var(--green-dark)' ? '#86efac' : '#fff',
              }} />
              {complexityInfo.label} Setup
            </div>
          </div>
        ) : (
          <div style={{
            background: 'var(--bg-tertiary)',
            borderRadius: '12px',
            padding: '16px',
            border: '1px dashed var(--border)',
          }}>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center' }}>
              Answer questions to see your profile...
            </div>
          </div>
        )}
      </div>

      {/* Complexity gauge */}
      {profile.complexityScore > 0 && (
        <div style={{ padding: '14px', background: 'var(--bg)', borderRadius: '10px', border: '1px solid var(--border)', ...flash('complexity') }}>
          <ComplexityBar score={profile.complexityScore} />
        </div>
      )}

      {/* Channels detected */}
      {profile.channelsDetected.length > 0 && (
        <div style={{ ...flash('channels') }}>
          <p style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Channels Detected
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            {profile.channelsDetected.map(ch => (
              <span
                key={ch.id}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '4px 10px',
                  borderRadius: '20px',
                  background: 'var(--bg)',
                  border: '1px solid var(--border)',
                  fontSize: '12px',
                  fontWeight: 600,
                  color: 'var(--text-primary)',
                }}
              >
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--purple)' }} />
                {ch.name}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Modules activating */}
      {profile.modulesActivating.length > 0 && (
        <div style={{ ...flash('modules') }}>
          <p style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Modules Activating
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {profile.modulesActivating.map(mod => (
              <div
                key={mod.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '10px 12px',
                  background: 'var(--bg)',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                }}
              >
                <div style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '8px',
                  background: 'var(--purple-soft)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--purple)',
                  flexShrink: 0,
                }}>
                  {MODULE_ICONS[mod.id] || <Package size={14} />}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>{mod.name}</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{mod.reason}</div>
                </div>
                <div style={{
                  width: '7px',
                  height: '7px',
                  borderRadius: '50%',
                  background: mod.status === 'active' ? 'var(--green)' : mod.status === 'activating' ? 'var(--purple)' : 'var(--text-muted)',
                  flexShrink: 0,
                }} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Insights */}
      {profile.insights.length > 0 && (
        <div>
          {profile.insights.map((ins, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 0', fontSize: '12px', color: 'var(--text-secondary)' }}>
              <span style={{ color: 'var(--purple)' }}>✦</span>
              {ins.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
