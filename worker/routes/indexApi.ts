/// <reference types="@cloudflare/workers-types" />
import type { Env } from '../index';
import type { IndexResponse, IndexVenue, VenueType, ZoneStatus } from '../../src/core/types';
import { indexResponseSchema } from '../../src/core/schemas';
import {
  getCachedResponse,
  putCachedResponse,
  buildResponseHeaders,
  normalizeIsoUtc,
  methodNotAllowedResponse,
} from '../utils/cache';

interface MetaRow {
  key: string;
  value: string;
}

interface ZoneRow {
  id: string;
  name: string;
  status: string;
}

interface VenueRow {
  id: string;
  zone_id: string;
  type: string;
  name: string;
  lat: number;
  lng: number;
  price_band: string | number | null;
}

interface HourRow {
  venue_id: string;
  dow: number;
  open_min: number;
  close_min: number;
}

interface HappyHourRow {
  venue_id: string;
}

interface TagRow {
  venue_id: string;
  tag_id: string;
}

interface VerifiedRow {
  venue_id: string;
  latest_verified_at: string | null;
}

const VALID_TYPES = new Set<VenueType>(['bar', 'pub', 'brewery', 'lounge', 'club', 'shop']);

/**
 * Handles GET /api/index requests.
 * Queries verified/active venues, hours, happy hours, and tags from D1.
 * Serves compact IndexVenue objects for MMR nightlife discovery.
 */
export async function handleIndex(
  request: Request,
  env: Env,
  ctx?: ExecutionContext
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return methodNotAllowedResponse();
  }

  // 1. Edge cache lookup
  const cached = await getCachedResponse(request);
  if (cached) {
    return cached;
  }

  try {
    if (!env.DB) {
      throw new Error('D1 database binding "DB" is not available');
    }

    // 2. Query meta table for dataVersion & builtAt
    let dataVersion = 1;
    let builtAt = new Date().toISOString();

    try {
      const { results: metaResults } = await env.DB.prepare(
        'SELECT key, value FROM meta'
      ).all<MetaRow>();

      if (metaResults && Array.isArray(metaResults)) {
        const metaMap = new Map<string, string>();
        for (const row of metaResults) {
          if (row?.key) {
            metaMap.set(row.key, String(row.value));
          }
        }

        const rawVersion = metaMap.get('data_version') ?? metaMap.get('dataVersion');
        if (rawVersion) {
          const parsed = parseInt(rawVersion, 10);
          if (!isNaN(parsed) && parsed >= 1) {
            dataVersion = parsed;
          }
        }

        const rawBuiltAt = metaMap.get('built_at') ?? metaMap.get('builtAt');
        if (rawBuiltAt) {
          const normalized = normalizeIsoUtc(rawBuiltAt);
          if (normalized) {
            builtAt = normalized;
          }
        }
      }
    } catch {
      // Fallback defaults on unseeded meta
    }

    // 3. Query zones
    const { results: zoneRows } = await env.DB.prepare(
      'SELECT id, name, status FROM zones ORDER BY name ASC'
    ).all<ZoneRow>();

    const zones = (zoneRows ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      status: (row.status === 'planned' ? 'planned' : 'live') as ZoneStatus,
    }));

    // 4. Query active / published venues
    const { results: venueRows } = await env.DB.prepare(
      "SELECT id, zone_id, type, name, lat, lng, price_band FROM venues WHERE status IN ('active', 'published') ORDER BY name ASC"
    ).all<VenueRow>();

    // 5. Query operating hours for active venues
    const { results: hourRows } = await env.DB.prepare(
      "SELECT venue_id, dow, open_min, close_min FROM venue_hours WHERE status IN ('active', 'published', 'verified') ORDER BY dow ASC, open_min ASC"
    ).all<HourRow>();

    const hoursByVenue = new Map<string, [number, number][][]>();
    if (hourRows) {
      for (const hr of hourRows) {
        if (!hoursByVenue.has(hr.venue_id)) {
          hoursByVenue.set(hr.venue_id, [[], [], [], [], [], [], []]);
        }
        const vHours = hoursByVenue.get(hr.venue_id)!;
        if (hr.dow >= 0 && hr.dow <= 6 && hr.open_min >= 0 && hr.close_min >= 0) {
          vHours[hr.dow].push([hr.open_min, hr.close_min]);
        }
      }
    }

    // 6. Query happy hours (to determine hh boolean)
    const { results: happyHourRows } = await env.DB.prepare(
      "SELECT DISTINCT venue_id FROM happy_hours WHERE status IN ('active', 'published', 'verified')"
    ).all<HappyHourRow>();

    const activeHappyHourVenueIds = new Set<string>();
    if (happyHourRows) {
      for (const row of happyHourRows) {
        if (row?.venue_id) {
          activeHappyHourVenueIds.add(row.venue_id);
        }
      }
    }

    // 7. Query venue tags
    const { results: tagRows } = await env.DB.prepare(
      'SELECT venue_id, tag_id FROM venue_tags'
    ).all<TagRow>();

    const tagsByVenue = new Map<string, string[]>();
    if (tagRows) {
      for (const row of tagRows) {
        if (!tagsByVenue.has(row.venue_id)) {
          tagsByVenue.set(row.venue_id, []);
        }
        tagsByVenue.get(row.venue_id)!.push(row.tag_id);
      }
    }

    // 8. Query most recent verified_at timestamp per venue
    const verifiedByVenue = new Map<string, string>();
    try {
      const { results: verifiedRows } = await env.DB.prepare(
        `SELECT venue_id, MAX(verified_at) as latest_verified_at FROM (
          SELECT venue_id, verified_at FROM venue_hours WHERE verified_at IS NOT NULL
          UNION ALL
          SELECT venue_id, verified_at FROM happy_hours WHERE verified_at IS NOT NULL
          UNION ALL
          SELECT venue_id, verified_at FROM menu_items WHERE verified_at IS NOT NULL
        ) GROUP BY venue_id`
      ).all<VerifiedRow>();

      if (verifiedRows) {
        for (const row of verifiedRows) {
          if (row?.venue_id && row.latest_verified_at) {
            const normalized = normalizeIsoUtc(row.latest_verified_at);
            if (normalized) {
              verifiedByVenue.set(row.venue_id, normalized);
            }
          }
        }
      }
    } catch {
      // Subquery fallback for empty/unmigrated verification tables
    }

    // 9. Format compact IndexVenue objects
    const venues: IndexVenue[] = (venueRows ?? []).map((v) => {
      let pb: 1 | 2 | 3 | 4 | null = null;
      if (v.price_band !== null && v.price_band !== undefined) {
        const num =
          typeof v.price_band === 'number'
            ? v.price_band
            : parseInt(String(v.price_band), 10);
        if (num >= 1 && num <= 4) {
          pb = num as 1 | 2 | 3 | 4;
        }
      }

      const rawHours = hoursByVenue.get(v.id);
      const h: [number, number][][] | null = rawHours ? rawHours : null;

      const t: VenueType = VALID_TYPES.has(v.type as VenueType)
        ? (v.type as VenueType)
        : 'bar';

      return {
        id: v.id,
        z: v.zone_id,
        n: v.name,
        t,
        lat: v.lat,
        lng: v.lng,
        pb,
        h,
        hh: activeHappyHourVenueIds.has(v.id),
        tg: tagsByVenue.get(v.id) ?? [],
        vd: verifiedByVenue.get(v.id) ?? null,
      };
    });

    const payload: IndexResponse = {
      dataVersion,
      builtAt,
      zones,
      venues,
    };

    const validated = indexResponseSchema.parse(payload);

    // 10. Headers and edge caching
    const url = new URL(request.url);
    const requestedVersion = url.searchParams.get('v');
    const headers = buildResponseHeaders(
      requestedVersion,
      dataVersion,
      request.headers.get('Origin'),
      request.url
    );

    if (request.method === 'HEAD') {
      return new Response(null, {
        status: 200,
        headers,
      });
    }

    const response = Response.json(validated, {
      status: 200,
      headers,
    });

    await putCachedResponse(request, response, ctx);
    return response;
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
