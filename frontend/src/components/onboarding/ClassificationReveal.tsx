import { ArrowRight, Globe, Package, MapPin } from 'lucide-react';
import type { BusinessProfile } from '../../contexts/OnboardingContext';

interface ClassificationRevealProps {
  profile: BusinessProfile;
  onContinue: () => void;
}

const ARCHETYPE_DESCRIPTIONS: Record<string, string> = {
  d2c_brand: 'Direct-to-consumer brand with website-first approach',
  marketplace_seller: 'Multi-marketplace operations with channel sync',
  wholesale_distributor: 'B2B wholesale with bulk order management',
  omnichannel_retail: 'Unified commerce across all channels',
  dropshipper: 'Asset-light dropshipping with supplier integrations',
  subscription_box: 'Recurring subscription commerce',
  unknown: 'Custom commerce configuration',
};

export default function ClassificationReveal({ profile, onContinue }: ClassificationRevealProps) {
  return (
    <>
      <style>{`
        @keyframes fadeInUp {
          from {
            opacity: 0;
            transform: translateY(20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        .cr-headline { animation: fadeInUp 0.45s ease both; }
        .cr-hero { animation: fadeInUp 0.45s 0.15s ease both; opacity: 0; }
        .cr-insights { animation: fadeInUp 0.45s 0.3s ease both; opacity: 0; }
        .cr-cta { animation: fadeInUp 0.45s 0.5s ease both; opacity: 0; }
      `}</style>

      <div style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10000,
        background: 'var(--bg)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
      }}>
        <div style={{
          width: '100%',
          maxWidth: '600px',
          display: 'flex',
          flexDirection: 'column',
          gap: '28px',
        }}>
          {/* Headline */}
          <div className="cr-headline" style={{ textAlign: 'center' }}>
            <p style={{
              fontSize: '11px',
              fontWeight: 700,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              color: 'var(--purple)',
              marginBottom: '8px',
            }}>
              Analysis Complete
            </p>
            <h2 style={{
              fontSize: '28px',
              fontWeight: 800,
              color: 'var(--text-primary)',
              letterSpacing: '-0.5px',
              lineHeight: 1.2,
            }}>
              We've identified your business type
            </h2>
          </div>

          {/* Hero card */}
          <div
            className="cr-hero"
            style={{
              background: 'var(--grad-sun-veggie)',
              borderRadius: '16px',
              padding: '28px 32px',
              color: '#fff',
              textAlign: 'center',
              boxShadow: '0 8px 32px rgba(200, 64, 10, 0.25)',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            <div style={{
              position: 'absolute',
              top: '-60px',
              right: '-60px',
              width: '200px',
              height: '200px',
              background: 'radial-gradient(circle, rgba(255,255,255,0.15), transparent 60%)',
              pointerEvents: 'none',
            }} />
            <div style={{
              width: '60px',
              height: '60px',
              borderRadius: '50%',
              background: 'rgba(255,255,255,0.2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 16px',
            }}>
              <Globe size={28} color="#fff" />
            </div>
            <h3 style={{ fontSize: '26px', fontWeight: 800, letterSpacing: '-0.5px', marginBottom: '8px' }}>
              {profile.archetypeLabel}
            </h3>
            <p style={{ fontSize: '14px', opacity: 0.85, lineHeight: 1.5 }}>
              {ARCHETYPE_DESCRIPTIONS[profile.archetype] || ARCHETYPE_DESCRIPTIONS.unknown}
            </p>
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              marginTop: '16px',
              padding: '6px 14px',
              background: 'rgba(255,255,255,0.2)',
              borderRadius: '20px',
              fontSize: '13px',
              fontWeight: 600,
            }}>
              Complexity: {profile.complexityLevel.charAt(0).toUpperCase() + profile.complexityLevel.slice(1)}
              <span style={{ fontSize: '12px', opacity: 0.75 }}>({profile.complexityScore}/100)</span>
            </div>
          </div>

          {/* Insight cards */}
          <div className="cr-insights" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
            <div style={{
              background: 'var(--bg)',
              border: '1px solid var(--border)',
              borderRadius: '12px',
              padding: '16px',
              textAlign: 'center',
            }}>
              <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '6px' }}>
                Channels
              </div>
              <div style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                background: 'var(--blue-light)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 8px',
              }}>
                <Globe size={16} color="var(--blue-dark)" />
              </div>
              <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)' }}>
                {profile.channelsDetected.length || 1}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>detected</div>
            </div>

            <div style={{
              background: 'var(--bg)',
              border: '1px solid var(--border)',
              borderRadius: '12px',
              padding: '16px',
              textAlign: 'center',
            }}>
              <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '6px' }}>
                Modules
              </div>
              <div style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                background: 'var(--purple-soft)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 8px',
              }}>
                <Package size={16} color="var(--purple-dark)" />
              </div>
              <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)' }}>
                {profile.modulesActivating.length}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>activating</div>
            </div>

            <div style={{
              background: 'var(--bg)',
              border: '1px solid var(--border)',
              borderRadius: '12px',
              padding: '16px',
              textAlign: 'center',
            }}>
              <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '6px' }}>
                Setup Type
              </div>
              <div style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                background: 'var(--green-light)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 8px',
              }}>
                <MapPin size={16} color="var(--green-dark)" />
              </div>
              <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>
                {profile.complexityLevel.charAt(0).toUpperCase() + profile.complexityLevel.slice(1)}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>configuration</div>
            </div>
          </div>

          {/* CTA */}
          <div className="cr-cta" style={{ display: 'flex', justifyContent: 'center' }}>
            <button
              className="nx-btn nx-btn-primary nx-btn-lg"
              onClick={onContinue}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '14px 32px',
                fontSize: '15px',
                borderRadius: '12px',
                fontWeight: 700,
              }}
            >
              Here's your recommended setup
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
