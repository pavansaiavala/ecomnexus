import { cn } from '../../lib/utils';

interface CardProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  hover?: boolean;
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

export function Card({ children, className, onClick, hover = true }: CardProps) {
  return (
    <div
      className={cn(
        'card',
        hover && 'card-interactive',
        onClick && 'cursor-pointer',
        className
      )}
      onClick={onClick}
      style={{
        background: 'var(--bg)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius)',
        boxShadow: 'var(--shadow)',
        transition: 'box-shadow 0.2s ease, transform 0.2s ease',
      }}
    >
      {children}
    </div>
  );
}

export function CardHeader({ children, className, action }: CardHeaderProps) {
  return (
    <div 
      className={cn('flex items-center justify-between', className)}
      style={{
        padding: '18px 22px 14px',
        borderBottom: '1px solid var(--border-light)',
      }}
    >
      <div style={{ 
        fontSize: '15px', 
        fontWeight: 700, 
        color: 'var(--text-primary)',
        letterSpacing: '-0.2px',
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
      style={{ padding: '20px 22px 24px' }}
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
        padding: '14px 22px',
        borderTop: '1px solid var(--border-light)',
        background: 'var(--bg-secondary)',
        borderRadius: '0 0 var(--radius) var(--radius)',
      }}
    >
      {children}
    </div>
  );
}
