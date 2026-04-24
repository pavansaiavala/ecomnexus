import { cn } from '../../lib/utils';

interface BadgeProps {
  children: React.ReactNode;
  variant?: 'default' | 'accent' | 'green' | 'red' | 'amber' | 'blue' | 'teal';
  size?: 'sm' | 'md';
  dot?: boolean;
  className?: string;
}

const variantStyles: Record<string, { bg: string; color: string; dot: string; border: string }> = {
  default: {
    bg: 'var(--bg-secondary)',
    color: 'var(--text-secondary)',
    dot: 'var(--text-muted)',
    border: 'var(--border-light)',
  },
  accent: {
    bg: 'var(--accent-soft)',
    color: 'var(--accent-dark)',
    dot: 'var(--accent)',
    border: 'var(--accent-light)',
  },
  green: {
    bg: 'var(--green-soft)',
    color: 'var(--green-dark)',
    dot: 'var(--green)',
    border: 'var(--green-light)',
  },
  red: {
    bg: 'var(--red-soft)',
    color: 'var(--red-dark)',
    dot: 'var(--red)',
    border: 'var(--red-light)',
  },
  amber: {
    bg: 'var(--accent-soft)',
    color: 'var(--accent-dark)',
    dot: 'var(--accent)',
    border: 'var(--accent-light)',
  },
  blue: {
    bg: 'var(--blue-soft)',
    color: 'var(--blue-dark)',
    dot: 'var(--blue)',
    border: 'var(--blue-light)',
  },
  teal: {
    bg: 'var(--secondary-soft)',
    color: 'var(--secondary-dark)',
    dot: 'var(--secondary)',
    border: 'var(--secondary-light)',
  },
};

export function Badge({
  children,
  variant = 'default',
  size = 'md',
  dot = false,
  className
}: BadgeProps) {
  const styles = variantStyles[variant];

  return (
    <span
      className={cn('badge', className)}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        padding: size === 'sm' ? '1px 6px' : '2px 8px',
        borderRadius: 'var(--radius-xs)',
        fontSize: size === 'sm' ? '10px' : '11px',
        fontWeight: 500,
        fontFamily: 'var(--mono)',
        letterSpacing: '0.02em',
        background: styles.bg,
        color: styles.color,
        border: `1px solid ${styles.border}`,
      }}
    >
      {dot && (
        <span
          aria-hidden="true"
          style={{
            width: '4px',
            height: '4px',
            borderRadius: '50%',
            background: styles.dot,
          }}
        />
      )}
      {children}
    </span>
  );
}

export default Badge;
