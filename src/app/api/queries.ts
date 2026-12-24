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
  fetchHopRoute,
  fetchLiquors,
  submitCorrection,
  type FetchOptions,
  type FetchLiquorsParams,
  type RouteStopCoord,
} from './client';
import type {
  MetaResponse,
  IndexResponse,
  IndexVenue,
  ZoneResponse,
  ZoneDetailVenue,
  DryDaysResponse,
  CorrectionSubmission,
  CorrectionResponse,
  RouteProfile,
  RouteResponse,
  LiquorsResponse,
  Venue,
  PriceBand,
  VenueHoursBlock,
  HappyHour,
  MenuItem,
  Tag,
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
export const HOP_ROUTE_STALE_TIME = 10 * 60 * 1000; // 10 minutes
export { DEFAULT_GC_TIME } from './queryClient';

export const queryKeys = {
  meta: () => ['meta'] as const,
  index: (version?: number) =>
    version !== undefined ? (['index', version] as const) : (['index'] as const),
  zone: (zoneId: string, version?: number) =>
    version !== undefined ? (['zone', zoneId, version] as const) : (['zone', zoneId] as const),
  dryDays: (version?: number) =>
    version !== undefined ? (['dry-days', version] as const) : (['dry-days'] as const),
  hopRoute: (coordsKey: string, profile: RouteProfile) =>
    ['hop-route', profile, coordsKey] as const,
  liquors: (params: FetchLiquorsParams, version?: number) =>
    [
      'liquors',
      version ?? 'latest',
      params.q ?? '',
      params.category ?? '',
      params.brand ?? '',
      params.sort ?? 'name-asc',
      params.offset ?? 0,
      params.limit ?? 60,
      params.includeFacets === false ? '0' : '1',
    ] as const,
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

/**
 * Hook to fetch road-following OSRM route geometry for a sequence of 2..8 Hop stops.
 */
export function useHopRoute(
  stops: ReadonlyArray<RouteStopCoord> | undefined,
  profile: RouteProfile = 'driving',
  options?: QueryHookOptions<RouteResponse>
): UseQueryResult<RouteResponse, Error> {
  const { enabled = true, client, fetchOptions, ...queryOptions } = options ?? {};
  const validStops = (stops ?? []).filter(
    (s) =>
      typeof s.lat === 'number' &&
      typeof s.lng === 'number' &&
      Number.isFinite(s.lat) &&
      Number.isFinite(s.lng)
  );
  const coordsKey = validStops.map((s) => `${s.lng.toFixed(4)},${s.lat.toFixed(4)}`).join(';');
  const isEnabled = validStops.length >= 2 && enabled;

  return useQuery(
    {
      queryKey: queryKeys.hopRoute(coordsKey || 'empty', profile),
      queryFn: ({ signal }) =>
        fetchHopRoute(validStops, profile, {
          signal,
          ...fetchOptions,
        }),
      enabled: isEnabled,
      staleTime: HOP_ROUTE_STALE_TIME,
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
 * Hook to retrieve Mumbai state MRP liquor catalog from GET /api/liquors
 */
export function useLiquors(
  params: FetchLiquorsParams = {},
  options?: QueryHookOptions<LiquorsResponse>
): UseQueryResult<LiquorsResponse, Error> {
  const { dataVersion, client, fetchOptions, ...queryOptions } = options ?? {};

  return useQuery(
    {
      queryKey: queryKeys.liquors(params, dataVersion),
      queryFn: ({ signal }) =>
        fetchLiquors(params, {
          signal,
          dataVersion,
          ...fetchOptions,
        }),
      staleTime: ZONE_STALE_TIME,
      gcTime: DEFAULT_GC_TIME,
      ...queryOptions,
    },
    client ?? defaultQueryClient
  );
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

/**
 * Merges compact GET /api/index venues with on-demand GET /api/zones/:id details
 * and optional fixture fallbacks into canonical Venue objects for UI planners and lists.
 */
export function mergeIndexAndZoneVenues(
  indexVenues: IndexVenue[] | undefined,
  zoneDetailVenues: ZoneDetailVenue[] | undefined,
  fallbackVenues: Venue[] = []
): Venue[] {
  if (!indexVenues || indexVenues.length === 0) {
    return fallbackVenues;
  }

  const detailMap = new Map<string, ZoneDetailVenue>();
  if (zoneDetailVenues) {
    for (const dv of zoneDetailVenues) {
      detailMap.set(dv.id, dv);
    }
  }

  const fallbackMap = new Map<string, Venue>();
  for (const fv of fallbackVenues) {
    fallbackMap.set(fv.id, fv);
  }

  return indexVenues.map((iv) => {
    const detail = detailMap.get(iv.id);
    const fb = fallbackMap.get(iv.id);

    const hours: VenueHoursBlock[] = [];
    if (iv.h && Array.isArray(iv.h)) {
      iv.h.forEach((blocks, dow) => {
        if (Array.isArray(blocks)) {
          for (const [open_min, close_min] of blocks) {
            hours.push({
              dow,
              open_min,
              close_min,
              ...(iv.vd ? { verified_at: iv.vd } : {}),
            });
          }
        }
      });
    } else if (fb?.hours) {
      hours.push(...fb.hours);
    }

    const tags: Tag[] = detail?.tags?.length
      ? detail.tags.map((t) => ({
          id: t.id,
          label: t.label,
        }))
      : iv.tg.map((id) => {
          const matchedFbTag = fb?.tags.find((t) => t.id === id);
          return matchedFbTag ?? { id, label: id.replace(/_/g, ' ') };
        });

    const happy_hours: HappyHour[] = detail
      ? detail.happyHours.map((hh, idx) => ({
          id: `${iv.id}_hh_${idx}`,
          venue_id: iv.id,
          dow_mask: hh.dowMask,
          start_min: hh.start,
          end_min: hh.end,
          rule_type: hh.rule.type,
          rule_json: JSON.stringify(hh.rule),
          summary: hh.summary,
          verified_at: iv.vd ?? '',
        }))
      : fb?.happy_hours ?? [];

    const menu: MenuItem[] = detail
      ? detail.menu.map((m) => ({
          id: m.id,
          venue_id: iv.id,
          category: m.cat,
          name: m.name,
          brand: null,
          serving: m.serving,
          volume_ml: m.volumeMl,
          price_inr: m.priceInr,
          price_includes_tax: m.inclTax,
          is_signature: m.signature,
          verified_at: m.verifiedAt,
        }))
      : fb?.menu ?? [];

    return {
      id: iv.id,
      zone_id: iv.z,
      type: iv.t,
      name: iv.n,
      lat: iv.lat,
      lng: iv.lng,
      address: detail ? detail.address : (fb?.address ?? null),
      osm_type: fb?.osm_type ?? null,
      osm_id: fb?.osm_id ?? null,
      website: detail ? detail.website : (fb?.website ?? null),
      instagram: detail ? detail.instagram : (fb?.instagram ?? null),
      price_band: (iv.pb as PriceBand | null) ?? fb?.price_band ?? null,
      cost_for_two_inr: detail ? detail.costForTwoInr : (fb?.cost_for_two_inr ?? null),
      tax_profile: fb?.tax_profile ?? 'standalone',
      status: 'published',
      tags,
      hours,
      happy_hours,
      menu,
    };
  });
}

export default {
  useMeta,
  useVenueIndex,
  useZoneDetail,
  useDryDays,
  useHopRoute,
  useLiquors,
  useSubmitCorrection,
  mergeIndexAndZoneVenues,
  queryKeys,
};
