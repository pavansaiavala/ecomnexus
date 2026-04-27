import { Sparkles, Clock, ArrowRight } from 'lucide-react';

interface WelcomeScreenProps {
  onStart: () => void;
  onManualSetup: () => void;
}

export default function WelcomeScreen({ onStart, onManualSetup }: WelcomeScreenProps) {
  return (
    <>
      <style>{`
        @keyframes pulseRing {
          0% { box-shadow: 0 0 0 0 rgba(217, 119, 6, 0.4); }
          70% { box-shadow: 0 0 0 8px rgba(217, 119, 6, 0); }
          100% { box-shadow: 0 0 0 0 rgba(217, 119, 6, 0); }
        }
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
        .welcome-avatar {
          animation: pulseRing 2s ease-out infinite;
        }
        .welcome-card {
          animation: fadeInUp 0.5s ease both;
        }
        .welcome-headline {
          animation: fadeInUp 0.5s 0.1s ease both;
          opacity: 0;
        }
        .welcome-sub {
          animation: fadeInUp 0.5s 0.2s ease both;
          opacity: 0;
        }
        .welcome-badge {
          animation: fadeInUp 0.5s 0.3s ease both;
          opacity: 0;
        }
        .welcome-cta {
          animation: fadeInUp 0.5s 0.4s ease both;
          opacity: 0;
        }
        .welcome-manual {
          animation: fadeInUp 0.5s 0.5s ease both;
          opacity: 0;
        }
      `}</style>

      <div style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10000,
        background: 'linear-gradient(135deg, #f5f3ff 0%, #ede9fe 40%, #dbeafe 100%)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
      }}>
        <div
          className="welcome-card"
          style={{
            width: '100%',
            maxWidth: '480px',
            background: 'var(--bg-elevated)',
            borderRadius: 'var(--radius)',
            border: '1px solid var(--border)',
            padding: '48px 40px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: '20px',
          }}
        >
          {/* Zeron avatar */}
          <div
            className="welcome-avatar"
            style={{
              width: '80px',
              height: '80px',
              borderRadius: '50%',
              background: 'var(--grad-sun-veggie)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Sparkles size={36} color="#fff" />
          </div>

          {/* Headline */}
          <div className="welcome-headline">
            <h1 style={{
              fontSize: '32px',
              fontWeight: 800,
              color: 'var(--text-primary)',
              letterSpacing: '-0.8px',
              lineHeight: 1.15,
              marginBottom: '10px',
            }}>
              Let's set up your<br />commerce engine
            </h1>
            <p className="welcome-sub" style={{
              fontSize: '16px',
              color: 'var(--text-secondary)',
              lineHeight: 1.5,
            }}>
              Answer a few questions — we'll configure everything
            </p>
          </div>

          {/* Time badge */}
          <div
            className="welcome-badge"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 14px',
              borderRadius: '20px',
              background: 'var(--accent-soft)',
              border: '1px solid var(--accent-light)',
              fontSize: '13px',
              fontWeight: 600,
              color: 'var(--accent)',
            }}
          >
            <Clock size={14} />
            ~8 minutes
          </div>

          {/* What we'll configure chips */}
          <div style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px',
            justifyContent: 'center',
          }}>
            {['Store Settings', 'Inventory', 'Orders', 'Channels', 'Finance'].map(label => (
              <span
                key={label}
                style={{
                  padding: '4px 12px',
                  borderRadius: '20px',
                  background: 'var(--bg-secondary)',
                  fontSize: '12px',
                  fontWeight: 500,
                  color: 'var(--text-muted)',
                  border: '1px solid var(--border)',
                }}
              >
                {label}
              </span>
            ))}
          </div>

          {/* CTA */}
          <div className="welcome-cta" style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <button
              className="nx-btn nx-btn-primary nx-btn-block nx-btn-lg"
              onClick={onStart}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                fontSize: '16px',
                fontWeight: 700,
                padding: '14px 24px',
                borderRadius: '12px',
              }}
            >
              Start Setup
              <ArrowRight size={18} />
            </button>
          </div>

          {/* Manual link */}
          <button
            className="welcome-manual"
            onClick={onManualSetup}
            style={{
              background: 'none',
              border: 'none',
              fontSize: '13px',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              textDecoration: 'underline',
              textUnderlineOffset: '3px',
              padding: '4px',
            }}
          >
            I'll do it manually
          </button>
        </div>
      </div>
    </>
  );
}
