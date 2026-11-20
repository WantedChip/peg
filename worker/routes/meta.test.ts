/// <reference types="@cloudflare/workers-types" />
import { describe, it, expect, vi } from 'vitest';
import { handleMeta } from './meta';
import type { Env } from '../index';
import { metaResponseSchema } from '../../src/core/schemas';

function createMockDb(options: {
  metaRows?: Array<{ key: string; value: string }>;
  failQuery?: boolean;
  errorMessage?: string;
}): D1Database {
  return {
    prepare: vi.fn().mockImplementation(() => {
      if (options.failQuery) {
        return {
          bind: vi.fn().mockReturnThis(),
          all: vi.fn().mockRejectedValue(new Error(options.errorMessage || 'D1 execute error')),
          first: vi.fn().mockRejectedValue(new Error(options.errorMessage || 'D1 execute error')),
        };
      }
      return {
        bind: vi.fn().mockReturnThis(),
        all: vi.fn().mockResolvedValue({
          results: options.metaRows ?? [],
          success: true,
          meta: {},
        }),
        first: vi.fn().mockResolvedValue(options.metaRows?.[0] ?? null),
      };
    }),
  } as unknown as D1Database;
}

describe('Worker route: handleMeta', () => {
  const dummyAssets = {
    fetch: vi.fn().mockResolvedValue(new Response('ok')),
  } as unknown as Fetcher;

  it('returns status 200 with seeded D1 metadata and Cache-Control header', async () => {
    const mockDb = createMockDb({
      metaRows: [
        { key: 'data_version', value: '4' },
        { key: 'built_at', value: '2026-11-20T18:00:00.000Z' },
        { key: 'zones_count', value: '16' },
        { key: 'venues_count', value: '25' },
        { key: 'sha', value: 'c0ffee123' },
      ],
    });

    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/meta');
    const response = await handleMeta(request, env);

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=60');
    expect(response.headers.get('Content-Type')).toContain('application/json');

    const data = await response.json();
    expect(data).toEqual({
      dataVersion: 4,
      builtAt: '2026-11-20T18:00:00.000Z',
      zonesCount: 16,
      venuesCount: 25,
      sha: 'c0ffee123',
    });

    const parsed = metaResponseSchema.safeParse(data);
    expect(parsed.success).toBe(true);
  });

  it('provides sensible fallback values when meta table is empty', async () => {
    const mockDb = createMockDb({ metaRows: [] });
    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/meta');
    const response = await handleMeta(request, env);

    expect(response.status).toBe(200);
    const data = (await response.json()) as { dataVersion: number; builtAt: string };

    expect(data.dataVersion).toBe(1);
    expect(typeof data.builtAt).toBe('string');
    expect(data.builtAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);

    const parsed = metaResponseSchema.safeParse(data);
    expect(parsed.success).toBe(true);
  });

  it('supports camelCase keys in meta table (dataVersion, builtAt)', async () => {
    const mockDb = createMockDb({
      metaRows: [
        { key: 'dataVersion', value: '2' },
        { key: 'builtAt', value: '2026-11-20T10:15:30.000Z' },
        { key: 'zonesCount', value: '16' },
      ],
    });
    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/meta');
    const response = await handleMeta(request, env);
    expect(response.status).toBe(200);

    const data = await response.json();
    expect(data).toMatchObject({
      dataVersion: 2,
      builtAt: '2026-11-20T10:15:30.000Z',
      zonesCount: 16,
    });
  });

  it('normalizes SQLite datetime format into strict ISO 8601 UTC timestamp', async () => {
    const mockDb = createMockDb({
      metaRows: [
        { key: 'data_version', value: '1' },
        { key: 'built_at', value: '2026-11-20 15:30:00' },
      ],
    });
    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/meta');
    const response = await handleMeta(request, env);
    expect(response.status).toBe(200);

    const data = (await response.json()) as { builtAt: string };
    expect(data.builtAt).toBe('2026-11-20T15:30:00Z');
    expect(metaResponseSchema.shape.builtAt.safeParse(data.builtAt).success).toBe(true);
  });

  it('handles HEAD requests returning headers with empty body', async () => {
    const mockDb = createMockDb({
      metaRows: [{ key: 'data_version', value: '1' }],
    });
    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/meta', { method: 'HEAD' });
    const response = await handleMeta(request, env);

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=60');
    const text = await response.text();
    expect(text).toBe('');
  });

  it('returns 405 Method Not Allowed for unsupported methods (POST, PUT, DELETE)', async () => {
    const mockDb = createMockDb({});
    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/meta', { method: 'POST' });
    const response = await handleMeta(request, env);

    expect(response.status).toBe(405);
    expect(response.headers.get('Allow')).toBe('GET, HEAD');
  });

  it('returns 500 Internal Server Error when D1 query fails', async () => {
    const mockDb = createMockDb({ failQuery: true, errorMessage: 'D1 connection dropped' });
    const env: Env = {
      DB: mockDb,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/meta');
    const response = await handleMeta(request, env);

    expect(response.status).toBe(500);
    const data = await response.json();
    expect(data).toEqual({
      error: 'Internal Server Error',
      message: 'D1 connection dropped',
    });
  });

  it('returns 500 when env.DB binding is missing', async () => {
    const env = {
      DB: undefined as unknown as D1Database,
      ASSETS: dummyAssets,
      TURNSTILE_SITE_KEY: 'test-site-key',
    };

    const request = new Request('http://localhost:8787/api/meta');
    const response = await handleMeta(request, env);

    expect(response.status).toBe(500);
    const data = (await response.json()) as { error: string };
    expect(data.error).toBe('Internal Server Error');
  });
});
