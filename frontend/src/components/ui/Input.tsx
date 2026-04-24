import { forwardRef } from 'react';
import { cn } from '../../lib/utils';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
  icon?: React.ReactNode;
}

const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, helperText, icon, className, id, ...props }, ref) => {
    const inputId = id || label?.toLowerCase().replace(/\s+/g, '-');

    return (
      <div style={{ width: '100%' }}>
        {label && (
          <label
            htmlFor={inputId}
            style={{
              display: 'block',
              fontSize: '12px',
              fontWeight: 500,
              color: 'var(--text-secondary)',
              marginBottom: '4px',
            }}
          >
            {label}
          </label>
        )}
        <div style={{ position: 'relative' }}>
          {icon && (
            <div
              style={{
                position: 'absolute',
                left: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            >
              {icon}
            </div>
          )}
          <input
            ref={ref}
            id={inputId}
            className={cn(className)}
            style={{
              width: '100%',
              borderRadius: 'var(--radius-sm)',
              border: `1px solid ${error ? 'var(--red)' : 'var(--border)'}`,
              background: 'var(--bg-elevated)',
              padding: icon ? '8px 12px 8px 36px' : '8px 12px',
              fontSize: '13px',
              fontFamily: 'var(--font-body)',
              color: 'var(--text-primary)',
              outline: 'none',
              transition: 'border-color 0.1s ease, box-shadow 0.1s ease',
              ...props.disabled && {
                background: 'var(--bg-secondary)',
                color: 'var(--text-muted)',
                cursor: 'not-allowed',
              },
            }}
            onFocus={(e) => {
              e.currentTarget.style.borderColor = error ? 'var(--red)' : 'var(--accent)';
              e.currentTarget.style.boxShadow = error
                ? '0 0 0 2px rgba(220, 38, 38, 0.2)'
                : 'var(--shadow-focus)';
            }}
            onBlur={(e) => {
              e.currentTarget.style.borderColor = error ? 'var(--red)' : 'var(--border)';
              e.currentTarget.style.boxShadow = 'none';
            }}
            {...props}
          />
        </div>
        {error && (
          <p style={{ marginTop: '4px', fontSize: '11px', color: 'var(--red)' }}>{error}</p>
        )}
        {helperText && !error && (
          <p style={{ marginTop: '4px', fontSize: '11px', color: 'var(--text-muted)' }}>{helperText}</p>
        )}
      </div>
    );
  }
);

Input.displayName = 'Input';

export default Input;
