import { cn } from '../../lib/utils';

interface CardProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  hover?: boolean;
  noBorder?: boolean;
  /** Accessible label for clickable cards */
  ariaLabel?: string;
}

interface CardHeaderProps {
  children: React.ReactNode;
  className?: string;
  action?: React.ReactNode;
}

interface CardBodyProps {
  children: React.ReactNode;
  className?: string;
}

interface CardFooterProps {
  children: React.ReactNode;
  className?: string;
}

export function Card({ children, className, onClick, hover = true, noBorder = false, ariaLabel }: CardProps) {
  // Use button element for clickable cards for better accessibility
  const Component = onClick ? 'button' : 'div';

  return (
    <Component
      type={onClick ? 'button' : undefined}
      className={cn(
        'card',
        hover && 'card-interactive',
        onClick && 'cursor-pointer text-left',
        className
      )}
      onClick={onClick}
      aria-label={onClick ? ariaLabel : undefined}
      style={{
        background: 'var(--bg-elevated)',
        border: noBorder ? 'none' : '1px solid var(--border-light)',
        borderRadius: 'var(--radius)',
        transition: 'border-color 0.15s ease',
        // Reset button styles when used as button
        ...(onClick && {
          width: '100%',
          padding: 0,
          margin: 0,
          font: 'inherit',
          color: 'inherit',
        }),
      }}
    >
      {children}
    </Component>
  );
}

export function CardHeader({ children, className, action }: CardHeaderProps) {
  return (
    <div
      className={cn('flex items-center justify-between', className)}
      style={{
        padding: '14px 16px 12px',
        borderBottom: '1px solid var(--border-light)',
      }}
    >
      <div style={{
        fontFamily: 'var(--font-heading)',
        fontSize: '14px',
        fontWeight: 600,
        color: 'var(--text-primary)',
        letterSpacing: '-0.01em',
      }}>
        {children}
      </div>
      {action && <div>{action}</div>}
    </div>
  );
}

export function CardBody({ children, className }: CardBodyProps) {
  return (
    <div
      className={className}
      style={{ padding: '14px 16px' }}
    >
      {children}
    </div>
  );
}

export function CardFooter({ children, className }: CardFooterProps) {
  return (
    <div
      className={className}
      style={{
        padding: '12px 16px',
        borderTop: '1px solid var(--border-light)',
        background: 'var(--bg-secondary)',
      }}
    >
      {children}
    </div>
  );
}
