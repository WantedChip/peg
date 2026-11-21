/**
 * src/app/api/queries.ts
 *
 * TanStack Query custom hooks for Peg:
 * - useMeta: Database version and build metadata
 * - useVenueIndex: Compact venue discovery list for fast map rendering
 * - useZoneDetail: Detailed venue menus and happy hours for a selected zone
 * - useDryDays: Maharashtra dry days schedule
 *
 * Caching policies:
 * - index: staleTime 5m, gcTime 24h
 * - zone: staleTime 10m, gcTime 24h
 * - dryDays: staleTime 1h, gcTime 24h
 * - meta: staleTime 5m, gcTime 24h
 * - Versioned query keys ensure cache busting on dataVersion increment.
 */

import {
  useQuery,
  useMutation,
  type UseQueryOptions,
  type UseQueryResult,
  type UseMutationOptions,
  type UseMutationResult,
  type QueryClient,
} from '@tanstack/react-query';
import {
  fetchMeta,
  fetchVenueIndex,
  fetchZoneDetail,
  fetchDryDays,
  submitCorrection,
  type FetchOptions,
} from './client';
import type {
  MetaResponse,
  IndexResponse,
  ZoneResponse,
  DryDaysResponse,
  CorrectionSubmission,
  CorrectionResponse,
} from '../../core/types';
import {
  queryClient as defaultQueryClient,
  DEFAULT_GC_TIME,
} from './queryClient';

// Cache policies in milliseconds
export const META_STALE_TIME = 5 * 60 * 1000; // 5 minutes
export const INDEX_STALE_TIME = 5 * 60 * 1000; // 5 minutes
export const ZONE_STALE_TIME = 10 * 60 * 1000; // 10 minutes
export const DRY_DAYS_STALE_TIME = 60 * 60 * 1000; // 1 hour
export { DEFAULT_GC_TIME } from './queryClient';

export const queryKeys = {
  meta: () => ['meta'] as const,
  index: (version?: number) =>
    version !== undefined ? (['index', version] as const) : (['index'] as const),
  zone: (zoneId: string, version?: number) =>
    version !== undefined ? (['zone', zoneId, version] as const) : (['zone', zoneId] as const),
  dryDays: (version?: number) =>
    version !== undefined ? (['dry-days', version] as const) : (['dry-days'] as const),
};

export interface QueryHookOptions<TData, TError = Error>
  extends Omit<UseQueryOptions<TData, TError, TData, readonly unknown[]>, 'queryKey' | 'queryFn'> {
  dataVersion?: number;
  client?: QueryClient;
  fetchOptions?: FetchOptions;
}

/**
 * Hook to retrieve database metadata (dataVersion, builtAt, counts)
 */
export function useMeta(
  options?: QueryHookOptions<MetaResponse>
): UseQueryResult<MetaResponse, Error> {
  const { client, fetchOptions, ...queryOptions } = options ?? {};

  return useQuery(
    {
      queryKey: queryKeys.meta(),
      queryFn: ({ signal }) => fetchMeta({ signal, ...fetchOptions }),
      staleTime: META_STALE_TIME,
      gcTime: DEFAULT_GC_TIME,
      ...queryOptions,
    },
    client ?? defaultQueryClient
  );
}

/**
 * Hook to retrieve compact venue discovery index
 */
export function useVenueIndex(
  options?: QueryHookOptions<IndexResponse>
): UseQueryResult<IndexResponse, Error> {
  const { dataVersion, client, fetchOptions, ...queryOptions } = options ?? {};

  return useQuery(
    {
      queryKey: queryKeys.index(dataVersion),
      queryFn: ({ signal }) =>
        fetchVenueIndex({
          signal,
          dataVersion,
          ...fetchOptions,
        }),
      staleTime: INDEX_STALE_TIME,
      gcTime: DEFAULT_GC_TIME,
      ...queryOptions,
    },
    client ?? defaultQueryClient
  );
}

/**
 * Hook to retrieve detailed zone venue menus and happy hours
 */
export function useZoneDetail(
  zoneId: string | null | undefined,
  options?: QueryHookOptions<ZoneResponse>
): UseQueryResult<ZoneResponse, Error> {
  const { dataVersion, enabled = true, client, fetchOptions, ...queryOptions } = options ?? {};
  const isEnabled = Boolean(zoneId && zoneId.trim()) && enabled;

  return useQuery(
    {
      queryKey: zoneId ? queryKeys.zone(zoneId, dataVersion) : (['zone', 'disabled'] as const),
      queryFn: ({ signal }) => {
        if (!zoneId) {
          throw new Error('zoneId is required');
        }
        return fetchZoneDetail(zoneId, {
          signal,
          dataVersion,
          ...fetchOptions,
        });
      },
      enabled: isEnabled,
      staleTime: ZONE_STALE_TIME,
      gcTime: DEFAULT_GC_TIME,
      ...queryOptions,
    },
    client ?? defaultQueryClient
  );
}

/**
 * Hook to retrieve scheduled dry days in Maharashtra/Mumbai
 */
export function useDryDays(
  options?: QueryHookOptions<DryDaysResponse>
): UseQueryResult<DryDaysResponse, Error> {
  const { dataVersion, client, fetchOptions, ...queryOptions } = options ?? {};

  return useQuery(
    {
      queryKey: queryKeys.dryDays(dataVersion),
      queryFn: ({ signal }) =>
        fetchDryDays({
          signal,
          dataVersion,
          ...fetchOptions,
        }),
      staleTime: DRY_DAYS_STALE_TIME,
      gcTime: DEFAULT_GC_TIME,
      ...queryOptions,
    },
    client ?? defaultQueryClient
  );
}

export interface SubmitCorrectionOptions
  extends Omit<UseMutationOptions<CorrectionResponse, Error, CorrectionSubmission>, 'mutationFn'> {
  client?: QueryClient;
  fetchOptions?: FetchOptions;
}

/**
 * Mutation hook to submit a Turnstile-protected community correction
 */
export function useSubmitCorrection(
  options?: SubmitCorrectionOptions
): UseMutationResult<CorrectionResponse, Error, CorrectionSubmission> {
  const { client, fetchOptions, ...mutationOptions } = options ?? {};

  return useMutation(
    {
      mutationFn: (submission: CorrectionSubmission) =>
        submitCorrection(submission, fetchOptions),
      ...mutationOptions,
    },
    client ?? defaultQueryClient
  );
}

export default {
  useMeta,
  useVenueIndex,
  useZoneDetail,
  useDryDays,
  useSubmitCorrection,
  queryKeys,
};
