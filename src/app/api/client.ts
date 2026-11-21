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
} from '../../core/schemas';
import type {
  MetaResponse,
  IndexResponse,
  ZoneResponse,
  DryDaysResponse,
  CorrectionSubmission,
  CorrectionResponse,
} from '../../core/types';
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
