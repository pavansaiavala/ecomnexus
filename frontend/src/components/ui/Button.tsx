import { forwardRef } from 'react';
import { cn } from '../../lib/utils';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'purple' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  icon?: React.ReactNode;
}

const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', size = 'md', loading, icon, children, className, disabled, ...props }, ref) => {
    const baseStyles: React.CSSProperties = {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '8px',
      fontFamily: 'var(--font)',
      fontWeight: 600,
      cursor: disabled || loading ? 'not-allowed' : 'pointer',
      transition: 'all 0.15s ease',
      border: '1px solid transparent',
    };

    const sizeStyles: Record<string, React.CSSProperties> = {
      sm: { padding: '6px 12px', fontSize: '12px', borderRadius: '8px' },
      md: { padding: '9px 16px', fontSize: '13px', borderRadius: '10px' },
      lg: { padding: '12px 20px', fontSize: '14px', borderRadius: '10px' },
    };

    const variantStyles: Record<string, React.CSSProperties> = {
      primary: {
        background: 'var(--text-primary)',
        color: '#fff',
        borderColor: 'var(--text-primary)',
      },
      secondary: {
        background: 'var(--bg)',
        color: 'var(--text-secondary)',
        borderColor: 'var(--border)',
      },
      purple: {
        background: 'var(--purple)',
        color: '#fff',
        borderColor: 'var(--purple)',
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
      primary: { background: '#333', borderColor: '#333' },
      secondary: { background: 'var(--bg-secondary)', borderColor: '#d4d0ca' },
      purple: { background: 'var(--purple-dark)', borderColor: 'var(--purple-dark)' },
      danger: { background: 'var(--red-dark)', borderColor: 'var(--red-dark)' },
      ghost: { background: 'var(--bg-secondary)', color: 'var(--text-primary)' },
    };

    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(className)}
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
        {...props}
      >
        {loading ? (
          <svg 
            viewBox="0 0 24 24" 
            fill="none" 
            stroke="currentColor" 
            strokeWidth="2"
            style={{ 
              width: size === 'sm' ? '14px' : size === 'lg' ? '18px' : '16px', 
              height: size === 'sm' ? '14px' : size === 'lg' ? '18px' : '16px',
              animation: 'spin 0.8s linear infinite',
            }}
          >
            <circle cx="12" cy="12" r="10" strokeOpacity="0.25"/>
            <path d="M12 2a10 10 0 0 1 10 10"/>
          </svg>
        ) : icon}
        {children}
      </button>
    );
  }
);

Button.displayName = 'Button';

export default Button;
