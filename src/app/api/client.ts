/**
 * src/app/api/client.ts
 *
 * Client API fetchers for Peg:
 * - fetchMeta: Retrieves database version, build timestamp, and zone/venue counts.
 * - fetchVenueIndex: Retrieves compact venue discovery index for instant map painting.
 * - fetchZoneDetail: Retrieves detailed venue menus, happy hours, and tags for a zone.
 * - fetchDryDays: Retrieves scheduled Maharashtra/Mumbai dry day restrictions.
 * - submitCorrection: Submits a Turnstile-protected community correction.
 *
 * Uses Zod runtime validation from `src/core/schemas.ts` and provides graceful offline fallback
 * to verified fixtures (`fixtures/index.ts`) when API endpoints are unreachable.
 */

import {
  safeParseMetaResponse,
  safeParseIndexResponse,
  safeParseZoneResponse,
  safeParseDryDaysResponse,
  safeParseCorrectionResponse,
  safeParseRouteResponse,
  safeParseLiquorsResponse,
} from '../../core/schemas';
import type {
  MetaResponse,
  IndexResponse,
  ZoneResponse,
  DryDaysResponse,
  CorrectionSubmission,
  CorrectionResponse,
  RouteLeg,
  RouteProfile,
  RouteResponse,
  LiquorSortOption,
  LiquorsResponse,
} from '../../core/types';
import { haversineDistanceKm } from '../../core/filter';
import { CIRCUITY_FACTOR, SPEED_KMH } from '../../core/hop';
import {
  getMockIndexResponse,
  getMockZoneResponse,
  getMockDryDaysResponse,
  FIXTURE_DATA_VERSION,
  FIXTURE_BUILT_AT,
} from '../../../fixtures';

export interface FetchOptions {
  signal?: AbortSignal;
  dataVersion?: number;
  baseUrl?: string;
  fallbackOnNetworkError?: boolean;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly statusText: string;
  public readonly data?: unknown;

  constructor(message: string, status: number = 0, statusText: string = '', data?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.statusText = statusText;
    this.data = data;
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

/**
 * Fallback meta response when API is offline
 */
export function getMockMetaResponse(): MetaResponse {
  return {
    dataVersion: FIXTURE_DATA_VERSION,
    builtAt: FIXTURE_BUILT_AT,
    zonesCount: 16,
    venuesCount: 5,
  };
}

/**
 * Fetches database metadata from GET /api/meta
 */
export async function fetchMeta(options?: FetchOptions): Promise<MetaResponse> {
  const { signal, baseUrl = '', fallbackOnNetworkError = true } = options ?? {};
  const url = `${baseUrl}/api/meta`;

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });

    if (!response.ok) {
      if (fallbackOnNetworkError) {
        return getMockMetaResponse();
      }
      let errorData: unknown;
      try {
        errorData = await response.json();
      } catch {
        // ignore json parse error
      }
      throw new ApiError(
        (errorData as { error?: string })?.error || `HTTP error ${response.status}`,
        response.status,
        response.statusText,
        errorData
      );
    }

    const json: unknown = await response.json();
    const result = safeParseMetaResponse(json);
    if (!result.success) {
      if (fallbackOnNetworkError) {
        return getMockMetaResponse();
      }
      throw new ApiError(
        'Invalid meta response contract schema',
        response.status,
        response.statusText,
        result.error
      );
    }

    return result.data;
  } catch (err) {
    if (fallbackOnNetworkError && !(err instanceof ApiError && err.status === 404)) {
      return getMockMetaResponse();
    }
    if (err instanceof ApiError) {
      throw err;
    }
    throw new ApiError(
      err instanceof Error ? err.message : String(err),
      0,
      'Network Error'
    );
  }
}

/**
 * Fetches compact venue discovery index from GET /api/index
 */
export async function fetchVenueIndex(options?: FetchOptions): Promise<IndexResponse> {
  const { signal, dataVersion, baseUrl = '', fallbackOnNetworkError = true } = options ?? {};
  const query = dataVersion !== undefined ? `?v=${encodeURIComponent(dataVersion)}` : '';
  const url = `${baseUrl}/api/index${query}`;

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });

    if (!response.ok) {
      if (fallbackOnNetworkError) {
        return getMockIndexResponse();
      }
      let errorData: unknown;
      try {
        errorData = await response.json();
      } catch {
        // ignore json parse error
      }
      throw new ApiError(
        (errorData as { error?: string })?.error || `HTTP error ${response.status}`,
        response.status,
        response.statusText,
        errorData
      );
    }

    const json: unknown = await response.json();
    const result = safeParseIndexResponse(json);
    if (!result.success) {
      if (fallbackOnNetworkError) {
        return getMockIndexResponse();
      }
      throw new ApiError(
        'Invalid index response contract schema',
        response.status,
        response.statusText,
        result.error
      );
    }

    return result.data;
  } catch (err) {
    if (fallbackOnNetworkError && !(err instanceof ApiError && err.status === 404)) {
      return getMockIndexResponse();
    }
    if (err instanceof ApiError) {
      throw err;
    }
    throw new ApiError(
      err instanceof Error ? err.message : String(err),
      0,
      'Network Error'
    );
  }
}

/**
 * Fetches detailed menu, happy hours, and tags for a zone from GET /api/zones/:id
 */
export async function fetchZoneDetail(
  zoneId: string,
  options?: FetchOptions
): Promise<ZoneResponse> {
  if (!zoneId || zoneId.trim() === '') {
    throw new ApiError('zoneId must not be empty', 400, 'Bad Request');
  }

  const { signal, dataVersion, baseUrl = '', fallbackOnNetworkError = true } = options ?? {};
  const query = dataVersion !== undefined ? `?v=${encodeURIComponent(dataVersion)}` : '';
  const url = `${baseUrl}/api/zones/${encodeURIComponent(zoneId)}${query}`;

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });

    if (!response.ok) {
      if (fallbackOnNetworkError) {
        const mock = getMockZoneResponse(zoneId);
        if (mock) return mock;
      }
      let errorData: unknown;
      try {
        errorData = await response.json();
      } catch {
        // ignore json parse error
      }
      throw new ApiError(
        (errorData as { error?: string })?.error || `HTTP error ${response.status}`,
        response.status,
        response.statusText,
        errorData
      );
    }

    const json: unknown = await response.json();
    const result = safeParseZoneResponse(json);
    if (!result.success) {
      if (fallbackOnNetworkError) {
        const mock = getMockZoneResponse(zoneId);
        if (mock) return mock;
      }
      throw new ApiError(
        'Invalid zone response contract schema',
        response.status,
        response.statusText,
        result.error
      );
    }

    return result.data;
  } catch (err) {
    if (fallbackOnNetworkError && !(err instanceof ApiError && err.status === 404)) {
      const mock = getMockZoneResponse(zoneId);
      if (mock) return mock;
    }
    if (err instanceof ApiError) {
      throw err;
    }
    throw new ApiError(
      err instanceof Error ? err.message : String(err),
      0,
      'Network Error'
    );
  }
}

/**
 * Fetches Maharashtra/Mumbai dry day restrictions from GET /api/dry-days
 */
export async function fetchDryDays(options?: FetchOptions): Promise<DryDaysResponse> {
  const { signal, dataVersion, baseUrl = '', fallbackOnNetworkError = true } = options ?? {};
  const query = dataVersion !== undefined ? `?v=${encodeURIComponent(dataVersion)}` : '';
  const url = `${baseUrl}/api/dry-days${query}`;

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });

    if (!response.ok) {
      if (fallbackOnNetworkError) {
        return getMockDryDaysResponse();
      }
      let errorData: unknown;
      try {
        errorData = await response.json();
      } catch {
        // ignore json parse error
      }
      throw new ApiError(
        (errorData as { error?: string })?.error || `HTTP error ${response.status}`,
        response.status,
        response.statusText,
        errorData
      );
    }

    const json: unknown = await response.json();
    const result = safeParseDryDaysResponse(json);
    if (!result.success) {
      if (fallbackOnNetworkError) {
        return getMockDryDaysResponse();
      }
      throw new ApiError(
        'Invalid dry days response contract schema',
        response.status,
        response.statusText,
        result.error
      );
    }

    return result.data;
  } catch (err) {
    if (fallbackOnNetworkError && !(err instanceof ApiError && err.status === 404)) {
      return getMockDryDaysResponse();
    }
    if (err instanceof ApiError) {
      throw err;
    }
    throw new ApiError(
      err instanceof Error ? err.message : String(err),
      0,
      'Network Error'
    );
  }
}

/**
 * Submits a community crowd correction to POST /api/corrections.
 * Protected by Cloudflare Turnstile token validation and edge rate limiting.
 */
export async function submitCorrection(
  submission: CorrectionSubmission,
  options?: FetchOptions
): Promise<CorrectionResponse> {
  const { signal, baseUrl = '' } = options ?? {};
  const url = `${baseUrl}/api/corrections`;

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Accept: 'application/json',
      },
      body: JSON.stringify(submission),
      signal,
    });

    let errorData: unknown;
    try {
      errorData = await response.json();
    } catch {
      // ignore json parse error
    }

    if (!response.ok) {
      const errorMsg =
        (errorData as { message?: string; error?: string })?.message ||
        (errorData as { message?: string; error?: string })?.error ||
        `HTTP error ${response.status}`;

      throw new ApiError(errorMsg, response.status, response.statusText, errorData);
    }

    const result = safeParseCorrectionResponse(errorData);
    if (!result.success) {
      throw new ApiError(
        'Invalid correction response schema',
        response.status,
        response.statusText,
        result.error
      );
    }

    return result.data;
  } catch (err) {
    if (err instanceof ApiError) {
      throw err;
    }
    throw new ApiError(
      err instanceof Error ? err.message : String(err),
      0,
      'Network Error'
    );
  }
}

export interface RouteStopCoord {
  lat: number;
  lng: number;
}

/**
 * Computes a straight-line Haversine fallback RouteResponse when /api/route is unreachable.
 */
export function getFallbackHopRoute(
  stops: ReadonlyArray<RouteStopCoord>,
  profile: RouteProfile = 'driving'
): RouteResponse {
  const valid = stops.filter(
    (s) =>
      typeof s.lat === 'number' &&
      typeof s.lng === 'number' &&
      Number.isFinite(s.lat) &&
      Number.isFinite(s.lng)
  );
  if (valid.length < 2) {
    const pt: [number, number] = valid[0] ? [valid[0].lng, valid[0].lat] : [72.8777, 19.076];
    return {
      geometry: { type: 'LineString', coordinates: [pt, pt] },
      distanceMeters: 0,
      durationSeconds: 0,
      legs: [],
      fallback: true,
    };
  }

  const mode = profile === 'driving' ? 'cab' : 'walk';
  const speedKmh = SPEED_KMH[mode];
  const legs: RouteLeg[] = [];
  let distanceMeters = 0;
  let durationSeconds = 0;

  for (let i = 1; i < valid.length; i++) {
    const prev = valid[i - 1];
    const curr = valid[i];
    const straightKm = haversineDistanceKm(prev.lat, prev.lng, curr.lat, curr.lng);
    const effectiveKm = straightKm * CIRCUITY_FACTOR;
    const legDist = Math.round(effectiveKm * 1000);
    const legDur = Math.round((effectiveKm / speedKmh) * 3600);
    legs.push({ distanceMeters: legDist, durationSeconds: legDur });
    distanceMeters += legDist;
    durationSeconds += legDur;
  }

  return {
    geometry: {
      type: 'LineString',
      coordinates: valid.map((s) => [s.lng, s.lat]),
    },
    distanceMeters,
    durationSeconds,
    legs,
    fallback: true,
  };
}

/**
 * Fetches road-following route geometry and leg metrics from GET /api/route.
 */
export async function fetchHopRoute(
  stops: ReadonlyArray<RouteStopCoord>,
  profile: RouteProfile = 'driving',
  options?: FetchOptions
): Promise<RouteResponse> {
  const { signal, baseUrl = '', fallbackOnNetworkError = true } = options ?? {};
  const valid = stops.filter(
    (s) =>
      typeof s.lat === 'number' &&
      typeof s.lng === 'number' &&
      Number.isFinite(s.lat) &&
      Number.isFinite(s.lng)
  );
  if (valid.length < 2) {
    return getFallbackHopRoute(valid, profile);
  }

  const coordsParam = valid.map((s) => `${s.lng},${s.lat}`).join(';');
  const url = `${baseUrl}/api/route?coords=${encodeURIComponent(coordsParam)}&profile=${encodeURIComponent(profile)}`;

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });

    if (!response.ok) {
      if (fallbackOnNetworkError) {
        return getFallbackHopRoute(valid, profile);
      }
      throw new ApiError(`HTTP error ${response.status}`, response.status, response.statusText);
    }

    const json: unknown = await response.json();
    const parsed = safeParseRouteResponse(json);
    if (!parsed.success) {
      if (fallbackOnNetworkError) {
        return getFallbackHopRoute(valid, profile);
      }
      throw new ApiError('Invalid route response schema', response.status, response.statusText);
    }

    return parsed.data;
  } catch (err) {
    if (fallbackOnNetworkError) {
      return getFallbackHopRoute(valid, profile);
    }
    if (err instanceof ApiError) {
      throw err;
    }
    throw new ApiError(err instanceof Error ? err.message : String(err), 0, 'Network Error');
  }
}

export interface FetchLiquorsParams {
  q?: string;
  category?: string;
  brand?: string;
  sort?: LiquorSortOption;
  offset?: number;
  limit?: number;
  includeFacets?: boolean;
}

/**
 * Fetches Mumbai state MRP liquors from GET /api/liquors
 */
export async function fetchLiquors(
  params: FetchLiquorsParams = {},
  options?: FetchOptions
): Promise<LiquorsResponse> {
  const { signal, dataVersion, baseUrl = '' } = options ?? {};
  const qs = new URLSearchParams();
  if (params.q && params.q.trim()) qs.set('q', params.q.trim());
  if (params.category) qs.set('category', params.category);
  if (params.brand) qs.set('brand', params.brand);
  if (params.sort) qs.set('sort', params.sort);
  if (params.offset !== undefined) qs.set('offset', String(params.offset));
  if (params.limit !== undefined) qs.set('limit', String(params.limit));
  if (params.includeFacets === false) qs.set('includeFacets', '0');
  if (dataVersion !== undefined) qs.set('v', String(dataVersion));

  const query = qs.toString();
  const url = `${baseUrl}/api/liquors${query ? `?${query}` : ''}`;

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });

    if (!response.ok) {
      throw new ApiError(
        `Failed to load liquor MRP catalog (HTTP ${response.status})`,
        response.status,
        response.statusText
      );
    }

    const json: unknown = await response.json();
    const parsed = safeParseLiquorsResponse(json);
    if (!parsed.success) {
      throw new ApiError(
        'Invalid liquors response schema',
        response.status,
        response.statusText,
        parsed.error
      );
    }

    return parsed.data;
  } catch (err) {
    if (err instanceof ApiError) {
      throw err;
    }
    throw new ApiError(err instanceof Error ? err.message : String(err), 0, 'Network Error');
  }
}
