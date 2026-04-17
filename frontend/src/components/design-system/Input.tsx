import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  icon?: ReactNode;
  iconPosition?: 'left' | 'right';
  fullWidth?: boolean;
}

const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ 
    label, 
    error, 
    icon, 
    iconPosition = 'left',
    fullWidth = true,
    className = '',
    ...props 
  }, ref) => {
    const inputBaseStyles = `
      w-full
      bg-[var(--cream-2)]
      border border-[var(--cream-3)]
      rounded-lg
      px-4 py-2.5
      text-sm
      text-[var(--text-primary)]
      placeholder:text-[var(--text-muted)]
      transition-all duration-150
      focus:outline-none
      focus:bg-white
      focus:border-[var(--orange)]
      focus:ring-2 focus:ring-[var(--orange)]/10
      disabled:opacity-50 disabled:cursor-not-allowed
    `;

    return (
      <div className={`${fullWidth ? 'w-full' : ''}`}>
        {label && (
          <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
            {label}
          </label>
        )}
        <div className="relative">
          {icon && iconPosition === 'left' && (
            <div className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]">
              {icon}
            </div>
          )}
          <input
            ref={ref}
            className={`
              ${inputBaseStyles}
              ${icon && iconPosition === 'left' ? 'pl-10' : ''}
              ${icon && iconPosition === 'right' ? 'pr-10' : ''}
              ${error ? 'border-[var(--red)] focus:border-[var(--red)] focus:ring-[var(--red)]/10' : ''}
              ${className}
            `}
            {...props}
          />
          {icon && iconPosition === 'right' && (
            <div className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]">
              {icon}
            </div>
          )}
        </div>
        {error && (
          <p className="mt-1 text-xs text-[var(--red)]">{error}</p>
        )}
      </div>
    );
  }
);

Input.displayName = 'Input';

export default Input;
