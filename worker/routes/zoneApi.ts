/// <reference types="@cloudflare/workers-types" />
import type { Env } from '../index';
import type {
  ZoneResponse,
  ZoneDetailVenue,
  ZoneDetailMenu,
  ZoneDetailHappyHour,
  Category,
  HappyRule,
} from '../../src/core/types';
import { zoneResponseSchema, safeParseHappyRuleJson } from '../../src/core/schemas';
import {
  getCachedResponse,
  putCachedResponse,
  buildResponseHeaders,
  normalizeIsoUtc,
  methodNotAllowedResponse,
} from '../utils/cache';

interface ZoneCheckRow {
  id: string;
}

interface MetaRow {
  value: string;
}

interface VenueDetailRow {
  id: string;
  address: string | null;
  website: string | null;
  instagram: string | null;
  cost_for_two_inr: number | null;
}

interface TagRow {
  venue_id: string;
  id: string;
  label: string;
}

interface MenuItemRow {
  id: string;
  venue_id: string;
  category: string;
  name: string;
  brand: string | null;
  serving: string | null;
  volume_ml: number | null;
  price_inr: number;
  price_includes_tax: number | null;
  is_signature: number;
  verified_at: string | null;
}

interface HappyHourRow {
  id: string;
  venue_id: string;
  dow_mask: number;
  start_min: number;
  end_min: number;
  rule_type: string;
  rule_json: string;
  summary: string;
}

const VALID_CATEGORIES = new Set<Category>([
  'beer',
  'whisky',
  'vodka',
  'rum',
  'gin',
  'tequila',
  'wine',
  'cocktail',
  'mocktail',
  'food',
  'other',
]);

/**
 * Handles GET /api/zones/:id requests.
 * Validates zone_id, queries full venue details, verified menu items, active happy hours, and tags.
 * Returns ZoneResponse matching zoneResponseSchema.
 */
export async function handleZone(
  request: Request,
  env: Env,
  ctx?: ExecutionContext,
  zoneIdParam?: string
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return methodNotAllowedResponse();
  }

  // 1. Extract and validate zoneId
  let targetZoneId = zoneIdParam;
  if (!targetZoneId) {
    const match = new URL(request.url).pathname.match(/^\/api\/zones\/([^/?#]+)/);
    if (match) {
      targetZoneId = decodeURIComponent(match[1]);
    }
  }

  if (!targetZoneId) {
    return new Response(JSON.stringify({ error: 'Zone not found' }), {
      status: 404,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
      },
    });
  }

  // 2. Edge cache lookup
  const cached = await getCachedResponse(request);
  if (cached) {
    return cached;
  }

  try {
    if (!env.DB) {
      throw new Error('D1 database binding "DB" is not available');
    }

    // 3. Verify zone exists in D1 zones table
    const zone = await env.DB.prepare(
      'SELECT id FROM zones WHERE id = ? LIMIT 1'
    ).bind(targetZoneId).first<ZoneCheckRow>();

    if (!zone) {
      return new Response(JSON.stringify({ error: 'Zone not found' }), {
        status: 404,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
        },
      });
    }

    // 4. Query dataVersion from meta table
    let dataVersion = 1;
    try {
      const metaRow = await env.DB.prepare(
        "SELECT value FROM meta WHERE key IN ('data_version', 'dataVersion') LIMIT 1"
      ).first<MetaRow>();
      if (metaRow?.value) {
        const parsed = parseInt(metaRow.value, 10);
        if (!isNaN(parsed) && parsed >= 1) {
          dataVersion = parsed;
        }
      }
    } catch {
      // Fallback default version 1
    }

    // 5. Query active venues in this zone
    const { results: venueRows } = await env.DB.prepare(
      "SELECT id, address, website, instagram, cost_for_two_inr FROM venues WHERE zone_id = ? AND status IN ('active', 'published') ORDER BY name ASC"
    ).bind(targetZoneId).all<VenueDetailRow>();

    // 6. Query tags for venues in this zone
    const { results: tagRows } = await env.DB.prepare(
      `SELECT vt.venue_id, t.id, t.name as label
       FROM venue_tags vt
       JOIN tags t ON vt.tag_id = t.id
       WHERE vt.venue_id IN (SELECT id FROM venues WHERE zone_id = ? AND status IN ('active', 'published'))
       ORDER BY t.name ASC`
    ).bind(targetZoneId).all<TagRow>();

    const tagsByVenue = new Map<string, { id: string; label: string }[]>();
    if (tagRows) {
      for (const row of tagRows) {
        if (!tagsByVenue.has(row.venue_id)) {
          tagsByVenue.set(row.venue_id, []);
        }
        tagsByVenue.get(row.venue_id)!.push({
          id: row.id,
          label: row.label || row.id,
        });
      }
    }

    // 7. Query verified menu items for venues in this zone
    const { results: menuRows } = await env.DB.prepare(
      `SELECT id, venue_id, category, name, brand, serving, volume_ml, price_inr, price_includes_tax, is_signature, verified_at
       FROM menu_items
       WHERE venue_id IN (SELECT id FROM venues WHERE zone_id = ? AND status IN ('active', 'published'))
         AND status IN ('active', 'published', 'verified')
       ORDER BY category ASC, price_inr ASC, name ASC`
    ).bind(targetZoneId).all<MenuItemRow>();

    const menuByVenue = new Map<string, ZoneDetailMenu[]>();
    if (menuRows) {
      for (const row of menuRows) {
        if (!menuByVenue.has(row.venue_id)) {
          menuByVenue.set(row.venue_id, []);
        }
        const cat: Category = VALID_CATEGORIES.has(row.category as Category)
          ? (row.category as Category)
          : 'other';

        const verifiedAt = normalizeIsoUtc(row.verified_at) ?? new Date().toISOString();

        menuByVenue.get(row.venue_id)!.push({
          id: row.id,
          cat,
          name: row.name,
          serving: row.serving ?? null,
          volumeMl:
            row.volume_ml !== null && row.volume_ml !== undefined
              ? Number(row.volume_ml)
              : null,
          priceInr: Number(row.price_inr),
          inclTax:
            row.price_includes_tax !== null && row.price_includes_tax !== undefined
              ? Boolean(row.price_includes_tax)
              : null,
          signature: Boolean(row.is_signature),
          verifiedAt,
        });
      }
    }

    // 8. Query active happy hours for venues in this zone
    const { results: happyRows } = await env.DB.prepare(
      `SELECT id, venue_id, dow_mask, start_min, end_min, rule_type, rule_json, summary
       FROM happy_hours
       WHERE venue_id IN (SELECT id FROM venues WHERE zone_id = ? AND status IN ('active', 'published'))
         AND status IN ('active', 'published', 'verified')
       ORDER BY start_min ASC`
    ).bind(targetZoneId).all<HappyHourRow>();

    const happyByVenue = new Map<string, ZoneDetailHappyHour[]>();
    if (happyRows) {
      for (const row of happyRows) {
        if (!happyByVenue.has(row.venue_id)) {
          happyByVenue.set(row.venue_id, []);
        }

        let rule: HappyRule;
        const parsed = safeParseHappyRuleJson(row.rule_json);
        if (parsed.success) {
          rule = parsed.data;
        } else {
          if (row.rule_type === 'bogo') {
            rule = { type: 'bogo' };
          } else if (row.rule_type === 'percent_off') {
            rule = { type: 'percent_off', percent: 50 };
          } else if (row.rule_type === 'flat_price') {
            rule = { type: 'flat_price', price_inr: 99 };
          } else {
            rule = {
              type: 'info_only',
              description: row.summary || 'Happy hour special',
            };
          }
        }

        happyByVenue.get(row.venue_id)!.push({
          dowMask: Number(row.dow_mask),
          start: Number(row.start_min),
          end: Number(row.end_min),
          rule,
          summary: row.summary || 'Happy Hour',
        });
      }
    }

    // 9. Format ZoneDetailVenue array
    const detailVenues: ZoneDetailVenue[] = (venueRows ?? []).map((v) => {
      let costForTwoInr: number | null = null;
      if (v.cost_for_two_inr !== null && v.cost_for_two_inr !== undefined) {
        const parsed = parseInt(String(v.cost_for_two_inr), 10);
        if (!isNaN(parsed) && parsed >= 0) {
          costForTwoInr = parsed;
        }
      }

      return {
        id: v.id,
        address: v.address ?? null,
        website: v.website ?? null,
        instagram: v.instagram ?? null,
        costForTwoInr,
        menu: menuByVenue.get(v.id) ?? [],
        happyHours: happyByVenue.get(v.id) ?? [],
        tags: tagsByVenue.get(v.id) ?? [],
      };
    });

    const payload: ZoneResponse = {
      dataVersion,
      zoneId: targetZoneId,
      venues: detailVenues,
    };

    const validated = zoneResponseSchema.parse(payload);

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
