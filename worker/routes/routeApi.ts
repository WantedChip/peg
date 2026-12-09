/// <reference types="@cloudflare/workers-types" />
import { z } from 'zod';
import type { Env } from '../index';
import type { RouteLeg, RouteProfile, RouteResponse } from '../../src/core/types';
import { haversineDistanceKm } from '../../src/core/filter';
import { CIRCUITY_FACTOR, SPEED_KMH } from '../../src/core/hop';
import { getCachedResponse, putCachedResponse, methodNotAllowedResponse } from '../utils/cache';

const INDIA_LNG_MIN = 68.0;
const INDIA_LNG_MAX = 97.5;
const INDIA_LAT_MIN = 6.5;
const INDIA_LAT_MAX = 37.5;
const OSRM_TIMEOUT_MS = 4000;

const profileParamSchema = z.enum(['driving', 'foot']);

const osrmResponseSchema = z.object({
  code: z.string(),
  routes: z
    .array(
      z.object({
        geometry: z.object({
          type: z.literal('LineString'),
          coordinates: z.array(z.tuple([z.number().finite(), z.number().finite()])).min(2),
        }),
        distance: z.number().finite().min(0),
        duration: z.number().finite().min(0),
        legs: z
          .array(
            z.object({
              distance: z.number().finite().min(0),
              duration: z.number().finite().min(0),
            })
          )
          .optional(),
      })
    )
    .min(1),
});

export interface ParsedCoordPair {
  lng: number;
  lat: number;
}

/**
 * Parses and validates the semicolon-separated `coords` query parameter (2 to 8 lng,lat pairs within India).
 */
export function parseRouteCoordsParam(rawCoords: string | null): ParsedCoordPair[] | null {
  if (!rawCoords || rawCoords.trim() === '') return null;
  const segments = rawCoords.split(';').map((s) => s.trim());
  if (segments.length < 2 || segments.length > 8) return null;

  const parsed: ParsedCoordPair[] = [];
  for (const segment of segments) {
    const parts = segment.split(',');
    if (parts.length !== 2) return null;
    const lng = Number(parts[0]);
    const lat = Number(parts[1]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
    if (lng < INDIA_LNG_MIN || lng > INDIA_LNG_MAX || lat < INDIA_LAT_MIN || lat > INDIA_LAT_MAX) {
      return null;
    }
    parsed.push({ lng, lat });
  }

  return parsed;
}

/**
 * Builds a deterministic Haversine straight-line fallback RouteResponse when OSRM is unavailable.
 */
export function buildFallbackRoute(
  coords: ParsedCoordPair[],
  profile: RouteProfile
): RouteResponse {
  const mode = profile === 'driving' ? 'cab' : 'walk';
  const speedKmh = SPEED_KMH[mode];
  const legs: RouteLeg[] = [];
  let totalDistanceMeters = 0;
  let totalDurationSeconds = 0;

  for (let i = 1; i < coords.length; i++) {
    const prev = coords[i - 1];
    const curr = coords[i];
    const straightKm = haversineDistanceKm(prev.lat, prev.lng, curr.lat, curr.lng);
    const effectiveKm = straightKm * CIRCUITY_FACTOR;
    const distanceMeters = Math.round(effectiveKm * 1000);
    const durationSeconds = Math.round((effectiveKm / speedKmh) * 3600);
    legs.push({ distanceMeters, durationSeconds });
    totalDistanceMeters += distanceMeters;
    totalDurationSeconds += durationSeconds;
  }

  return {
    geometry: {
      type: 'LineString',
      coordinates: coords.map((c) => [c.lng, c.lat]),
    },
    distanceMeters: totalDistanceMeters,
    durationSeconds: totalDurationSeconds,
    legs,
    fallback: true,
  };
}

function buildRoundedCacheRequest(
  requestUrl: string,
  coords: ParsedCoordPair[],
  profile: RouteProfile
): Request {
  const base = new URL(requestUrl);
  const roundedCoords = coords
    .map((c) => `${c.lng.toFixed(4)},${c.lat.toFixed(4)}`)
    .join(';');
  base.search = '';
  base.searchParams.set('coords', roundedCoords);
  base.searchParams.set('profile', profile);
  return new Request(base.toString(), { method: 'GET' });
}

/**
 * Handles GET /api/route requests.
 * Proxies road-following routes through OSRM with edge caching (max-age=3600)
 * and deterministic Haversine fallback on upstream errors or timeouts.
 */
export async function handleRoute(
  request: Request,
  _env: Env,
  ctx?: ExecutionContext
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return methodNotAllowedResponse();
  }

  const url = new URL(request.url);
  const coords = parseRouteCoordsParam(url.searchParams.get('coords'));
  if (!coords) {
    return Response.json(
      {
        error:
          'Invalid coords parameter: expected 2 to 8 semicolon-separated lng,lat pairs within India bounds',
      },
      { status: 400 }
    );
  }

  const rawProfile = url.searchParams.get('profile') ?? 'driving';
  const profileResult = profileParamSchema.safeParse(rawProfile);
  if (!profileResult.success) {
    return Response.json(
      { error: "Invalid profile parameter: expected 'driving' or 'foot'" },
      { status: 400 }
    );
  }
  const profile: RouteProfile = profileResult.data;

  const cacheKeyRequest = buildRoundedCacheRequest(request.url, coords, profile);
  const cached = await getCachedResponse(cacheKeyRequest);
  if (cached) {
    if (request.method === 'HEAD') {
      return new Response(null, {
        status: cached.status,
        statusText: cached.statusText,
        headers: cached.headers,
      });
    }
    return cached;
  }

  const osrmCoords = coords.map((c) => `${c.lng},${c.lat}`).join(';');
  const osrmProfile = profile === 'foot' ? 'foot' : 'driving';
  const osrmUrl = `https://router.project-osrm.org/route/v1/${osrmProfile}/${osrmCoords}?overview=full&geometries=geojson&steps=false`;

  try {
    const signal =
      typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(OSRM_TIMEOUT_MS)
        : undefined;

    const upstream = await fetch(osrmUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });

    if (!upstream.ok) {
      throw new Error(`OSRM upstream returned ${upstream.status}`);
    }

    const rawJson: unknown = await upstream.json();
    const parsed = osrmResponseSchema.safeParse(rawJson);
    if (!parsed.success || parsed.data.code !== 'Ok') {
      throw new Error('OSRM returned invalid or non-Ok route payload');
    }

    const primaryRoute = parsed.data.routes[0];
    const legs: RouteLeg[] = (primaryRoute.legs ?? []).map((leg) => ({
      distanceMeters: Math.round(leg.distance),
      durationSeconds: Math.round(leg.duration),
    }));

    const payload: RouteResponse = {
      geometry: {
        type: 'LineString',
        coordinates: primaryRoute.geometry.coordinates,
      },
      distanceMeters: Math.round(primaryRoute.distance),
      durationSeconds: Math.round(primaryRoute.duration),
      legs,
      fallback: false,
    };

    const response = new Response(
      request.method === 'HEAD' ? null : JSON.stringify(payload),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
        },
      }
    );

    if (request.method === 'GET') {
      await putCachedResponse(cacheKeyRequest, response, ctx);
    }

    return response;
  } catch (err) {
    console.warn('OSRM routing fallback triggered:', err instanceof Error ? err.message : String(err));
    const fallbackPayload = buildFallbackRoute(coords, profile);
    return new Response(
      request.method === 'HEAD' ? null : JSON.stringify(fallbackPayload),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      }
    );
  }
}
