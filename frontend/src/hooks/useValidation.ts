import { useState, useCallback, useMemo, useRef } from 'react';

export type ValidationRule = {
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  pattern?: RegExp;
  email?: boolean;
  phone?: boolean;
  gstin?: boolean;
  pan?: boolean;
  url?: boolean;
  match?: string; // field name to match (for passwords)
  custom?: (value: any, formData: Record<string, any>) => boolean | string;
};

export type ValidationRules = Record<string, ValidationRule>;

export type ValidationErrors = Record<string, string | undefined>;

export type TouchedFields = Record<string, boolean>;

// Predefined patterns
const PATTERNS = {
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  phone: /^[6-9]\d{9}$/, // Indian mobile
  gstin: /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z][Z][0-9A-Z]$/, // GST format
  pan: /^[A-Z]{5}[0-9]{4}[A-Z]$/, // PAN format
  url: /^https?:\/\/.+\..+/,
  sku: /^[A-Z0-9-]+$/i,
};

const ERROR_MESSAGES = {
  required: 'This field is required',
  minLength: (n: number) => `Minimum ${n} characters required`,
  maxLength: (n: number) => `Maximum ${n} characters allowed`,
  min: (n: number) => `Minimum value is ${n}`,
  max: (n: number) => `Maximum value is ${n}`,
  pattern: 'Invalid format',
  email: 'Please enter a valid email address',
  phone: 'Please enter a valid 10-digit mobile number',
  gstin: 'Please enter a valid GSTIN (e.g., 29AABCT1332L1ZX)',
  pan: 'Please enter a valid PAN (e.g., ABCDE1234F)',
  url: 'Please enter a valid URL',
  match: (field: string) => `Must match ${field}`,
  custom: 'Invalid value',
};

export function useValidation<T extends Record<string, any>>(
  rules: ValidationRules,
  initialData: T = {} as T
) {
  const [data, setData] = useState<T>(initialData);
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [touched, setTouched] = useState<TouchedFields>({});

  const validateField = useCallback((
    name: string,
    value: any,
    allData: Record<string, any> = data
  ): string | null => {
    const rule = rules[name];
    if (!rule) return null;

    // Required check
    if (rule.required) {
      const isEmpty = value === null || value === undefined || 
                      (typeof value === 'string' && value.trim() === '') ||
                      (Array.isArray(value) && value.length === 0);
      if (isEmpty) {
        return ERROR_MESSAGES.required;
      }
    }

    // Skip other validations if empty and not required
    if (!value && !rule.required) {
      return null;
    }

    // String validations
    if (typeof value === 'string') {
      if (rule.minLength && value.length < rule.minLength) {
        return ERROR_MESSAGES.minLength(rule.minLength);
      }
      if (rule.maxLength && value.length > rule.maxLength) {
        return ERROR_MESSAGES.maxLength(rule.maxLength);
      }
    }

    // Number validations
    if (typeof value === 'number') {
      if (rule.min !== undefined && value < rule.min) {
        return ERROR_MESSAGES.min(rule.min);
      }
      if (rule.max !== undefined && value > rule.max) {
        return ERROR_MESSAGES.max(rule.max);
      }
    }

    // Pattern validations
    if (rule.pattern && !rule.pattern.test(String(value))) {
      return ERROR_MESSAGES.pattern;
    }

    // Email
    if (rule.email && !PATTERNS.email.test(String(value))) {
      return ERROR_MESSAGES.email;
    }

    // Phone
    if (rule.phone && !PATTERNS.phone.test(String(value))) {
      return ERROR_MESSAGES.phone;
    }

    // GSTIN
    if (rule.gstin && !PATTERNS.gstin.test(String(value).toUpperCase())) {
      return ERROR_MESSAGES.gstin;
    }

    // PAN
    if (rule.pan && !PATTERNS.pan.test(String(value).toUpperCase())) {
      return ERROR_MESSAGES.pan;
    }

    // URL
    if (rule.url && !PATTERNS.url.test(String(value))) {
      return ERROR_MESSAGES.url;
    }

    // Match another field
    if (rule.match && value !== allData[rule.match]) {
      return ERROR_MESSAGES.match(rule.match);
    }

    // Custom validation
    if (rule.custom) {
      const result = rule.custom(value, allData);
      if (result !== true) {
        return typeof result === 'string' ? result : ERROR_MESSAGES.custom;
      }
    }

    return null;
  }, [rules, data]);

  const validateAll = useCallback((): boolean => {
    const newErrors: ValidationErrors = {};
    let isValid = true;

    Object.keys(rules).forEach(field => {
      const error = validateField(field, data[field], data);
      if (error) {
        newErrors[field] = error;
        isValid = false;
      }
    });

    setErrors(newErrors);
    return isValid;
  }, [rules, data, validateField]);

  const setField = useCallback((name: keyof T, value: any) => {
    setData(prev => ({ ...prev, [name]: value }));
    
    // Validate on change if field has been touched
    if (touched[name as string]) {
      const error = validateField(name as string, value);
      setErrors(prev => ({
        ...prev,
        [name as string]: error || undefined,
      }));
    }
  }, [touched, validateField]);

  const setFieldTouched = useCallback((name: keyof T, isTouched: boolean = true) => {
    setTouched(prev => ({ ...prev, [name as string]: isTouched }));
    
    if (isTouched) {
      const error = validateField(name as string, data[name]);
      setErrors(prev => ({
        ...prev,
        [name as string]: error || undefined,
      }));
    }
  }, [data, validateField]);

  const handleChange = useCallback((name: keyof T) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const value = e.target.type === 'checkbox' 
      ? (e.target as HTMLInputElement).checked 
      : e.target.value;
    setField(name, value);
  }, [setField]);

  const handleBlur = useCallback((name: string) => () => {
    setFieldTouched(name, true);
  }, [setFieldTouched]);

  const reset = useCallback(() => {
    setData(initialData);
    setErrors({});
    setTouched({});
  }, [initialData]);

  const isValid = useMemo(() => {
    return Object.keys(errors).length === 0;
  }, [errors]);

  const hasErrors = useMemo(() => {
    return Object.values(errors).some(e => !!e);
  }, [errors]);

  return {
    data,
    errors,
    touched,
    setField,
    setFieldTouched,
    handleChange,
    handleBlur,
    validateAll,
    reset,
    isValid,
    hasErrors,
    setData,
  };
}

// Hook for password strength
export function usePasswordStrength() {
  const checkStrength = useCallback((password: string): {
    score: number;
    label: string;
    color: string;
    checks: Record<string, boolean>;
  } => {
    const checks = {
      minLength: password.length >= 8,
      hasUppercase: /[A-Z]/.test(password),
      hasLowercase: /[a-z]/.test(password),
      hasNumber: /\d/.test(password),
      hasSpecial: /[!@#$%^&*(),.?":{}|<>]/.test(password),
    };

    const passedChecks = Object.values(checks).filter(Boolean).length;
    const score = Math.min(5, passedChecks);

    const strengthMap: Record<number, { label: string; color: string }> = {
      0: { label: 'Too weak', color: 'var(--red)' },
      1: { label: 'Weak', color: 'var(--red)' },
      2: { label: 'Fair', color: 'var(--amber)' },
      3: { label: 'Good', color: 'var(--blue)' },
      4: { label: 'Strong', color: 'var(--green)' },
      5: { label: 'Very strong', color: 'var(--green)' },
    };

    return {
      score,
      ...strengthMap[score],
      checks,
    };
  }, []);

  return { checkStrength };
}

// Hook for async validation (e.g., checking SKU uniqueness)
export function useAsyncValidation<T>(
  validateFn: (value: T) => Promise<boolean | string>,
  debounceMs: number = 500
) {
  const [validating, setValidating] = useState(false);
  const [asyncError, setAsyncError] = useState<string | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const validate = useCallback((value: T) => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    setAsyncError(null);

    if (!value) {
      return;
    }

    timeoutRef.current = setTimeout(async () => {
      setValidating(true);
      try {
        const result = await validateFn(value);
        if (result !== true) {
          setAsyncError(typeof result === 'string' ? result : 'Invalid');
        }
      } finally {
        setValidating(false);
      }
    }, debounceMs);
  }, [validateFn, debounceMs]);

  return {
    validating,
    asyncError,
    validate,
    clearError: () => setAsyncError(null),
  };
}

export default useValidation;
