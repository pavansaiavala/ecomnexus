import React from 'react';
import { Eye, EyeOff, AlertCircle, Check } from 'lucide-react';

interface FormInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  touched?: boolean;
  helperText?: string;
  required?: boolean;
  icon?: React.ReactNode;
  isValid?: boolean;
}

export const FormInput: React.FC<FormInputProps> = ({
  label,
  error,
  touched,
  helperText,
  required,
  icon,
  isValid,
  className = '',
  disabled,
  ...props
}) => {
  const hasError = touched && error;
  const showValid = touched && isValid && !error;

  return (
    <div style={{ marginBottom: '16px' }}>
      <label style={{
        display: 'block',
        fontSize: '12px',
        fontWeight: 600,
        marginBottom: '6px',
        color: 'var(--text-primary)',
      }}>
        {label}
        {required && <span style={{ color: 'var(--red)', marginLeft: '4px' }}>*</span>}
      </label>
      
      <div style={{ position: 'relative' }}>
        {icon && (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: '12px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: hasError ? 'var(--red)' : showValid ? 'var(--green)' : 'var(--text-muted)',
              zIndex: 1,
            }}
          >
            {icon}
          </div>
        )}
        
        <input
          {...props}
          disabled={disabled}
          style={{
            width: '100%',
            padding: icon ? '10px 12px 10px 40px' : '10px 12px',
            paddingRight: hasError || showValid ? '36px' : '12px',
            borderRadius: '8px',
            border: `1px solid ${hasError ? 'var(--red)' : showValid ? 'var(--green)' : 'var(--card-border)'}`,
            fontSize: '13px',
            background: disabled ? 'var(--cream2)' : '#fff',
            color: 'var(--text-primary)',
            outline: 'none',
            transition: 'all 0.2s',
            boxSizing: 'border-box',
            ...props.style,
          }}
          onFocus={(e) => {
            if (!hasError && !showValid) {
              e.currentTarget.style.borderColor = 'var(--purple)';
              e.currentTarget.style.boxShadow = '0 0 0 3px rgba(200,64,10,0.10)';
            }
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            e.currentTarget.style.borderColor = hasError ? 'var(--red)' : showValid ? 'var(--green)' : 'var(--card-border)';
            e.currentTarget.style.boxShadow = 'none';
            props.onBlur?.(e);
          }}
        />
        
        {(hasError || showValid) && (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              right: '10px',
              top: '50%',
              transform: 'translateY(-50%)',
            }}
          >
            {hasError ? (
              <AlertCircle size={16} style={{ color: 'var(--red)' }} />
            ) : (
              <Check size={16} style={{ color: 'var(--green)' }} />
            )}
          </div>
        )}
      </div>
      
      {hasError ? (
        <p style={{
          fontSize: '12px',
          color: 'var(--red)',
          marginTop: '4px',
          display: 'flex',
          alignItems: 'center',
          gap: '4px',
        }}>
          {error}
        </p>
      ) : helperText ? (
        <p style={{
          fontSize: '12px',
          color: 'var(--text-muted)',
          marginTop: '4px',
        }}>
          {helperText}
        </p>
      ) : null}
    </div>
  );
};

// Password input with strength indicator
interface PasswordInputProps extends Omit<FormInputProps, 'type'> {
  showStrength?: boolean;
  strengthScore?: number;
}

export const PasswordInput: React.FC<PasswordInputProps> = ({
  showStrength,
  strengthScore = 0,
  ...props
}) => {
  const [showPassword, setShowPassword] = React.useState(false);

  const strengthColors = [
    'var(--red)',
    'var(--red)',
    'var(--amber)',
    'var(--blue)',
    'var(--green)',
    'var(--green)',
  ];

  const strengthLabels = [
    'Too weak',
    'Weak',
    'Fair',
    'Good',
    'Strong',
    'Very strong',
  ];

  return (
    <div>
      <div style={{ position: 'relative' }}>
        <FormInput
          {...props}
          type={showPassword ? 'text' : 'password'}
        />
        <button
          type="button"
          onClick={() => setShowPassword(!showPassword)}
          aria-label={showPassword ? 'Hide password' : 'Show password'}
          aria-pressed={showPassword}
          style={{
            position: 'absolute',
            right: props.error && props.touched ? '36px' : '10px',
            top: '28px',
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            padding: '4px',
            color: 'var(--text-muted)',
          }}
        >
          {showPassword ? (
            <EyeOff size={16} aria-hidden="true" />
          ) : (
            <Eye size={16} aria-hidden="true" />
          )}
        </button>
      </div>
      
      {showStrength && props.value && (
        <div style={{ marginTop: '8px' }}>
          <div style={{
            display: 'flex',
            gap: '4px',
            marginBottom: '4px',
          }}>
            {[1, 2, 3, 4, 5].map((level) => (
              <div
                key={level}
                style={{
                  flex: 1,
                  height: '4px',
                  borderRadius: '2px',
                  background: level <= strengthScore 
                    ? strengthColors[strengthScore] 
                    : 'var(--cream3)',
                  transition: 'background 0.2s',
                }}
              />
            ))}
          </div>
          <p style={{
            fontSize: '11px',
            color: strengthColors[strengthScore],
            fontWeight: 600,
          }}>
            {strengthLabels[strengthScore]}
          </p>
        </div>
      )}
    </div>
  );
};

// Textarea component
interface FormTextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  error?: string;
  touched?: boolean;
  helperText?: string;
  required?: boolean;
}

export const FormTextarea: React.FC<FormTextareaProps> = ({
  label,
  error,
  touched,
  helperText,
  required,
  className = '',
  ...props
}) => {
  const hasError = touched && error;

  return (
    <div style={{ marginBottom: '16px' }}>
      <label style={{
        display: 'block',
        fontSize: '12px',
        fontWeight: 600,
        marginBottom: '6px',
        color: 'var(--text-primary)',
      }}>
        {label}
        {required && <span style={{ color: 'var(--red)', marginLeft: '4px' }}>*</span>}
      </label>
      
      <textarea
        {...props}
        style={{
          width: '100%',
          padding: '10px 12px',
          borderRadius: '8px',
          border: `1px solid ${hasError ? 'var(--red)' : 'var(--card-border)'}`,
          fontSize: '13px',
          background: 'var(--bg)',
          color: 'var(--text-primary)',
          outline: 'none',
          resize: 'vertical',
          minHeight: '80px',
          fontFamily: 'inherit',
          boxSizing: 'border-box',
          ...props.style,
        }}
        onFocus={(e) => {
          if (!hasError) {
            e.currentTarget.style.borderColor = 'var(--purple)';
            e.currentTarget.style.boxShadow = '0 0 0 3px rgba(200,64,10,0.10)';
          }
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          e.currentTarget.style.borderColor = hasError ? 'var(--red)' : 'var(--card-border)';
          e.currentTarget.style.boxShadow = 'none';
          props.onBlur?.(e);
        }}
      />
      
      {hasError ? (
        <p style={{
          fontSize: '12px',
          color: 'var(--red)',
          marginTop: '4px',
        }}>
          {error}
        </p>
      ) : helperText ? (
        <p style={{
          fontSize: '12px',
          color: 'var(--text-muted)',
          marginTop: '4px',
        }}>
          {helperText}
        </p>
      ) : null}
    </div>
  );
};

// Select component
interface FormSelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  error?: string;
  touched?: boolean;
  helperText?: string;
  required?: boolean;
  options: { value: string; label: string; disabled?: boolean }[];
}

export const FormSelect: React.FC<FormSelectProps> = ({
  label,
  error,
  touched,
  helperText,
  required,
  options,
  ...props
}) => {
  const hasError = touched && error;

  return (
    <div style={{ marginBottom: '16px' }}>
      <label style={{
        display: 'block',
        fontSize: '12px',
        fontWeight: 600,
        marginBottom: '6px',
        color: 'var(--text-primary)',
      }}>
        {label}
        {required && <span style={{ color: 'var(--red)', marginLeft: '4px' }}>*</span>}
      </label>
      
      <select
        {...props}
        style={{
          width: '100%',
          padding: '10px 12px',
          borderRadius: '8px',
          border: `1px solid ${hasError ? 'var(--red)' : 'var(--card-border)'}`,
          fontSize: '13px',
          background: 'var(--bg)',
          color: 'var(--text-primary)',
          outline: 'none',
          cursor: 'pointer',
          boxSizing: 'border-box',
          appearance: 'none',
          backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 20 20' fill='none' stroke='%23666' stroke-width='2'%3E%3Cpath d='M6 8l4 4 4-4'/%3E%3C/svg%3E")`,
          backgroundRepeat: 'no-repeat',
          backgroundPosition: 'right 12px center',
          paddingRight: '36px',
          ...props.style,
        }}
        onFocus={(e) => {
          if (!hasError) {
            e.currentTarget.style.borderColor = 'var(--purple)';
            e.currentTarget.style.boxShadow = '0 0 0 3px rgba(200,64,10,0.10)';
          }
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          e.currentTarget.style.borderColor = hasError ? 'var(--red)' : 'var(--card-border)';
          e.currentTarget.style.boxShadow = 'none';
          props.onBlur?.(e);
        }}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} disabled={opt.disabled}>
            {opt.label}
          </option>
        ))}
      </select>
      
      {hasError ? (
        <p style={{
          fontSize: '12px',
          color: 'var(--red)',
          marginTop: '4px',
        }}>
          {error}
        </p>
      ) : helperText ? (
        <p style={{
          fontSize: '12px',
          color: 'var(--text-muted)',
          marginTop: '4px',
        }}>
          {helperText}
        </p>
      ) : null}
    </div>
  );
};

export default FormInput;
