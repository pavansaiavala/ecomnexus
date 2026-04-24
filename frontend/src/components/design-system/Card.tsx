import { forwardRef, type ReactNode } from 'react';

interface CardProps {
  children: ReactNode;
  className?: string;
  hover?: boolean;
}

export const Card = forwardRef<HTMLDivElement, CardProps>(
  ({ children, className = '', hover = false }, ref) => {
    return (
      <div
        ref={ref}
        className={`
          bg-[var(--bg-elevated)] rounded-[var(--radius)]
          border border-[var(--border-light)]
          overflow-hidden
          transition-colors duration-150
          ${hover ? 'hover:border-[var(--accent)] cursor-pointer' : 'hover:border-[var(--border)]'}
          ${className}
        `}
      >
        {children}
      </div>
    );
  }
);

Card.displayName = 'Card';

interface CardHeaderProps {
  children?: ReactNode;
  className?: string;
  action?: ReactNode;
  title?: ReactNode;
}

export const CardHeader = ({ children, className = '', action, title }: CardHeaderProps) => {
  return (
    <div className={`flex items-center justify-between px-4 py-3 border-b border-[var(--border-light)] ${className}`}>
      <div className="font-[family:var(--font-heading)] text-sm font-semibold text-[var(--text-primary)]">{title || children}</div>
      {action && <div>{action}</div>}
    </div>
  );
};

interface CardTitleProps {
  children?: ReactNode;
  className?: string;
  subtitle?: ReactNode;
  title?: string;
}

export const CardTitle = ({ children, className = '', subtitle, title }: CardTitleProps) => {
  return (
    <div className={className}>
      <h3 className="text-sm font-semibold font-[family:var(--font-heading)] text-[var(--text-primary)]">{title || children}</h3>
      {subtitle && (
        <p className="text-xs text-[var(--text-muted)] mt-0.5">{subtitle}</p>
      )}
    </div>
  );
};

interface CardBodyProps {
  children: ReactNode;
  className?: string;
}

export const CardBody = ({ children, className = '' }: CardBodyProps) => {
  return <div className={`p-4 ${className}`}>{children}</div>;
};

export default Card;
