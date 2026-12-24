/// <reference types="@cloudflare/workers-types" />
import { handleMeta } from './routes/meta';
import { handleDryDays } from './routes/dryDays';
import { handleIndex } from './routes/indexApi';
import { handleZone } from './routes/zoneApi';
import { handleCorrections } from './routes/corrections';
import { handleRoute } from './routes/routeApi';
import { handleLiquors } from './routes/liquorsApi';

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  TURNSTILE_SITE_KEY: string;
  TURNSTILE_SECRET_KEY?: string;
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

    if (url.pathname === '/api/index') {
      return handleIndex(request, env, ctx);
    }

    const zoneMatch = url.pathname.match(/^\/api\/zones\/([^/?#]+)$/);
    if (zoneMatch) {
      const zoneId = decodeURIComponent(zoneMatch[1]);
      return handleZone(request, env, ctx, zoneId);
    }

    if (url.pathname === '/api/corrections') {
      return handleCorrections(request, env, ctx);
    }

    if (url.pathname === '/api/route') {
      return handleRoute(request, env, ctx);
    }

    if (url.pathname === '/api/liquors') {
      return handleLiquors(request, env, ctx);
    }

    return env.ASSETS.fetch(request);
  },
};
