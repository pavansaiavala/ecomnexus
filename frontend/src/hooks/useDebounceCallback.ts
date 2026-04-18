import { useCallback, useRef } from 'react';

export function useDebounceCallback<T extends (...args: any[]) => any>(
  callback: T,
  delay: number
): (...args: Parameters<T>) => void {
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  return useCallback(
    (...args: Parameters<T>) => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }

      timeoutRef.current = setTimeout(() => {
        callback(...args);
      }, delay);
    },
    [callback, delay]
  );
}

export function useThrottleCallback<T extends (...args: any[]) => any>(
  callback: T,
  limit: number
): (...args: Parameters<T>) => void {
  const inThrottle = useRef(false);

  return useCallback(
    (...args: Parameters<T>) => {
      if (!inThrottle.current) {
        callback(...args);
        inThrottle.current = true;
        setTimeout(() => {
          inThrottle.current = false;
        }, limit);
      }
    },
    [callback, limit]
  );
}

// Optimized search hook
export function useOptimizedSearch(
  onSearch: (query: string) => void,
  delay: number = 300
) {
  const debouncedSearch = useDebounceCallback(onSearch, delay);

  const handleSearchChange = useCallback((value: string) => {
    debouncedSearch(value);
  }, [debouncedSearch]);

  return { handleSearchChange };
}

// Optimized scroll handler
export function useOptimizedScroll(
  onScroll: (scrollTop: number) => void,
  throttleMs: number = 16 // ~60fps
) {
  const throttledScroll = useThrottleCallback(onScroll, throttleMs);

  const handleScroll = useCallback((e: React.UIEvent<HTMLElement>) => {
    throttledScroll(e.currentTarget.scrollTop);
  }, [throttledScroll]);

  return { handleScroll };
}

export default useDebounceCallback;
