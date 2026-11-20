/// <reference types="@cloudflare/workers-types" />
import { describe, it, expect, vi } from 'vitest';
import { handleDryDays } from './dryDays';
import type { Env } from '../index';
import { dryDaysResponseSchema } from '../../src/core/schemas';

interface MockDryDayRow {
  date: string;
  scope: string;
  note: string | null;
  source_url: string | null;
}

function createMockDb(options: {
  metaRows?: Array<{ key: string; value: string }>;
  dryDaysRows?: MockDryDayRow[];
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
          all: vi.fn().mockRejectedValue(new Error(options.errorMessage || 'D1 execute error')),
          first: vi.fn().mockRejectedValue(new Error(options.errorMessage || 'D1 execute error')),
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
          return { results: [], success: true, meta: {} };
        }),
        first: vi.fn().mockImplementation(async () => {
          if (query.includes('meta')) {
            const found = options.metaRows?.[0];
            return found ? { value: found.value } : null;
          }
          return null;
        }),
      };
    }),
  } as unknown as D1Database;
}

describe('Worker route: handleDryDays', () => {
  const dummyAssets = {
    fetch: vi.fn().mockResolvedValue(new Response('ok')),
  } as unknown as Fetcher;

  it('returns status 200 with dry days list, dataVersion, and Cache-Control header', async () => {
    const mockDb = createMockDb({
      metaRows: [{ key: 'data_version', value: '3' }],
      dryDaysRows: [
        {
          date: '2026-01-26',
          scope: 'all',
          note: 'Republic Day',
          source_url: 'https://example.com/dry-days',
        },
        {
          date: '2026-05-01',
          scope: 'maharashtra',
          note: 'Maharashtra Day',
          source_url: null,
        },
        {
          date: '2026-10-02',
          scope: 'mumbai',
          note: 'Gandhi Jayanti',
          source_url: 'https://example.com/gandhi',
        },
      ],
    });

    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/dry-days');
    const response = await handleDryDays(request, env);

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe(
      'public, max-age=300, stale-while-revalidate=86400'
    );
    expect(response.headers.get('Content-Type')).toContain('application/json');

    const data = await response.json();
    expect(data).toEqual({
      dataVersion: 3,
      dryDays: [
        {
          date: '2026-01-26',
          scope: 'maharashtra',
          note: 'Republic Day',
          sourceUrl: 'https://example.com/dry-days',
        },
        {
          date: '2026-05-01',
          scope: 'maharashtra',
          note: 'Maharashtra Day',
          sourceUrl: null,
        },
        {
          date: '2026-10-02',
          scope: 'mumbai',
          note: 'Gandhi Jayanti',
          sourceUrl: 'https://example.com/gandhi',
        },
      ],
    });

    const parsed = dryDaysResponseSchema.safeParse(data);
    expect(parsed.success).toBe(true);
  });

  it('handles empty dry days table with dataVersion fallback', async () => {
    const mockDb = createMockDb({
      metaRows: [],
      dryDaysRows: [],
    });

    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/dry-days');
    const response = await handleDryDays(request, env);

    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data).toEqual({
      dataVersion: 1,
      dryDays: [],
    });

    const parsed = dryDaysResponseSchema.safeParse(data);
    expect(parsed.success).toBe(true);
  });

  it('handles HEAD requests returning headers with empty body', async () => {
    const mockDb = createMockDb({
      metaRows: [{ key: 'data_version', value: '1' }],
      dryDaysRows: [],
    });

    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/dry-days', { method: 'HEAD' });
    const response = await handleDryDays(request, env);

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe(
      'public, max-age=300, stale-while-revalidate=86400'
    );
    const text = await response.text();
    expect(text).toBe('');
  });

  it('returns 405 Method Not Allowed for unsupported methods (POST, PUT)', async () => {
    const mockDb = createMockDb({});
    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/dry-days', { method: 'POST' });
    const response = await handleDryDays(request, env);

    expect(response.status).toBe(405);
    expect(response.headers.get('Allow')).toBe('GET, HEAD');
  });

  it('returns 500 when dry_days query throws an error', async () => {
    const mockDb = createMockDb({
      failQuery: (query) => query.includes('dry_days'),
      errorMessage: 'Table dry_days not found',
    });

    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/dry-days');
    const response = await handleDryDays(request, env);

    expect(response.status).toBe(500);
    const data = await response.json();
    expect(data).toEqual({
      error: 'Internal Server Error',
      message: 'Table dry_days not found',
    });
  });

  it('returns 500 when env.DB binding is missing', async () => {
    const env = {
      DB: undefined as unknown as D1Database,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/dry-days');
    const response = await handleDryDays(request, env);

    expect(response.status).toBe(500);
    const data = (await response.json()) as { error: string };
    expect(data.error).toBe('Internal Server Error');
  });
});
