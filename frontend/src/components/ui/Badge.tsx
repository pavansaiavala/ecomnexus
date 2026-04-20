import { cn } from '../../lib/utils';

interface BadgeProps {
  children: React.ReactNode;
  variant?: 'default' | 'purple' | 'green' | 'red' | 'amber' | 'blue' | 'teal';
  size?: 'sm' | 'md';
  dot?: boolean;
  className?: string;
}

const variantStyles: Record<string, { bg: string; color: string; dot: string }> = {
  default: {
    bg: 'var(--bg-secondary)',
    color: 'var(--text-secondary)',
    dot: 'var(--text-muted)',
  },
  purple: {
    bg: 'var(--purple-light)',
    color: 'var(--purple-dark)',
    dot: 'var(--purple)',
  },
  green: {
    bg: 'var(--green-light)',
    color: 'var(--green-dark)',
    dot: 'var(--green)',
  },
  red: {
    bg: 'var(--red-light)',
    color: 'var(--red-dark)',
    dot: 'var(--red)',
  },
  amber: {
    bg: 'var(--amber-light)',
    color: 'var(--amber-dark)',
    dot: 'var(--amber)',
  },
  blue: {
    bg: 'var(--blue-light)',
    color: 'var(--blue-dark)',
    dot: 'var(--blue)',
  },
  teal: {
    bg: 'var(--teal-light)',
    color: 'var(--teal-dark)',
    dot: 'var(--teal)',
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
        gap: '5px',
        padding: size === 'sm' ? '2px 8px' : '4px 10px',
        borderRadius: '8px',
        fontSize: size === 'sm' ? '10px' : '11px',
        fontWeight: 600,
        letterSpacing: '0.01em',
        background: styles.bg,
        color: styles.color,
      }}
    >
      {dot && (
        <span 
          style={{ 
            width: '5px', 
            height: '5px', 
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
