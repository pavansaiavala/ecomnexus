import { CheckCircle, Package, ShoppingBag, Globe, Truck, RefreshCw, Receipt, Zap, ArrowRight } from 'lucide-react';

interface CompletionStats {
  modulesConfigured: number;
  integrationsConnected: number;
  workflowsCreated: number;
}

interface CompletionScreenProps {
  stats: CompletionStats;
  onGoToDashboard: () => void;
  onTakeTour: () => void;
}

const MODULE_HEALTH = [
  { id: 'inventory', name: 'Inventory', icon: Package, color: 'var(--accent-soft)', iconColor: 'var(--accent)' },
  { id: 'orders', name: 'Orders', icon: ShoppingBag, color: 'var(--green-soft)', iconColor: 'var(--green-dark)' },
  { id: 'channels', name: 'Channels', icon: Globe, color: 'var(--blue-soft)', iconColor: 'var(--blue-dark)' },
  { id: 'logistics', name: 'Logistics', icon: Truck, color: 'var(--teal-soft)', iconColor: 'var(--teal-dark)' },
  { id: 'sync', name: 'Sync', icon: RefreshCw, color: 'var(--accent-soft)', iconColor: 'var(--accent)' },
  { id: 'finance', name: 'Finance', icon: Receipt, color: 'var(--green-soft)', iconColor: 'var(--green-dark)' },
  { id: 'automation', name: 'Automation', icon: Zap, color: 'var(--blue-soft)', iconColor: 'var(--blue-dark)' },
  { id: 'analytics', name: 'Analytics', icon: Package, color: 'var(--teal-soft)', iconColor: 'var(--teal-dark)' },
];

export default function CompletionScreen({ stats, onGoToDashboard, onTakeTour }: CompletionScreenProps) {
  const handleGoToDashboard = () => {
    localStorage.setItem('nx_onboarding_complete', '1');
    onGoToDashboard();
  };

  return (
    <>
      <style>{`
        @keyframes scaleIn {
          0% { transform: scale(0.4); opacity: 0; }
          60% { transform: scale(1.15); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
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
        .cs-check { animation: scaleIn 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) both; }
        .cs-headline { animation: fadeInUp 0.5s 0.2s ease both; opacity: 0; }
        .cs-stats { animation: fadeInUp 0.5s 0.35s ease both; opacity: 0; }
        .cs-modules { animation: fadeInUp 0.5s 0.5s ease both; opacity: 0; }
        .cs-actions { animation: fadeInUp 0.5s 0.65s ease both; opacity: 0; }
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
        overflowY: 'auto',
      }}>
        <div style={{
          width: '100%',
          maxWidth: '560px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '28px',
          textAlign: 'center',
        }}>
          {/* Big checkmark */}
          <div
            className="cs-check"
            style={{
              width: '80px',
              height: '80px',
              borderRadius: '50%',
              background: 'var(--green-light)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <CheckCircle size={42} color="var(--green-dark)" />
          </div>

          {/* Headline */}
          <div className="cs-headline">
            <h1 style={{
              fontSize: '32px',
              fontWeight: 800,
              color: 'var(--text-primary)',
              letterSpacing: '-0.8px',
              marginBottom: '8px',
            }}>
              Your Nexus is ready!
            </h1>
            <p style={{ fontSize: '15px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Everything has been configured and optimized for your business.
            </p>
          </div>

          {/* Stats pills */}
          <div className="cs-stats" style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', justifyContent: 'center' }}>
            {[
              { value: stats.modulesConfigured, label: 'Modules Configured' },
              { value: stats.integrationsConnected, label: 'Integrations Connected' },
              { value: stats.workflowsCreated, label: 'Workflows Created' },
            ].map(stat => (
              <div
                key={stat.label}
                style={{
                  padding: '12px 20px',
                  borderRadius: '12px',
                  background: 'var(--bg-secondary)',
                  border: '1px solid var(--border)',
                  textAlign: 'center',
                  minWidth: '130px',
                }}
              >
                <div style={{ fontSize: '26px', fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.5px', lineHeight: 1 }}>
                  {stat.value}
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', fontWeight: 500 }}>
                  {stat.label}
                </div>
              </div>
            ))}
          </div>

          {/* Module health grid */}
          <div className="cs-modules" style={{ width: '100%' }}>
            <p style={{
              fontSize: '11px',
              fontWeight: 700,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: 'var(--text-muted)',
              marginBottom: '12px',
            }}>
              Module Health
            </p>
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4, 1fr)',
              gap: '10px',
            }}>
              {MODULE_HEALTH.map(mod => {
                const Icon = mod.icon;
                return (
                  <div
                    key={mod.id}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '14px 8px',
                      background: 'var(--bg)',
                      borderRadius: '10px',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div style={{
                      width: '34px',
                      height: '34px',
                      borderRadius: '9px',
                      background: mod.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                      <Icon size={16} color={mod.iconColor} />
                    </div>
                    <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-secondary)', lineHeight: 1.2 }}>
                      {mod.name}
                    </div>
                    <div style={{
                      width: '6px',
                      height: '6px',
                      borderRadius: '50%',
                      background: 'var(--green)',
                    }} />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Action buttons */}
          <div className="cs-actions" style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <button
              className="nx-btn nx-btn-primary nx-btn-block nx-btn-lg"
              onClick={handleGoToDashboard}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                padding: '14px 24px',
                fontSize: '15px',
                fontWeight: 700,
                borderRadius: '12px',
              }}
            >
              Go to Dashboard
              <ArrowRight size={16} />
            </button>
            <button
              onClick={onTakeTour}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                padding: '12px 24px',
                fontSize: '14px',
                fontWeight: 600,
                borderRadius: '12px',
                background: 'none',
                border: '1.5px solid var(--border)',
                color: 'var(--text-secondary)',
                cursor: 'pointer',
                transition: 'all 0.15s',
              }}
              onMouseEnter={e => {
                (e.currentTarget as HTMLButtonElement).style.background = 'var(--bg-secondary)';
              }}
              onMouseLeave={e => {
                (e.currentTarget as HTMLButtonElement).style.background = 'none';
              }}
            >
              Show me around
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
