import { forwardRef } from 'react';
import { cn } from '../../lib/utils';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'accent' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  icon?: React.ReactNode;
  /** Accessible label for icon-only buttons */
  ariaLabel?: string;
}

const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', size = 'md', loading, icon, children, className, disabled, ariaLabel, ...props }, ref) => {
    const baseStyles: React.CSSProperties = {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '6px',
      fontFamily: 'var(--font-body)',
      fontWeight: 500,
      cursor: disabled || loading ? 'not-allowed' : 'pointer',
      transition: 'all 0.1s ease',
      border: '1px solid transparent',
    };

    const sizeStyles: Record<string, React.CSSProperties> = {
      sm: { padding: '5px 10px', fontSize: '12px', borderRadius: 'var(--radius-xs)' },
      md: { padding: '7px 12px', fontSize: '13px', borderRadius: 'var(--radius-sm)' },
      lg: { padding: '9px 16px', fontSize: '14px', borderRadius: 'var(--radius-sm)' },
    };

    const variantStyles: Record<string, React.CSSProperties> = {
      primary: {
        background: 'var(--text-primary)',
        color: 'var(--bg)',
        borderColor: 'var(--text-primary)',
      },
      secondary: {
        background: 'var(--bg-elevated)',
        color: 'var(--text-secondary)',
        borderColor: 'var(--border)',
      },
      accent: {
        background: 'var(--accent)',
        color: '#fff',
        borderColor: 'var(--accent)',
      },
      danger: {
        background: 'var(--red)',
        color: '#fff',
        borderColor: 'var(--red)',
      },
      ghost: {
        background: 'transparent',
        color: 'var(--text-secondary)',
        borderColor: 'transparent',
      },
    };

    const hoverStyles: Record<string, React.CSSProperties> = {
      primary: { background: 'var(--text-secondary)', borderColor: 'var(--text-secondary)' },
      secondary: { background: 'var(--bg-secondary)', borderColor: 'var(--border)' },
      accent: { background: 'var(--accent-dark)', borderColor: 'var(--accent-dark)' },
      danger: { background: 'var(--red-dark)', borderColor: 'var(--red-dark)' },
      ghost: { background: 'var(--bg-secondary)', color: 'var(--text-primary)' },
    };

    const focusStyles: React.CSSProperties = {
      outline: '2px solid var(--accent)',
      outlineOffset: '2px',
    };

    // Determine if this is an icon-only button (no children, has icon)
    const isIconOnly = !children && (icon || loading);

    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn('focus-visible', className)}
        aria-label={isIconOnly ? ariaLabel : undefined}
        style={{
          ...baseStyles,
          ...sizeStyles[size],
          ...variantStyles[variant],
          opacity: disabled || loading ? 0.5 : 1,
        }}
        onMouseEnter={(e) => {
          if (!disabled && !loading) {
            Object.assign(e.currentTarget.style, hoverStyles[variant]);
          }
        }}
        onMouseLeave={(e) => {
          Object.assign(e.currentTarget.style, variantStyles[variant]);
        }}
        onFocus={(e) => {
          Object.assign(e.currentTarget.style, focusStyles);
        }}
        onBlur={(e) => {
          e.currentTarget.style.outline = 'none';
          e.currentTarget.style.outlineOffset = '0';
        }}
        {...props}
      >
        {loading ? (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
            style={{
              width: size === 'sm' ? '12px' : size === 'lg' ? '16px' : '14px',
              height: size === 'sm' ? '12px' : size === 'lg' ? '16px' : '14px',
              animation: 'spin 0.8s linear infinite',
            }}
          >
            <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
            <path d="M12 2a10 10 0 0 1 10 10" />
          </svg>
        ) : (
          <span aria-hidden="true">{icon}</span>
        )}
        {children}
      </button>
    );
  }
);

Button.displayName = 'Button';

export default Button;
