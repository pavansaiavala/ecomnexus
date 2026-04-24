import { cn } from '../../lib/utils';
import { TrendingUp, TrendingDown } from 'lucide-react';

interface MetricRowProps {
  metrics: {
    label: string;
    value: string;
    change?: { value: number; label: string };
  }[];
  className?: string;
}

interface MetricItemProps {
  label: string;
  value: string;
  change?: { value: number; label: string };
  large?: boolean;
}

// New industrial metric display - horizontal row instead of hero cards
export function MetricRow({ metrics, className }: MetricRowProps) {
  return (
    <div
      className={cn('metric-row', className)}
      style={{
        display: 'flex',
        gap: '32px',
        padding: '16px 0',
        borderBottom: '1px solid var(--border-light)',
        overflowX: 'auto',
      }}
    >
      {metrics.map((metric, index) => (
        <MetricItem
          key={index}
          label={metric.label}
          value={metric.value}
          change={metric.change}
        />
      ))}
    </div>
  );
}

function MetricItem({ label, value, change, large = false }: MetricItemProps) {
  const isPositive = change && change.value >= 0;

  return (
    <div style={{ minWidth: large ? '160px' : '120px' }}>
      <div
        style={{
          fontSize: '11px',
          fontWeight: 500,
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          color: 'var(--text-muted)',
          marginBottom: '2px',
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontFamily: 'var(--font-heading)',
          fontSize: large ? '28px' : '22px',
          fontWeight: 600,
          letterSpacing: '-0.02em',
          color: 'var(--text-primary)',
          lineHeight: 1.2,
        }}
      >
        {value}
      </div>
      {change && (
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            fontSize: '11px',
            fontWeight: 500,
            marginTop: '4px',
            color: isPositive ? 'var(--green)' : 'var(--red)',
          }}
        >
          {isPositive ? (
            <TrendingUp style={{ width: 12, height: 12 }} aria-hidden="true" />
          ) : (
            <TrendingDown style={{ width: 12, height: 12 }} aria-hidden="true" />
          )}
          <span>
            {isPositive ? '+' : ''}{change.value}% {change.label}
          </span>
        </div>
      )}
    </div>
  );
}

// Deprecated: Old hero metric card - kept for compatibility but restyled
interface KPICardProps {
  label: string;
  value: string;
  icon: React.ReactNode;
  trend?: { value: number; label: string };
  className?: string;
}

export default function KPICard({ label, value, icon, trend, className }: KPICardProps) {
  const isPositive = trend && trend.value >= 0;

  return (
    <div
      className={cn('animate-fade-in', className)}
      style={{
        background: 'var(--bg-elevated)',
        border: '1px solid var(--border-light)',
        borderRadius: 'var(--radius)',
        padding: '16px',
        transition: 'border-color 0.15s ease',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <div style={{ flex: 1 }}>
          <p
            style={{
              fontSize: '11px',
              fontWeight: 500,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: 'var(--text-muted)',
            }}
          >
            {label}
          </p>
          <p
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: '24px',
              fontWeight: 600,
              color: 'var(--text-primary)',
              marginTop: '4px',
              letterSpacing: '-0.02em',
            }}
          >
            {value}
          </p>
          {trend && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '6px' }}>
              {isPositive ? (
                <TrendingUp style={{ width: 12, height: 12, color: 'var(--green)' }} aria-hidden="true" />
              ) : (
                <TrendingDown style={{ width: 12, height: 12, color: 'var(--red)' }} aria-hidden="true" />
              )}
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 500,
                  color: isPositive ? 'var(--green)' : 'var(--red)',
                }}
              >
                {isPositive ? '+' : ''}{trend.value}%
              </span>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{trend.label}</span>
            </div>
          )}
        </div>
        <div
          aria-hidden="true"
          style={{
            width: '32px',
            height: '32px',
            borderRadius: 'var(--radius-xs)',
            background: 'var(--bg-secondary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--text-muted)',
          }}
        >
          {icon}
        </div>
      </div>
    </div>
  );
}
