import { useState, useCallback, useRef } from 'react';

interface UseRetryOptions {
  maxAttempts?: number;
  delayMs?: number;
  backoffMultiplier?: number;
  onError?: (error: Error, attempt: number) => void;
  onSuccess?: () => void;
}

interface UseRetryResult<T> {
  execute: (...args: any[]) => Promise<T | null>;
  loading: boolean;
  error: Error | null;
  attempt: number;
  reset: () => void;
  retry: () => Promise<T | null>;
}

export function useRetry<T>(
  fn: (...args: any[]) => Promise<T>,
  options: UseRetryOptions = {}
): UseRetryResult<T> {
  const {
    maxAttempts = 3,
    delayMs = 1000,
    backoffMultiplier = 2,
    onError,
    onSuccess,
  } = options;

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);
  
  const lastArgsRef = useRef<any[]>([]);
  const isMountedRef = useRef(true);

  const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

  const execute = useCallback(async (...args: any[]): Promise<T | null> => {
    lastArgsRef.current = args;
    setLoading(true);
    setError(null);

    for (let currentAttempt = 1; currentAttempt <= maxAttempts; currentAttempt++) {
      if (!isMountedRef.current) return null;
      
      setAttempt(currentAttempt);

      try {
        const result = await fn(...args);
        
        if (isMountedRef.current) {
          setLoading(false);
          setError(null);
          onSuccess?.();
        }
        
        return result;
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        
        if (isMountedRef.current) {
          setError(error);
          onError?.(error, currentAttempt);
        }

        // Don't retry on 4xx errors (client errors)
        if (error.message.includes('400') || 
            error.message.includes('401') || 
            error.message.includes('403') || 
            error.message.includes('404') ||
            error.message.includes('422')) {
          if (isMountedRef.current) {
            setLoading(false);
          }
          throw error;
        }

        // Last attempt failed
        if (currentAttempt === maxAttempts) {
          if (isMountedRef.current) {
            setLoading(false);
          }
          throw error;
        }

        // Wait before retrying with exponential backoff
        const waitTime = delayMs * Math.pow(backoffMultiplier, currentAttempt - 1);
        await sleep(waitTime);
      }
    }

    return null;
  }, [fn, maxAttempts, delayMs, backoffMultiplier, onError, onSuccess]);

  const reset = useCallback(() => {
    setLoading(false);
    setError(null);
    setAttempt(0);
    lastArgsRef.current = [];
  }, []);

  const retry = useCallback(() => {
    if (lastArgsRef.current.length > 0) {
      return execute(...lastArgsRef.current);
    }
    return Promise.resolve(null);
  }, [execute]);

  return {
    execute,
    loading,
    error,
    attempt,
    reset,
    retry,
  };
}

// Hook for API calls with automatic retry
export function useApiWithRetry<T>(
  fn: (...args: any[]) => Promise<T>,
  options: UseRetryOptions = {}
) {
  const { execute, loading, error, attempt, reset, retry } = useRetry(fn, options);

  return {
    call: execute,
    loading,
    error,
    attempt,
    reset,
    retry,
    hasError: error !== null,
    isRetrying: attempt > 1 && loading,
  };
}

// Hook for polling with retry
export function usePollingWithRetry<T>(
  fn: () => Promise<T>,
  intervalMs: number = 5000,
  options: UseRetryOptions = {}
) {
  const [data, setData] = useState<T | null>(null);
  const [lastSuccess, setLastSuccess] = useState<Date | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const {
    execute,
    loading,
    error,
    attempt,
    reset,
    retry,
  } = useRetry(async () => {
    const result = await fn();
    setData(result);
    setLastSuccess(new Date());
    return result;
  }, options);

  const start = useCallback(() => {
    if (intervalRef.current) return;
    
    execute();
    intervalRef.current = setInterval(() => {
      execute();
    }, intervalMs);
  }, [execute, intervalMs]);

  const stop = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  return {
    data,
    loading,
    error,
    attempt,
    lastSuccess,
    start,
    stop,
    retry,
    reset,
  };
}

export default useRetry;
