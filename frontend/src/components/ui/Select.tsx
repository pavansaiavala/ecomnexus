import { forwardRef } from 'react';
import { cn } from '../../lib/utils';
import { ChevronDown } from 'lucide-react';

interface SelectOption {
  value: string;
  label: string;
}

interface SelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'children'> {
  label?: string;
  error?: string;
  options: SelectOption[];
  placeholder?: string;
}

const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, error, options, placeholder, className, id, ...props }, ref) => {
    const selectId = id || label?.toLowerCase().replace(/\s+/g, '-');

    return (
      <div style={{ width: '100%' }}>
        {label && (
          <label
            htmlFor={selectId}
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
          <select
            ref={ref}
            id={selectId}
            className={cn(className)}
            style={{
              width: '100%',
              appearance: 'none',
              borderRadius: 'var(--radius-sm)',
              border: `1px solid ${error ? 'var(--red)' : 'var(--border)'}`,
              background: 'var(--bg-elevated)',
              padding: '8px 36px 8px 12px',
              fontSize: '13px',
              color: 'var(--text-primary)',
              fontFamily: 'var(--font-body)',
              outline: 'none',
              transition: 'all 0.1s ease',
              ...(props.disabled && {
                background: 'var(--bg-secondary)',
                color: 'var(--text-muted)',
                cursor: 'not-allowed',
              }),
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
          >
            {placeholder && (
              <option value="" disabled>
                {placeholder}
              </option>
            )}
            {options.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <ChevronDown
            className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 pointer-events-none"
            style={{ color: 'var(--text-muted)' }}
          />
        </div>
        {error && (
          <p style={{ marginTop: '4px', fontSize: '11px', color: 'var(--red)' }}>{error}</p>
        )}
      </div>
    );
  }
);

Select.displayName = 'Select';

export default Select;
