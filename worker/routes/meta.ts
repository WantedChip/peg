/// <reference types="@cloudflare/workers-types" />
import type { Env } from '../index';
import type { MetaResponse } from '../../src/core/types';
import { metaResponseSchema } from '../../src/core/schemas';

interface MetaRow {
  key: string;
  value: string;
}

/**
 * Handles GET /api/meta requests.
 * Queries D1 `meta` table for data version, build timestamp, and optional system metrics.
 * Provides sensible fallbacks if database is empty/unseeded.
 */
export async function handleMeta(
  request: Request,
  env: Env,
  _ctx?: ExecutionContext
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
      status: 405,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Allow: 'GET, HEAD',
      },
    });
  }

  try {
    if (!env.DB) {
      throw new Error('D1 database binding "DB" is not available');
    }

    const { results } = await env.DB.prepare(
      'SELECT key, value FROM meta'
    ).all<MetaRow>();

    const metaMap = new Map<string, string>();
    if (results && Array.isArray(results)) {
      for (const row of results) {
        if (row && typeof row.key === 'string') {
          metaMap.set(row.key, String(row.value));
        }
      }
    }

    // dataVersion: check data_version or dataVersion, fallback to 1
    const rawVersion = metaMap.get('data_version') ?? metaMap.get('dataVersion');
    let dataVersion = 1;
    if (rawVersion) {
      const parsedVersion = parseInt(rawVersion, 10);
      if (!isNaN(parsedVersion) && parsedVersion >= 1) {
        dataVersion = parsedVersion;
      }
    }

    // builtAt: check built_at or builtAt, fallback to current UTC ISO string
    const rawBuiltAt = metaMap.get('built_at') ?? metaMap.get('builtAt');
    let builtAt = new Date().toISOString();
    if (rawBuiltAt) {
      let normalized = rawBuiltAt.trim();
      // SQLite datetime('now') format "YYYY-MM-DD HH:MM:SS" -> "YYYY-MM-DDTHH:MM:SSZ"
      if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(normalized)) {
        normalized = normalized.replace(' ', 'T') + 'Z';
      } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(normalized)) {
        normalized = normalized + 'Z';
      }

      const parseResult = metaResponseSchema.shape.builtAt.safeParse(normalized);
      if (parseResult.success) {
        builtAt = normalized;
      }
    }

    const metaResponse: MetaResponse = {
      dataVersion,
      builtAt,
    };

    // Optional fields if stored in meta table
    const rawZonesCount = metaMap.get('zones_count') ?? metaMap.get('zonesCount');
    if (rawZonesCount !== undefined) {
      const parsed = parseInt(rawZonesCount, 10);
      if (!isNaN(parsed) && parsed >= 0) {
        metaResponse.zonesCount = parsed;
      }
    }

    const rawVenuesCount = metaMap.get('venues_count') ?? metaMap.get('venuesCount');
    if (rawVenuesCount !== undefined) {
      const parsed = parseInt(rawVenuesCount, 10);
      if (!isNaN(parsed) && parsed >= 0) {
        metaResponse.venuesCount = parsed;
      }
    }

    const rawSha = metaMap.get('sha');
    if (rawSha !== undefined) {
      metaResponse.sha = rawSha || null;
    }

    const validated = metaResponseSchema.parse(metaResponse);

    if (request.method === 'HEAD') {
      return new Response(null, {
        status: 200,
        headers: {
          'Cache-Control': 'public, max-age=60',
          'Content-Type': 'application/json; charset=utf-8',
        },
      });
    }

    return Response.json(validated, {
      status: 200,
      headers: {
        'Cache-Control': 'public, max-age=60',
        'Content-Type': 'application/json; charset=utf-8',
      },
    });
  } catch (error) {
    return new Response(
      JSON.stringify({
        error: 'Internal Server Error',
        message: error instanceof Error ? error.message : 'Database query failed',
      }),
      {
        status: 500,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
        },
      }
    );
  }
}
