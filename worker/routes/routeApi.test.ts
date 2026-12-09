/// <reference types="@cloudflare/workers-types" />
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { handleRoute, parseRouteCoordsParam, buildFallbackRoute } from './routeApi';
import type { Env } from '../index';
import { routeResponseSchema } from '../../src/core/schemas';

describe('worker/routes/routeApi (/api/route)', () => {
  const originalFetch = globalThis.fetch;

  const mockEnv = {
    DB: {} as D1Database,
    ASSETS: { fetch: vi.fn() } as unknown as Fetcher,
    TURNSTILE_SITE_KEY: 'test',
  } as Env;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('validates coords query parameter (2..8 stops within India bounds)', () => {
    expect(parseRouteCoordsParam('72.831,19.060;72.826,18.998')).toEqual([
      { lng: 72.831, lat: 19.06 },
      { lng: 72.826, lat: 18.998 },
    ]);

    // Single stop rejected
    expect(parseRouteCoordsParam('72.831,19.060')).toBeNull();
    // Empty rejected
    expect(parseRouteCoordsParam('')).toBeNull();
    // Outside India bounds rejected
    expect(parseRouteCoordsParam('72.831,19.060;2.3522,48.8566')).toBeNull();
    // Non-numeric rejected
    expect(parseRouteCoordsParam('abc,19.060;72.826,18.998')).toBeNull();
  });

  it('returns 400 for invalid coords or profile query parameters', async () => {
    const badCoordsReq = new Request('https://peg.test/api/route?coords=72.831,19.060');
    const badCoordsRes = await handleRoute(badCoordsReq, mockEnv);
    expect(badCoordsRes.status).toBe(400);

    const badProfileReq = new Request(
      'https://peg.test/api/route?coords=72.831,19.060;72.826,18.998&profile=flying'
    );
    const badProfileRes = await handleRoute(badProfileReq, mockEnv);
    expect(badProfileRes.status).toBe(400);
  });

  it('returns 405 for non-GET/HEAD methods', async () => {
    const postReq = new Request(
      'https://peg.test/api/route?coords=72.831,19.060;72.826,18.998',
      { method: 'POST' }
    );
    const res = await handleRoute(postReq, mockEnv);
    expect(res.status).toBe(405);
  });

  it('returns road-following OSRM GeoJSON on upstream success with edge Cache-Control', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          code: 'Ok',
          routes: [
            {
              geometry: {
                type: 'LineString',
                coordinates: [
                  [72.831, 19.06],
                  [72.829, 19.035],
                  [72.826, 18.998],
                ],
              },
              distance: 8420.4,
              duration: 1120.2,
              legs: [{ distance: 8420.4, duration: 1120.2 }],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const req = new Request(
      'https://peg.test/api/route?coords=72.831,19.060;72.826,18.998&profile=driving'
    );
    const res = await handleRoute(req, mockEnv);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=3600');

    const body = await res.json();
    const parsed = routeResponseSchema.parse(body);
    expect(parsed.fallback).toBe(false);
    expect(parsed.distanceMeters).toBe(8420);
    expect(parsed.durationSeconds).toBe(1120);
    expect(parsed.geometry.coordinates).toHaveLength(3);
  });

  it('falls back gracefully with 200 and straight-line Haversine route when OSRM fails or times out', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('OSRM timeout'));

    const req = new Request(
      'https://peg.test/api/route?coords=72.831,19.060;72.826,18.998&profile=foot'
    );
    const res = await handleRoute(req, mockEnv);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');

    const body = await res.json();
    const parsed = routeResponseSchema.parse(body);
    expect(parsed.fallback).toBe(true);
    expect(parsed.geometry.type).toBe('LineString');
    expect(parsed.geometry.coordinates).toEqual([
      [72.831, 19.06],
      [72.826, 18.998],
    ]);
    expect(parsed.legs).toHaveLength(1);
    expect(parsed.distanceMeters).toBeGreaterThan(0);
    expect(parsed.durationSeconds).toBeGreaterThan(0);
  });

  it('buildFallbackRoute produces deterministic leg metrics', () => {
    const fb = buildFallbackRoute(
      [
        { lng: 72.828, lat: 18.918 },
        { lng: 72.83, lat: 18.995 },
        { lng: 72.836, lat: 19.055 },
      ],
      'driving'
    );
    expect(fb.fallback).toBe(true);
    expect(fb.legs).toHaveLength(2);
    expect(fb.distanceMeters).toBe(fb.legs[0].distanceMeters + fb.legs[1].distanceMeters);
  });
});
