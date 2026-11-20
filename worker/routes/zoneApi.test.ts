/// <reference types="@cloudflare/workers-types" />
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handleZone } from './zoneApi';
import type { Env } from '../index';
import { zoneResponseSchema } from '../../src/core/schemas';

interface MockDbOptions {
  zoneExists?: boolean;
  metaRows?: Array<{ key: string; value: string }>;
  venueRows?: Array<{
    id: string;
    address: string | null;
    website: string | null;
    instagram: string | null;
    cost_for_two_inr: number | null;
  }>;
  tagRows?: Array<{
    venue_id: string;
    id: string;
    label: string;
  }>;
  menuRows?: Array<{
    id: string;
    venue_id: string;
    category: string;
    name: string;
    brand: string | null;
    serving: string | null;
    volume_ml: number | null;
    price_inr: number;
    price_includes_tax: number | null;
    is_signature: number;
    verified_at: string | null;
  }>;
  happyRows?: Array<{
    id: string;
    venue_id: string;
    dow_mask: number;
    start_min: number;
    end_min: number;
    rule_type: string;
    rule_json: string;
    summary: string;
  }>;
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
          if (query.includes('FROM venue_tags')) {
            return { results: options.tagRows ?? [], success: true, meta: {} };
          }
          if (query.includes('FROM menu_items')) {
            return { results: options.menuRows ?? [], success: true, meta: {} };
          }
          if (query.includes('FROM happy_hours')) {
            return { results: options.happyRows ?? [], success: true, meta: {} };
          }
          if (query.includes('FROM venues')) {
            return { results: options.venueRows ?? [], success: true, meta: {} };
          }
          return { results: [], success: true, meta: {} };
        }),
        first: vi.fn().mockImplementation(async () => {
          if (query.includes('FROM zones')) {
            return options.zoneExists !== false ? { id: 'bandra' } : null;
          }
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

describe('Worker route: handleZone (/api/zones/:id)', () => {
  const dummyAssets = {
    fetch: vi.fn().mockResolvedValue(new Response('ok')),
  } as unknown as Fetcher;

  const sampleMeta = [{ key: 'data_version', value: '4' }];

  const sampleVenues = [
    {
      id: 'venue_bandra_1',
      address: 'Plot 101, Hill Road, Bandra West',
      website: 'https://bandrataproom.example.com',
      instagram: 'https://instagram.com/bandrataproom',
      cost_for_two_inr: 1600,
    },
  ];

  const sampleTags = [
    { venue_id: 'venue_bandra_1', id: 'craft_beer', label: 'Craft Beer' },
    { venue_id: 'venue_bandra_1', id: 'outdoor', label: 'Outdoor Seating' },
  ];

  const sampleMenu = [
    {
      id: 'item_1',
      venue_id: 'venue_bandra_1',
      category: 'beer',
      name: 'Bandra Blonde Ale Pint',
      brand: 'Peg Brew',
      serving: 'pint',
      volume_ml: 473,
      price_inr: 350,
      price_includes_tax: 0,
      is_signature: 1,
      verified_at: '2026-11-20 12:00:00',
    },
    {
      id: 'item_2',
      venue_id: 'venue_bandra_1',
      category: 'whisky',
      name: 'Single Malt Peg',
      brand: 'Malt Co',
      serving: 'peg30',
      volume_ml: 30,
      price_inr: 550,
      price_includes_tax: 1,
      is_signature: 0,
      verified_at: '2026-11-20T12:00:00.000Z',
    },
  ];

  const sampleHappy = [
    {
      id: 'hh_1',
      venue_id: 'venue_bandra_1',
      dow_mask: 31,
      start_min: 960,
      end_min: 1200,
      rule_type: 'bogo',
      rule_json: JSON.stringify({ type: 'bogo' }),
      summary: 'Buy 1 Get 1 on all craft beers Mon-Fri 16:00-20:00',
    },
  ];

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('returns status 200 with complete zone venue details matching zoneResponseSchema', async () => {
    const mockDb = createMockD1({
      zoneExists: true,
      metaRows: sampleMeta,
      venueRows: sampleVenues,
      tagRows: sampleTags,
      menuRows: sampleMenu,
      happyRows: sampleHappy,
    });

    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/zones/bandra');
    const response = await handleZone(request, env, undefined, 'bandra');

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('application/json');
    expect(response.headers.get('Cache-Control')).toBe(
      'public, max-age=300, stale-while-revalidate=86400'
    );

    const data = await response.json();
    const validated = zoneResponseSchema.safeParse(data);
    expect(validated.success).toBe(true);

    if (validated.success) {
      expect(validated.data.dataVersion).toBe(4);
      expect(validated.data.zoneId).toBe('bandra');
      expect(validated.data.venues).toHaveLength(1);

      const v = validated.data.venues[0];
      expect(v.id).toBe('venue_bandra_1');
      expect(v.address).toBe('Plot 101, Hill Road, Bandra West');
      expect(v.website).toBe('https://bandrataproom.example.com');
      expect(v.instagram).toBe('https://instagram.com/bandrataproom');
      expect(v.costForTwoInr).toBe(1600);

      expect(v.tags).toEqual([
        { id: 'craft_beer', label: 'Craft Beer' },
        { id: 'outdoor', label: 'Outdoor Seating' },
      ]);

      expect(v.menu).toHaveLength(2);
      expect(v.menu[0]).toEqual({
        id: 'item_1',
        cat: 'beer',
        name: 'Bandra Blonde Ale Pint',
        serving: 'pint',
        volumeMl: 473,
        priceInr: 350,
        inclTax: false,
        signature: true,
        verifiedAt: '2026-11-20T12:00:00Z',
      });
      expect(v.menu[1]).toEqual({
        id: 'item_2',
        cat: 'whisky',
        name: 'Single Malt Peg',
        serving: 'peg30',
        volumeMl: 30,
        priceInr: 550,
        inclTax: true,
        signature: false,
        verifiedAt: '2026-11-20T12:00:00.000Z',
      });

      expect(v.happyHours).toHaveLength(1);
      expect(v.happyHours[0]).toEqual({
        dowMask: 31,
        start: 960,
        end: 1200,
        rule: { type: 'bogo' },
        summary: 'Buy 1 Get 1 on all craft beers Mon-Fri 16:00-20:00',
      });
    }
  });

  it('returns status 404 when zone is not found in D1 zones table', async () => {
    const mockDb = createMockD1({
      zoneExists: false,
    });

    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/zones/unknown-zone');
    const response = await handleZone(request, env, undefined, 'unknown-zone');

    expect(response.status).toBe(404);
    const data = await response.json();
    expect(data).toEqual({ error: 'Zone not found' });
  });

  it('returns status 404 when zone ID cannot be extracted from URL or params', async () => {
    const mockDb = createMockD1({ zoneExists: true });
    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/zones/');
    const response = await handleZone(request, env, undefined, '');

    expect(response.status).toBe(404);
    const data = await response.json();
    expect(data).toEqual({ error: 'Zone not found' });
  });

  it('returns status 200 with empty venues array if zone has no active venues', async () => {
    const mockDb = createMockD1({
      zoneExists: true,
      metaRows: sampleMeta,
      venueRows: [],
    });

    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/zones/bandra');
    const response = await handleZone(request, env, undefined, 'bandra');

    expect(response.status).toBe(200);
    const data = await response.json();
    const validated = zoneResponseSchema.safeParse(data);
    expect(validated.success).toBe(true);
    if (validated.success) {
      expect(validated.data.venues).toEqual([]);
    }
  });

  it('sets immutable Cache-Control when ?v= matches dataVersion', async () => {
    const mockDb = createMockD1({
      zoneExists: true,
      metaRows: sampleMeta,
      venueRows: sampleVenues,
    });

    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/zones/bandra?v=4');
    const response = await handleZone(request, env, undefined, 'bandra');

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe(
      'public, max-age=31536000, immutable'
    );
  });

  it('utilizes caches.default when present: hits return cached response without D1 queries', async () => {
    const cachedBody = JSON.stringify({
      dataVersion: 4,
      zoneId: 'bandra',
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

      const request = new Request('http://localhost:8787/api/zones/bandra?v=4');
      const response = await handleZone(request, env, undefined, 'bandra');

      expect(mockCache.match).toHaveBeenCalled();
      expect(mockDb.prepare).not.toHaveBeenCalled();
      expect(response.status).toBe(200);

      const data = (await response.json()) as { zoneId: string };
      expect(data.zoneId).toBe('bandra');
    } finally {
      (globalThis as unknown as { caches: unknown }).caches = originalCaches;
    }
  });

  it('handles malformed happy hour rule_json gracefully with fallback', async () => {
    const mockDb = createMockD1({
      zoneExists: true,
      metaRows: sampleMeta,
      venueRows: sampleVenues,
      happyRows: [
        {
          id: 'hh_bad',
          venue_id: 'venue_bandra_1',
          dow_mask: 127,
          start_min: 720,
          end_min: 1200,
          rule_type: 'bogo',
          rule_json: '{ bad json',
          summary: 'Fallback BOGO special',
        },
      ],
    });

    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/zones/bandra');
    const response = await handleZone(request, env, undefined, 'bandra');

    expect(response.status).toBe(200);
    const data = await response.json();
    const validated = zoneResponseSchema.safeParse(data);
    expect(validated.success).toBe(true);
    if (validated.success) {
      expect(validated.data.venues[0].happyHours[0].rule).toEqual({ type: 'bogo' });
    }
  });

  it('handles HEAD requests returning status 200 with null body and headers', async () => {
    const mockDb = createMockD1({
      zoneExists: true,
      metaRows: sampleMeta,
      venueRows: sampleVenues,
    });

    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/zones/bandra', {
      method: 'HEAD',
    });
    const response = await handleZone(request, env, undefined, 'bandra');

    expect(response.status).toBe(200);
    expect(response.body).toBeNull();
    expect(response.headers.get('Content-Type')).toContain('application/json');
    expect(response.headers.get('Cache-Control')).toBeDefined();
  });

  it('returns 405 Method Not Allowed for non-GET/HEAD methods', async () => {
    const mockDb = createMockD1({ zoneExists: true });
    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      const request = new Request('http://localhost:8787/api/zones/bandra', { method });
      const response = await handleZone(request, env, undefined, 'bandra');

      expect(response.status).toBe(405);
      expect(response.headers.get('Allow')).toBe('GET, HEAD');
      const data = await response.json();
      expect(data).toEqual({ error: 'Method Not Allowed' });
    }
  });

  it('returns status 500 when D1 database query fails', async () => {
    const mockDb = createMockD1({
      failQuery: true,
      errorMessage: 'D1 fatal error',
    });

    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/zones/bandra');
    const response = await handleZone(request, env, undefined, 'bandra');

    expect(response.status).toBe(500);
    const data = await response.json();
    expect(data).toEqual({
      error: 'Internal Server Error',
      message: 'D1 fatal error',
    });
  });
});
