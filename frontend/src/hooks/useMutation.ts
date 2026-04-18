import { useState, useCallback } from 'react';
import { useToast } from '../contexts/ToastContext';

interface UseMutationOptions<T, V> {
  mutationFn: (variables: V) => Promise<T>;
  onSuccess?: (data: T, variables: V) => void;
  onError?: (error: Error, variables: V) => void;
  successMessage?: string;
  errorMessage?: string;
  showToast?: boolean;
}

interface UseMutationResult<T, V> {
  mutate: (variables: V) => Promise<T | null>;
  mutateAsync: (variables: V) => Promise<T>;
  loading: boolean;
  error: Error | null;
  data: T | null;
  reset: () => void;
}

export function useMutation<T, V = void>(
  options: UseMutationOptions<T, V>
): UseMutationResult<T, V> {
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [data, setData] = useState<T | null>(null);

  const {
    mutationFn,
    onSuccess,
    onError,
    successMessage,
    errorMessage,
    showToast: shouldShowToast = true,
  } = options;

  const execute = useCallback(async (variables: V): Promise<T> => {
    setLoading(true);
    setError(null);

    try {
      const result = await mutationFn(variables);
      setData(result);
      
      if (shouldShowToast && successMessage) {
        toast.success(successMessage);
      }
      
      onSuccess?.(result, variables);
      return result;
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      setError(error);
      
      if (shouldShowToast) {
        toast.error(errorMessage || error.message || 'An error occurred');
      }
      
      onError?.(error, variables);
      throw error;
    } finally {
      setLoading(false);
    }
  }, [mutationFn, onSuccess, onError, successMessage, errorMessage, shouldShowToast, toast]);

  const mutate = useCallback(async (variables: V): Promise<T | null> => {
    try {
      return await execute(variables);
    } catch {
      return null;
    }
  }, [execute]);

  const mutateAsync = useCallback(async (variables: V): Promise<T> => {
    return execute(variables);
  }, [execute]);

  const reset = useCallback(() => {
    setLoading(false);
    setError(null);
    setData(null);
  }, []);

  return {
    mutate,
    mutateAsync,
    loading,
    error,
    data,
    reset,
  };
}

// Predefined mutations for common operations
export function useCreateMutation<T, V>(
  apiFn: (data: V) => Promise<T>,
  resourceName: string
) {
  return useMutation<T, V>({
    mutationFn: apiFn,
    successMessage: `${resourceName} created successfully`,
    errorMessage: `Failed to create ${resourceName.toLowerCase()}`,
  });
}

export function useUpdateMutation<T, V>(
  apiFn: (data: V) => Promise<T>,
  resourceName: string
) {
  return useMutation<T, V>({
    mutationFn: apiFn,
    successMessage: `${resourceName} updated successfully`,
    errorMessage: `Failed to update ${resourceName.toLowerCase()}`,
  });
}

export function useDeleteMutation<T>(
  apiFn: (id: string | number) => Promise<T>,
  resourceName: string
) {
  return useMutation<T, string | number>({
    mutationFn: apiFn,
    successMessage: `${resourceName} deleted successfully`,
    errorMessage: `Failed to delete ${resourceName.toLowerCase()}`,
  });
}

export default useMutation;
