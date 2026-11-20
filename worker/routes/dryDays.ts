/// <reference types="@cloudflare/workers-types" />
import type { Env } from '../index';
import type { DryDaysResponse, DryDayItem, DryDayScope } from '../../src/core/types';
import { dryDaysResponseSchema } from '../../src/core/schemas';

interface DryDayRow {
  date: string;
  scope: string;
  note: string | null;
  source_url: string | null;
}

interface MetaValueRow {
  value: string;
}

/**
 * Handles GET /api/dry-days requests.
 * Queries D1 `dry_days` table for scheduled dry days in Mumbai/Maharashtra.
 * Queries `data_version` from `meta` table (fallback to 1 if unseeded).
 */
export async function handleDryDays(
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

    // Query data_version from meta table, with fallback to 1
    let dataVersion = 1;
    try {
      const metaRow = await env.DB.prepare(
        "SELECT value FROM meta WHERE key IN ('data_version', 'dataVersion') LIMIT 1"
      ).first<MetaValueRow>();
      if (metaRow?.value) {
        const parsed = parseInt(metaRow.value, 10);
        if (!isNaN(parsed) && parsed >= 1) {
          dataVersion = parsed;
        }
      }
    } catch {
      // If meta table is missing or query fails, dataVersion remains fallback 1
    }

    // Query dry_days table ordered chronologically
    const { results } = await env.DB.prepare(
      'SELECT date, scope, note, source_url FROM dry_days ORDER BY date ASC'
    ).all<DryDayRow>();

    const dryDays: DryDayItem[] = (results ?? []).map((row) => {
      const scopeNormalized = (row.scope ?? '').toLowerCase().trim();
      const scope: DryDayScope =
        scopeNormalized === 'mumbai' ? 'mumbai' : 'maharashtra';

      return {
        date: row.date,
        scope,
        note: row.note ?? null,
        sourceUrl: row.source_url ?? null,
      };
    });

    const payload: DryDaysResponse = {
      dataVersion,
      dryDays,
    };

    const validated = dryDaysResponseSchema.parse(payload);

    if (request.method === 'HEAD') {
      return new Response(null, {
        status: 200,
        headers: {
          'Cache-Control': 'public, max-age=300, stale-while-revalidate=86400',
          'Content-Type': 'application/json; charset=utf-8',
        },
      });
    }

    return Response.json(validated, {
      status: 200,
      headers: {
        'Cache-Control': 'public, max-age=300, stale-while-revalidate=86400',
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
