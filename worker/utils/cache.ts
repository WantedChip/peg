/// <reference types="@cloudflare/workers-types" />
import { isoUtcTimestampSchema } from '../../src/core/schemas';

/**
 * Normalizes a database timestamp string to a strict ISO 8601 UTC string ending in 'Z'.
 * Returns null if the timestamp is empty, invalid, or cannot be validated.
 */
export function normalizeIsoUtc(timestamp: string | null | undefined): string | null {
  if (!timestamp) return null;
  let normalized = timestamp.trim();
  // SQLite datetime('now') format "YYYY-MM-DD HH:MM:SS" -> "YYYY-MM-DDTHH:MM:SSZ"
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(normalized)) {
    normalized = normalized.replace(' ', 'T') + 'Z';
  } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(normalized)) {
    normalized = normalized + 'Z';
  }
  const result = isoUtcTimestampSchema.safeParse(normalized);
  return result.success ? normalized : null;
}

function getWorkersDefaultCache(): Cache | undefined {
  if (typeof caches === 'undefined' || !caches) return undefined;
  const storage = caches as unknown as { default?: Cache };
  return storage.default;
}

/**
 * Retrieves a response from Cloudflare Workers Cache API (caches.default).
 * Safely guarded for environments where caches is not defined (e.g. Node/Vitest).
 */
export async function getCachedResponse(request: Request): Promise<Response | null> {
  try {
    const defaultCache = getWorkersDefaultCache();
    if (defaultCache) {
      const cacheKey = new Request(request.url, { method: 'GET' });
      const cached = await defaultCache.match(cacheKey);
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
    }
  } catch {
    // Cache miss or error, fallback to origin query
  }
  return null;
}

/**
 * Stores a successful GET response in Cloudflare Workers Cache API (caches.default).
 * Safely guarded for environments where caches is not defined (e.g. Node/Vitest).
 */
export async function putCachedResponse(
  request: Request,
  response: Response,
  ctx?: ExecutionContext
): Promise<void> {
  try {
    const defaultCache = getWorkersDefaultCache();
    if (request.method === 'GET' && response.status === 200 && defaultCache) {
      const cacheKey = new Request(request.url, { method: 'GET' });
      const clone = response.clone();
      if (ctx && typeof ctx.waitUntil === 'function') {
        ctx.waitUntil(defaultCache.put(cacheKey, clone));
      } else {
        await defaultCache.put(cacheKey, clone);
      }
    }
  } catch {
    // Ignore cache storage errors
  }
}

/**
 * Builds standard cache and same-origin CORS response headers.
 * Sets immutable long-term caching when requested ?v= matches dataVersion.
 */
export function buildResponseHeaders(
  requestedVersion: string | null,
  currentVersion: number,
  originHeader?: string | null,
  requestUrl?: string
): Record<string, string> {
  const isImmutable =
    requestedVersion !== null &&
    requestedVersion !== undefined &&
    parseInt(requestedVersion, 10) === currentVersion;

  const cacheControl = isImmutable
    ? 'public, max-age=31536000, immutable'
    : 'public, max-age=300, stale-while-revalidate=86400';

  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cacheControl,
    Vary: 'Origin, Accept-Encoding',
  };

  if (originHeader && requestUrl) {
    try {
      const parsedOrigin = new URL(requestUrl).origin;
      if (originHeader === parsedOrigin) {
        headers['Access-Control-Allow-Origin'] = originHeader;
      }
    } catch {
      // Ignore URL parsing errors
    }
  }

  return headers;
}

/**
 * Standard 405 Method Not Allowed response.
 */
export function methodNotAllowedResponse(): Response {
  return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
    status: 405,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      Allow: 'GET, HEAD',
    },
  });
}
