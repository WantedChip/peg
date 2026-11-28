/// <reference types="@cloudflare/workers-types" />
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import worker, { Env } from './index';

interface MockMetaRow {
  key: string;
  value: string;
}

interface MockDryDayRow {
  date: string;
  scope: string;
  note: string | null;
  source_url: string | null;
}

interface MockZoneRow {
  id: string;
  name: string;
  status: string;
}

interface MockVenueRow {
  id: string;
  zone_id: string;
  type: string;
  name: string;
  lat: number;
  lng: number;
  price_band: number | null;
  address?: string | null;
  website?: string | null;
  instagram?: string | null;
  cost_for_two_inr?: number | null;
}

function createMockD1(options: {
  metaRows?: MockMetaRow[];
  dryDaysRows?: MockDryDayRow[];
  zoneRows?: MockZoneRow[];
  venueRows?: MockVenueRow[];
  failQuery?: boolean | ((query: string) => boolean);
  errorMessage?: string;
}): D1Database {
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
          run: vi.fn().mockRejectedValue(new Error(options.errorMessage || 'D1 failure')),
        };
      }

      return {
        bind: vi.fn().mockReturnThis(),
        all: vi.fn().mockImplementation(async () => {
          if (query.includes('meta')) {
            return {
              results: options.metaRows ?? [],
              success: true,
              meta: {},
            };
          }
          if (query.includes('dry_days')) {
            return {
              results: options.dryDaysRows ?? [],
              success: true,
              meta: {},
            };
          }
          if (query.includes('FROM zones')) {
            return {
              results: options.zoneRows ?? [],
              success: true,
              meta: {},
            };
          }
          if (query.includes('FROM venues')) {
            return {
              results: options.venueRows ?? [],
              success: true,
              meta: {},
            };
          }
          return { results: [], success: true, meta: {} };
        }),
        first: vi.fn().mockImplementation(async () => {
          if (query.includes('FROM meta')) {
            const found = options.metaRows?.[0];
            return found ? { value: found.value } : null;
          }
          if (query.includes('FROM zones')) {
            const found = options.zoneRows?.[0];
            return found ? { id: found.id } : null;
          }
          return null;
        }),
        run: vi.fn().mockImplementation(async () => {
          return { success: true, meta: { changes: 1 } };
        }),
      };
    }),
  } as unknown as D1Database;
}

describe('Cloudflare Worker entry point', () => {
  const mockAssets: Fetcher = {
    fetch: vi.fn().mockImplementation(async () => {
      return new Response('static asset content', { status: 200 });
    }),
  } as unknown as Fetcher;

  const mockCtx = {} as unknown as ExecutionContext;

  it('handles /api/health returning { ok: true } as JSON', async () => {
    const mockEnv: Env = {
      DB: createMockD1({}),
      ASSETS: mockAssets,
      TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    };

    const request = new Request('http://localhost:8787/api/health');
    const response = await worker.fetch(request, mockEnv, mockCtx);

    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data).toEqual({ ok: true });
  });

  it('handles /api/meta querying D1 and returning { dataVersion, builtAt } with Cache-Control header', async () => {
    const mockEnv: Env = {
      DB: createMockD1({
        metaRows: [
          { key: 'data_version', value: '5' },
          { key: 'built_at', value: '2026-11-20T21:00:00.000Z' },
          { key: 'zones_count', value: '16' },
          { key: 'venues_count', value: '25' },
        ],
      }),
      ASSETS: mockAssets,
      TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    };

    const request = new Request('http://localhost:8787/api/meta');
    const response = await worker.fetch(request, mockEnv, mockCtx);

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=60');

    const data = await response.json();
    expect(data).toEqual({
      dataVersion: 5,
      builtAt: '2026-11-20T21:00:00.000Z',
      zonesCount: 16,
      venuesCount: 25,
    });
  });

  it('handles /api/dry-days querying D1 and returning dry days list with Cache-Control header', async () => {
    const mockEnv: Env = {
      DB: createMockD1({
        metaRows: [{ key: 'data_version', value: '5' }],
        dryDaysRows: [
          {
            date: '2026-01-26',
            scope: 'maharashtra',
            note: 'Republic Day',
            source_url: 'https://state.example.gov/dry-days',
          },
          {
            date: '2026-08-15',
            scope: 'maharashtra',
            note: 'Independence Day',
            source_url: 'https://state.example.gov/dry-days',
          },
        ],
      }),
      ASSETS: mockAssets,
      TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    };

    const request = new Request('http://localhost:8787/api/dry-days');
    const response = await worker.fetch(request, mockEnv, mockCtx);

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe(
      'public, max-age=300, stale-while-revalidate=86400'
    );

    const data = await response.json();
    expect(data).toEqual({
      dataVersion: 5,
      dryDays: [
        {
          date: '2026-01-26',
          scope: 'maharashtra',
          note: 'Republic Day',
          sourceUrl: 'https://state.example.gov/dry-days',
        },
        {
          date: '2026-08-15',
          scope: 'maharashtra',
          note: 'Independence Day',
          sourceUrl: 'https://state.example.gov/dry-days',
        },
      ],
    });
  });

  it('handles /api/index querying D1 and returning IndexResponse with Cache-Control header', async () => {
    const mockEnv: Env = {
      DB: createMockD1({
        metaRows: [
          { key: 'data_version', value: '5' },
          { key: 'built_at', value: '2026-11-20T21:00:00.000Z' },
        ],
        zoneRows: [{ id: 'bandra', name: 'Bandra', status: 'live' }],
        venueRows: [
          {
            id: 'v_bandra_1',
            zone_id: 'bandra',
            type: 'brewery',
            name: 'Bandra Taproom',
            lat: 19.055,
            lng: 72.836,
            price_band: 2,
          },
        ],
      }),
      ASSETS: mockAssets,
      TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    };

    const request = new Request('http://localhost:8787/api/index');
    const response = await worker.fetch(request, mockEnv, mockCtx);

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe(
      'public, max-age=300, stale-while-revalidate=86400'
    );

    const data = (await response.json()) as { dataVersion: number; zones: unknown[]; venues: unknown[] };
    expect(data.dataVersion).toBe(5);
    expect(data.zones).toHaveLength(1);
    expect(data.venues).toHaveLength(1);
  });

  it('handles /api/zones/:id querying D1 and returning ZoneResponse with Cache-Control header', async () => {
    const mockEnv: Env = {
      DB: createMockD1({
        metaRows: [{ key: 'data_version', value: '5' }],
        zoneRows: [{ id: 'bandra', name: 'Bandra', status: 'live' }],
        venueRows: [
          {
            id: 'v_bandra_1',
            zone_id: 'bandra',
            type: 'brewery',
            name: 'Bandra Taproom',
            lat: 19.055,
            lng: 72.836,
            price_band: 2,
            address: 'Hill Road, Bandra',
            website: null,
            instagram: null,
            cost_for_two_inr: 1500,
          },
        ],
      }),
      ASSETS: mockAssets,
      TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    };

    const request = new Request('http://localhost:8787/api/zones/bandra');
    const response = await worker.fetch(request, mockEnv, mockCtx);

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe(
      'public, max-age=300, stale-while-revalidate=86400'
    );

    const data = (await response.json()) as { dataVersion: number; zoneId: string; venues: unknown[] };
    expect(data.dataVersion).toBe(5);
    expect(data.zoneId).toBe('bandra');
    expect(data.venues).toHaveLength(1);
  });

  it('handles /api/zones/:id returning 404 when zone does not exist', async () => {
    const mockEnv: Env = {
      DB: createMockD1({
        zoneRows: [],
      }),
      ASSETS: mockAssets,
      TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    };

    const request = new Request('http://localhost:8787/api/zones/nonexistent-zone');
    const response = await worker.fetch(request, mockEnv, mockCtx);

    expect(response.status).toBe(404);
    const data = await response.json();
    expect(data).toEqual({ error: 'Zone not found' });
  });

  it('returns status 500 when D1 query fails on /api/meta', async () => {
    const mockEnv: Env = {
      DB: createMockD1({ failQuery: true, errorMessage: 'D1 connection error' }),
      ASSETS: mockAssets,
      TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    };

    const request = new Request('http://localhost:8787/api/meta');
    const response = await worker.fetch(request, mockEnv, mockCtx);

    expect(response.status).toBe(500);
    const data = await response.json();
    expect(data).toEqual({
      error: 'Internal Server Error',
      message: 'D1 connection error',
    });
  });

  it('returns status 500 when D1 query fails on /api/dry-days', async () => {
    const mockEnv: Env = {
      DB: createMockD1({
        failQuery: (q) => q.includes('dry_days'),
        errorMessage: 'D1 query failed',
      }),
      ASSETS: mockAssets,
      TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    };

    const request = new Request('http://localhost:8787/api/dry-days');
    const response = await worker.fetch(request, mockEnv, mockCtx);

    expect(response.status).toBe(500);
    const data = await response.json();
    expect(data).toEqual({
      error: 'Internal Server Error',
      message: 'D1 query failed',
    });
  });

  it('returns status 500 when D1 query fails on /api/index', async () => {
    const mockEnv: Env = {
      DB: createMockD1({
        failQuery: (q) => q.includes('FROM venues'),
        errorMessage: 'D1 index query failed',
      }),
      ASSETS: mockAssets,
      TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    };

    const request = new Request('http://localhost:8787/api/index');
    const response = await worker.fetch(request, mockEnv, mockCtx);

    expect(response.status).toBe(500);
    const data = await response.json();
    expect(data).toEqual({
      error: 'Internal Server Error',
      message: 'D1 index query failed',
    });
  });

  it('returns status 500 when D1 query fails on /api/zones/:id', async () => {
    const mockEnv: Env = {
      DB: createMockD1({
        zoneRows: [{ id: 'bandra', name: 'Bandra', status: 'live' }],
        failQuery: (q) => q.includes('FROM venues'),
        errorMessage: 'D1 zone query failed',
      }),
      ASSETS: mockAssets,
      TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    };

    const request = new Request('http://localhost:8787/api/zones/bandra');
    const response = await worker.fetch(request, mockEnv, mockCtx);

    expect(response.status).toBe(500);
    const data = await response.json();
    expect(data).toEqual({
      error: 'Internal Server Error',
      message: 'D1 zone query failed',
    });
  });

  it('routes POST /api/corrections to corrections handler', async () => {
    const mockEnv: Env = {
      DB: createMockD1({}),
      ASSETS: mockAssets,
      TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
      TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
    };

    const request = new Request('http://localhost:8787/api/corrections', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        venueId: 'v1',
        field: 'price',
        proposedValue: '₹300',
        turnstileToken: 'dummy-token',
      }),
    });

    const response = await worker.fetch(request, mockEnv, mockCtx);
    expect(response.status).toBe(201);
    const json = await response.json();
    expect(json).toHaveProperty('success', true);
    expect(json).toHaveProperty('status', 'pending');
  });

  it('delegates unhandled requests to static assets via env.ASSETS.fetch', async () => {
    const mockEnv: Env = {
      DB: createMockD1({}),
      ASSETS: mockAssets,
      TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    };

    const request = new Request('http://localhost:8787/about');
    const response = await worker.fetch(request, mockEnv, mockCtx);

    expect(mockAssets.fetch).toHaveBeenCalledWith(request);
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toBe('static asset content');
  });
});

describe('Cloudflare Worker & Wrangler configuration', () => {
  it('validates wrangler.jsonc contains required routing, assets, D1, and vars schema', () => {
    const configRaw = fs.readFileSync('wrangler.jsonc', 'utf-8');
    const config = JSON.parse(configRaw);

    expect(config.main).toBe('worker/index.ts');
    expect(config.compatibility_date).toBe('2026-11-01');
    expect(config.assets).toEqual({
      directory: './dist',
      not_found_handling: 'single-page-application',
      run_worker_first: ['/api/*'],
    });
    expect(config.d1_databases).toHaveLength(1);
    expect(config.d1_databases[0]).toMatchObject({
      binding: 'DB',
      database_name: 'peg',
      migrations_dir: 'database/migrations',
    });
    expect(typeof config.d1_databases[0].database_id).toBe('string');
    expect(config.d1_databases[0].database_id.length).toBeGreaterThan(0);

    expect(config.vars).toBeDefined();
    expect(typeof config.vars.TURNSTILE_SITE_KEY).toBe('string');
    expect(config.vars.TURNSTILE_SITE_KEY.length).toBeGreaterThan(0);
  });

  it('validates package.json contains wrangler and worker:dev script', () => {
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf-8'));
    expect(pkg.devDependencies.wrangler).toBeDefined();
    expect(pkg.scripts['worker:dev']).toBe('wrangler dev');
  });
});
