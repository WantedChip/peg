/// <reference types="@cloudflare/workers-types" />
import { handleMeta } from './routes/meta';
import { handleDryDays } from './routes/dryDays';

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  TURNSTILE_SITE_KEY: string;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      return Response.json({ ok: true });
    }

    if (url.pathname === '/api/meta') {
      return handleMeta(request, env, ctx);
    }

    if (url.pathname === '/api/dry-days') {
      return handleDryDays(request, env, ctx);
    }

    return env.ASSETS.fetch(request);
  },
};
