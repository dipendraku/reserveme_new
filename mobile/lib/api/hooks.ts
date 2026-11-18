import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api/client';
import type { CreateBookingPayload, ProviderFilters } from '@/lib/api/types';
import { useAuth } from '@/lib/auth/auth-context';

export const queryKeys = {
  providers: (filters: ProviderFilters) => ['providers', filters] as const,
  provider: (id: string, date: string, serviceId?: string) =>
    ['provider', id, date, serviceId ?? ''] as const,
  bookings: (status: string) => ['bookings', status] as const,
};

/** Anything the API rejects with a stale token should bounce the user to sign-in. */
function useHandleAuthError() {
  const { signOut } = useAuth();
  return (error: unknown) => {
    if (error instanceof ApiError && error.kind === 'unauthorized' && error.status !== 0) {
      void signOut();
    }
  };
}

export function useProviders(filters: ProviderFilters) {
  const handleAuthError = useHandleAuthError();
  return useQuery({
    queryKey: queryKeys.providers(filters),
    queryFn: async () => {
      try {
        return await api.providers(filters);
      } catch (error) {
        handleAuthError(error);
        throw error;
      }
    },
    staleTime: 60_000,
  });
}

export function useProvider(id: string | undefined, date: string, serviceId?: string) {
  const handleAuthError = useHandleAuthError();
  return useQuery({
    queryKey: queryKeys.provider(id ?? '', date, serviceId),
    enabled: Boolean(id),
    queryFn: async () => {
      try {
        return await api.provider(id as string, { date, serviceId });
      } catch (error) {
        handleAuthError(error);
        throw error;
      }
    },
  });
}

export function useBookings(status: string) {
  const handleAuthError = useHandleAuthError();
  return useQuery({
    queryKey: queryKeys.bookings(status),
    queryFn: async () => {
      try {
        return await api.bookings({ status });
      } catch (error) {
        handleAuthError(error);
        throw error;
      }
    },
  });
}

export function useCreateBooking() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateBookingPayload) => api.createBooking(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['bookings'] });
      void queryClient.invalidateQueries({ queryKey: ['provider'] });
      void queryClient.invalidateQueries({ queryKey: ['providers'] });
    },
  });
}

export function useCancelBooking() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (bookingId: string) => api.cancelBooking(bookingId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
}
