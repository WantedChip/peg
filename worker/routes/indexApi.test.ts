/// <reference types="@cloudflare/workers-types" />
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handleIndex } from './indexApi';
import type { Env } from '../index';
import { indexResponseSchema } from '../../src/core/schemas';

interface MockDbOptions {
  metaRows?: Array<{ key: string; value: string }>;
  zoneRows?: Array<{ id: string; name: string; status: string }>;
  venueRows?: Array<{
    id: string;
    zone_id: string;
    type: string;
    name: string;
    lat: number;
    lng: number;
    price_band: string | number | null;
  }>;
  hourRows?: Array<{
    venue_id: string;
    dow: number;
    open_min: number;
    close_min: number;
  }>;
  happyHourRows?: Array<{ venue_id: string }>;
  tagRows?: Array<{ venue_id: string; tag_id: string }>;
  verifiedRows?: Array<{ venue_id: string; latest_verified_at: string | null }>;
  failQuery?: boolean | ((query: string) => boolean);
  errorMessage?: string;
}

function createMockD1(options: MockDbOptions): D1Database {
  return {
    prepare: vi.fn().mockImplementation((query: string) => {
      const shouldFail =
        options.failQuery === true ||
        (typeof options.failQuery === 'function' && options.failQuery(query));

      if (shouldFail) {
        return {
          bind: vi.fn().mockReturnThis(),
          all: vi.fn().mockRejectedValue(new Error(options.errorMessage || 'D1 failure')),
          first: vi.fn().mockRejectedValue(new Error(options.errorMessage || 'D1 failure')),
        };
      }

      return {
        bind: vi.fn().mockReturnThis(),
        all: vi.fn().mockImplementation(async () => {
          if (query.includes('FROM meta')) {
            return { results: options.metaRows ?? [], success: true, meta: {} };
          }
          if (query.includes('FROM zones')) {
            return { results: options.zoneRows ?? [], success: true, meta: {} };
          }
          if (query.includes('FROM venues')) {
            return { results: options.venueRows ?? [], success: true, meta: {} };
          }
          if (query.includes('FROM venue_hours') && !query.includes('MAX(verified_at)')) {
            return { results: options.hourRows ?? [], success: true, meta: {} };
          }
          if (query.includes('FROM happy_hours') && !query.includes('MAX(verified_at)')) {
            return { results: options.happyHourRows ?? [], success: true, meta: {} };
          }
          if (query.includes('FROM venue_tags')) {
            return { results: options.tagRows ?? [], success: true, meta: {} };
          }
          if (query.includes('MAX(verified_at)')) {
            return { results: options.verifiedRows ?? [], success: true, meta: {} };
          }
          return { results: [], success: true, meta: {} };
        }),
        first: vi.fn().mockImplementation(async () => {
          if (query.includes('FROM meta')) {
            const found = options.metaRows?.[0];
            return found ? { value: found.value } : null;
          }
          return null;
        }),
      };
    }),
  } as unknown as D1Database;
}

describe('Worker route: handleIndex (/api/index)', () => {
  const dummyAssets = {
    fetch: vi.fn().mockResolvedValue(new Response('ok')),
  } as unknown as Fetcher;

  const sampleMeta = [
    { key: 'data_version', value: '3' },
    { key: 'built_at', value: '2026-11-20T20:00:00.000Z' },
  ];

  const sampleZones = [
    { id: 'bandra', name: 'Bandra', status: 'live' },
    { id: 'colaba', name: 'Colaba', status: 'live' },
  ];

  const sampleVenues = [
    {
      id: 'venue_1',
      zone_id: 'bandra',
      type: 'brewery',
      name: 'Bandra Taproom',
      lat: 19.055,
      lng: 72.836,
      price_band: 2,
    },
    {
      id: 'venue_2',
      zone_id: 'colaba',
      type: 'bar',
      name: 'Colaba Dive Bar',
      lat: 18.918,
      lng: 72.828,
      price_band: null,
    },
  ];

  const sampleHours = [
    { venue_id: 'venue_1', dow: 0, open_min: 720, close_min: 1530 },
    { venue_id: 'venue_1', dow: 1, open_min: 720, close_min: 1530 },
    { venue_id: 'venue_1', dow: 2, open_min: 720, close_min: 1530 },
    { venue_id: 'venue_1', dow: 3, open_min: 720, close_min: 1530 },
    { venue_id: 'venue_1', dow: 4, open_min: 720, close_min: 1530 },
    { venue_id: 'venue_1', dow: 5, open_min: 720, close_min: 1530 },
    { venue_id: 'venue_1', dow: 6, open_min: 720, close_min: 1530 },
  ];

  const sampleHappyHours = [{ venue_id: 'venue_1' }];
  const sampleTags = [
    { venue_id: 'venue_1', tag_id: 'craft_beer' },
    { venue_id: 'venue_1', tag_id: 'outdoor' },
  ];
  const sampleVerified = [
    { venue_id: 'venue_1', latest_verified_at: '2026-11-20 18:30:00' },
  ];

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('returns status 200 with compact IndexVenue list matching indexResponseSchema', async () => {
    const mockDb = createMockD1({
      metaRows: sampleMeta,
      zoneRows: sampleZones,
      venueRows: sampleVenues,
      hourRows: sampleHours,
      happyHourRows: sampleHappyHours,
      tagRows: sampleTags,
      verifiedRows: sampleVerified,
    });

    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/index');
    const response = await handleIndex(request, env);

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('application/json');
    expect(response.headers.get('Cache-Control')).toBe(
      'public, max-age=300, stale-while-revalidate=86400'
    );

    const data = await response.json();
    const validated = indexResponseSchema.safeParse(data);
    expect(validated.success).toBe(true);

    if (validated.success) {
      expect(validated.data.dataVersion).toBe(3);
      expect(validated.data.builtAt).toBe('2026-11-20T20:00:00.000Z');
      expect(validated.data.zones).toHaveLength(2);
      expect(validated.data.venues).toHaveLength(2);

      const v1 = validated.data.venues.find((v) => v.id === 'venue_1')!;
      expect(v1.n).toBe('Bandra Taproom');
      expect(v1.t).toBe('brewery');
      expect(v1.pb).toBe(2);
      expect(v1.hh).toBe(true);
      expect(v1.tg).toEqual(['craft_beer', 'outdoor']);
      expect(v1.vd).toBe('2026-11-20T18:30:00Z');
      expect(v1.h).toHaveLength(7);
      expect(v1.h![0]).toEqual([[720, 1530]]);

      const v2 = validated.data.venues.find((v) => v.id === 'venue_2')!;
      expect(v2.n).toBe('Colaba Dive Bar');
      expect(v2.pb).toBeNull();
      expect(v2.hh).toBe(false);
      expect(v2.tg).toEqual([]);
      expect(v2.vd).toBeNull();
      expect(v2.h).toBeNull();
    }
  });

  it('sets immutable Cache-Control when ?v= matches dataVersion', async () => {
    const mockDb = createMockD1({
      metaRows: sampleMeta,
      zoneRows: sampleZones,
      venueRows: sampleVenues,
    });

    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/index?v=3');
    const response = await handleIndex(request, env);

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe(
      'public, max-age=31536000, immutable'
    );
  });

  it('sets stale-while-revalidate Cache-Control when ?v= does not match dataVersion', async () => {
    const mockDb = createMockD1({
      metaRows: sampleMeta,
      zoneRows: sampleZones,
      venueRows: sampleVenues,
    });

    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/index?v=1');
    const response = await handleIndex(request, env);

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe(
      'public, max-age=300, stale-while-revalidate=86400'
    );
  });

  it('sets Access-Control-Allow-Origin only when Origin matches same-origin URL', async () => {
    const mockDb = createMockD1({
      metaRows: sampleMeta,
      zoneRows: sampleZones,
      venueRows: sampleVenues,
    });

    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    // Same-origin request
    const sameOriginReq = new Request('http://localhost:8787/api/index', {
      headers: { Origin: 'http://localhost:8787' },
    });
    const sameOriginRes = await handleIndex(sameOriginReq, env);
    expect(sameOriginRes.headers.get('Access-Control-Allow-Origin')).toBe(
      'http://localhost:8787'
    );

    // Cross-origin request
    const crossOriginReq = new Request('http://localhost:8787/api/index', {
      headers: { Origin: 'https://malicious.example.com' },
    });
    const crossOriginRes = await handleIndex(crossOriginReq, env);
    expect(crossOriginRes.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('utilizes caches.default when present: hits return cached response without D1 queries', async () => {
    const cachedBody = JSON.stringify({
      dataVersion: 3,
      builtAt: '2026-11-20T20:00:00.000Z',
      zones: [{ id: 'bandra', name: 'Bandra', status: 'live' }],
      venues: [],
    });
    const mockCachedResponse = new Response(cachedBody, {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });

    const mockCache = {
      match: vi.fn().mockResolvedValue(mockCachedResponse),
      put: vi.fn().mockResolvedValue(undefined),
    };

    // Mock global caches
    const originalCaches = (globalThis as unknown as { caches: unknown }).caches;
    (globalThis as unknown as { caches: unknown }).caches = {
      default: mockCache,
    };

    try {
      const mockDb = createMockD1({
        failQuery: true, // Should NOT be called because cache hits first
      });

      const env: Env = {
        DB: mockDb,
        ASSETS: dummyAssets,
        TURNSTILE_SITE_KEY: 'test-site-key',
      };

      const request = new Request('http://localhost:8787/api/index?v=3');
      const response = await handleIndex(request, env);

      expect(mockCache.match).toHaveBeenCalled();
      expect(mockDb.prepare).not.toHaveBeenCalled();
      expect(response.status).toBe(200);

      const data = (await response.json()) as { dataVersion: number };
      expect(data.dataVersion).toBe(3);
    } finally {
      (globalThis as unknown as { caches: unknown }).caches = originalCaches;
    }
  });

  it('stores response in caches.default on cache miss', async () => {
    const mockCache = {
      match: vi.fn().mockResolvedValue(null),
      put: vi.fn().mockResolvedValue(undefined),
    };

    const originalCaches = (globalThis as unknown as { caches: unknown }).caches;
    (globalThis as unknown as { caches: unknown }).caches = {
      default: mockCache,
    };

    try {
      const mockDb = createMockD1({
        metaRows: sampleMeta,
        zoneRows: sampleZones,
        venueRows: sampleVenues,
      });

      const env: Env = {
        DB: mockDb,
        ASSETS: dummyAssets,
        TURNSTILE_SITE_KEY: 'test-site-key',
      };

      const request = new Request('http://localhost:8787/api/index');
      const response = await handleIndex(request, env);

      expect(response.status).toBe(200);
      expect(mockCache.match).toHaveBeenCalled();
      expect(mockCache.put).toHaveBeenCalled();
    } finally {
      (globalThis as unknown as { caches: unknown }).caches = originalCaches;
    }
  });

  it('handles HEAD requests returning status 200 with null body and headers', async () => {
    const mockDb = createMockD1({
      metaRows: sampleMeta,
      zoneRows: sampleZones,
      venueRows: sampleVenues,
    });

    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/index', { method: 'HEAD' });
    const response = await handleIndex(request, env);

    expect(response.status).toBe(200);
    expect(response.body).toBeNull();
    expect(response.headers.get('Content-Type')).toContain('application/json');
    expect(response.headers.get('Cache-Control')).toBeDefined();
  });

  it('returns 405 Method Not Allowed for non-GET/HEAD methods', async () => {
    const mockDb = createMockD1({});
    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      const request = new Request('http://localhost:8787/api/index', { method });
      const response = await handleIndex(request, env);

      expect(response.status).toBe(405);
      expect(response.headers.get('Allow')).toBe('GET, HEAD');
      const data = await response.json();
      expect(data).toEqual({ error: 'Method Not Allowed' });
    }
  });

  it('returns status 500 when D1 database query fails', async () => {
    const mockDb = createMockD1({
      failQuery: true,
      errorMessage: 'D1 connection dropped',
    });

    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/index');
    const response = await handleIndex(request, env);

    expect(response.status).toBe(500);
    const data = await response.json();
    expect(data).toEqual({
      error: 'Internal Server Error',
      message: 'D1 connection dropped',
    });
  });

  it('handles empty database gracefully with fallback defaults', async () => {
    const mockDb = createMockD1({
      metaRows: [],
      zoneRows: [],
      venueRows: [],
    });

    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/index');
    const response = await handleIndex(request, env);

    expect(response.status).toBe(200);
    const data = await response.json();
    const validated = indexResponseSchema.safeParse(data);
    expect(validated.success).toBe(true);
    if (validated.success) {
      expect(validated.data.dataVersion).toBe(1);
      expect(validated.data.zones).toEqual([]);
      expect(validated.data.venues).toEqual([]);
    }
  });
});
