/// <reference types="@cloudflare/workers-types" />
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import worker, { Env } from './index';

describe('Cloudflare Worker entry point', () => {
  const mockEnv: Env = {
    DB: {} as unknown as D1Database,
    ASSETS: {
      fetch: vi.fn().mockImplementation(async () => {
        return new Response('static asset content', { status: 200 });
      }),
    } as unknown as Fetcher,
    TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
  };

  const mockCtx = {} as unknown as ExecutionContext;

  it('handles /api/health returning { ok: true } as JSON', async () => {
    const request = new Request('http://localhost:8787/api/health');
    const response = await worker.fetch(request, mockEnv, mockCtx);

    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data).toEqual({ ok: true });
  });

  it('delegates unhandled requests to static assets via env.ASSETS.fetch', async () => {
    const request = new Request('http://localhost:8787/about');
    const response = await worker.fetch(request, mockEnv, mockCtx);

    expect(mockEnv.ASSETS.fetch).toHaveBeenCalledWith(request);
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
    expect(config.d1_databases).toEqual([
      {
        binding: 'DB',
        database_name: 'peg',
        database_id: 'local-dummy',
      },
    ]);
    expect(config.vars).toEqual({
      TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    });
  });

  it('validates package.json contains wrangler and worker:dev script', () => {
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf-8'));
    expect(pkg.devDependencies.wrangler).toBeDefined();
    expect(pkg.scripts['worker:dev']).toBe('wrangler dev');
  });
});
