/// <reference types="@cloudflare/workers-types" />
import type { Env } from '../index';
import type {
  LiquorsResponse,
  LiquorItem,
  LiquorCategorySummary,
  LiquorBrandSummary,
} from '../../src/core/types';
import { liquorsResponseSchema } from '../../src/core/schemas';
import {
  getCachedResponse,
  putCachedResponse,
  buildResponseHeaders,
  methodNotAllowedResponse,
} from '../utils/cache';

interface MetaRow {
  value: string;
}

interface CountRow {
  total: number;
}

interface CategoryRow {
  slug: string;
  name: string;
  count: number;
  min_price_inr: number;
  max_price_inr: number;
}

interface BrandRow {
  slug: string;
  name: string;
  count: number;
}

const DEFAULT_LIMIT = 60;
const MAX_LIMIT = 200;

function resolveOrderClause(sort: string | null): string {
  switch (sort) {
    case 'price-asc':
      return 'price_inr ASC, name ASC';
    case 'price-desc':
      return 'price_inr DESC, name ASC';
    case 'brand-asc':
      return 'brand_name ASC, name ASC, volume_ml ASC';
    case 'name-asc':
    default:
      return 'name ASC, volume_ml ASC';
  }
}

/**
 * Bounded Optimal String Alignment (Damerau-Levenshtein) distance.
 * Returns maxDist + 1 early whenever distance exceeds maxDist.
 */
export function boundedDamerauLevenshtein(a: string, b: string, maxDist: number): number {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > maxDist) return maxDist + 1;
  if (a === b) return 0;

  const dp: number[][] = Array.from({ length: lenA + 1 }, () => new Array(lenB + 1).fill(0));
  for (let i = 0; i <= lenA; i++) dp[i][0] = i;
  for (let j = 0; j <= lenB; j++) dp[0][j] = j;

  for (let i = 1; i <= lenA; i++) {
    let rowMin = maxDist + 1;
    for (let j = 1; j <= lenB; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
  }

  return dp[lenA][lenB];
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function maxTypoDistance(tokenLen: number): number {
  if (tokenLen >= 5) return 2;
  if (tokenLen >= 4) return 1;
  return 0;
}

/**
 * Scores a liquor record against normalized query tokens.
 * Returns 0 if any query token fails to match (exact, prefix, or typo within 1-2 edits).
 */
export function scoreLiquorMatch(item: LiquorItem, queryNorm: string, queryTokens: string[]): number {
  const nameLower = item.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const brandLower = item.brand_name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const catLower = item.category_name.toLowerCase();
  const typeLower = (item.type_label ?? '').toLowerCase();
  const notesLower = (item.tasting_notes ?? '').toLowerCase();

  const nameTokens = tokenize(item.name);
  const brandTokens = tokenize(item.brand_name);
  const metaTokens = tokenize(`${item.category_name} ${item.type_label ?? ''}`);
  const allTokens = [...nameTokens, ...brandTokens, ...metaTokens];

  let score = 0;

  // Full-phrase substring bonuses
  if (nameLower.includes(queryNorm)) {
    score += nameLower.startsWith(queryNorm) ? 140 : 110;
  } else if (brandLower.includes(queryNorm)) {
    score += 95;
  } else if (catLower.includes(queryNorm) || typeLower.includes(queryNorm)) {
    score += 70;
  }

  // Per-token matching (all query tokens must match at least one token or substring)
  for (const qt of queryTokens) {
    let best = 0;

    if (nameTokens.some((t) => t === qt)) {
      best = 40;
    } else if (brandTokens.some((t) => t === qt)) {
      best = 36;
    } else if (metaTokens.some((t) => t === qt)) {
      best = 26;
    } else if (nameTokens.some((t) => t.startsWith(qt)) || brandTokens.some((t) => t.startsWith(qt))) {
      best = 28;
    } else if (nameLower.includes(qt) || brandLower.includes(qt)) {
      best = 24;
    } else if (catLower.includes(qt) || typeLower.includes(qt)) {
      best = 18;
    } else {
      // Fuzzy edit-distance check for 1-2 character typos
      const allowed = maxTypoDistance(qt.length);
      if (allowed > 0 || (qt.length === 3 && allTokens.some((t) => t.length === 4 && t[0] === qt[0]))) {
        const effMax = allowed > 0 ? allowed : 1;
        let bestDist = effMax + 1;
        for (const cand of allTokens) {
          if (cand.length < 3) continue;
          const pairMax = Math.max(qt.length, cand.length) >= 6 ? effMax : Math.min(effMax, 1);
          const d = boundedDamerauLevenshtein(qt, cand, pairMax);
          if (d < bestDist) {
            bestDist = d;
            if (d === 1) break;
          }
          // Also check typo against the leading prefix of a longer candidate word (e.g. "glenfidi" -> "glenfiddich")
          if (qt.length >= 4 && cand.length > qt.length + 1) {
            const prefDist = boundedDamerauLevenshtein(qt, cand.slice(0, qt.length), 1);
            if (prefDist < bestDist) {
              bestDist = prefDist;
            }
          }
        }
        if (bestDist <= effMax) {
          best = bestDist === 1 ? 20 : 14;
        }
      }

      // Fallback exact match inside tasting notes
      if (best === 0 && qt.length >= 3 && notesLower.includes(qt)) {
        best = 10;
      }
    }

    if (best === 0) {
      return 0;
    }
    score += best;
  }

  return score;
}

function normalizeRow(row: LiquorItem): LiquorItem {
  return {
    slug: row.slug,
    name: row.name,
    brand_name: row.brand_name,
    brand_slug: row.brand_slug,
    category_name: row.category_name,
    category_slug: row.category_slug,
    type_label: row.type_label ?? null,
    price_inr: Number(row.price_inr),
    volume_ml: Number(row.volume_ml),
    tasting_notes: row.tasting_notes ?? null,
    base_product_slug: row.base_product_slug,
  };
}

/**
 * Handles GET /api/liquors requests.
 * Supports query params:
 * - q: debounced, typo-tolerant fuzzy search across name, brand, category, type, and tasting notes
 * - category: category_slug filter
 * - brand: brand_slug filter
 * - sort: name-asc | price-asc | price-desc | brand-asc
 * - offset: pagination offset (default 0)
 * - limit: page size (default 60, max 200)
 * - includeFacets: '0' skips categories & brands summary query on pagination fetches
 */
export async function handleLiquors(
  request: Request,
  env: Env,
  ctx?: ExecutionContext
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return methodNotAllowedResponse();
  }

  const cached = await getCachedResponse(request);
  if (cached) {
    return cached;
  }

  try {
    if (!env.DB) {
      throw new Error('D1 database binding "DB" is not available');
    }

    const url = new URL(request.url);
    const q = (url.searchParams.get('q') ?? '').trim();
    const category = (url.searchParams.get('category') ?? '').trim();
    const brand = (url.searchParams.get('brand') ?? '').trim();
    const sort = url.searchParams.get('sort');
    const includeFacets = url.searchParams.get('includeFacets') !== '0';

    const rawOffset = parseInt(url.searchParams.get('offset') ?? '0', 10);
    const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? rawOffset : 0;

    const rawLimit = parseInt(url.searchParams.get('limit') ?? String(DEFAULT_LIMIT), 10);
    const limit =
      Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(rawLimit, MAX_LIMIT) : DEFAULT_LIMIT;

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
      // Fallback to version 1
    }

    const filterConditions: string[] = [];
    const filterBindings: (string | number)[] = [];

    if (category) {
      filterConditions.push('category_slug = ?');
      filterBindings.push(category);
    }

    if (brand) {
      filterConditions.push('brand_slug = ?');
      filterBindings.push(brand);
    }

    const filterWhere =
      filterConditions.length > 0 ? `WHERE ${filterConditions.join(' AND ')}` : '';
    const orderClause = resolveOrderClause(sort);

    let total = 0;
    let items: LiquorItem[] = [];

    if (q) {
      const queryNorm = q.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const queryTokens = tokenize(q);

      // Load category/brand-scoped catalog (<= 2,506 rows) and apply typo-tolerant scoring
      const candidatesStmt = env.DB.prepare(
        `SELECT slug, name, brand_name, brand_slug, category_name, category_slug,
                type_label, price_inr, volume_ml, tasting_notes, base_product_slug
         FROM liquors
         ${filterWhere}`
      );
      const { results: candidateRows } =
        filterBindings.length > 0
          ? await candidatesStmt.bind(...filterBindings).all<LiquorItem>()
          : await candidatesStmt.all<LiquorItem>();

      const scored: Array<{ item: LiquorItem; score: number }> = [];
      for (const rawRow of candidateRows ?? []) {
        const item = normalizeRow(rawRow);
        const s = scoreLiquorMatch(item, queryNorm, queryTokens);
        if (s > 0) {
          scored.push({ item, score: s });
        }
      }

      scored.sort((a, b) => {
        if (sort === 'price-asc') {
          return a.item.price_inr - b.item.price_inr || b.score - a.score;
        }
        if (sort === 'price-desc') {
          return b.item.price_inr - a.item.price_inr || b.score - a.score;
        }
        if (sort === 'brand-asc') {
          return (
            a.item.brand_name.localeCompare(b.item.brand_name) ||
            b.score - a.score ||
            a.item.name.localeCompare(b.item.name)
          );
        }
        return b.score - a.score || a.item.name.localeCompare(b.item.name);
      });

      total = scored.length;
      items = scored.slice(offset, offset + limit).map((entry) => entry.item);
    } else {
      const countStmt = env.DB.prepare(`SELECT COUNT(*) as total FROM liquors ${filterWhere}`);
      const countRow =
        filterBindings.length > 0
          ? await countStmt.bind(...filterBindings).first<CountRow>()
          : await countStmt.first<CountRow>();
      total = Number(countRow?.total ?? 0);

      const itemsStmt = env.DB.prepare(
        `SELECT slug, name, brand_name, brand_slug, category_name, category_slug,
                type_label, price_inr, volume_ml, tasting_notes, base_product_slug
         FROM liquors
         ${filterWhere}
         ORDER BY ${orderClause}
         LIMIT ? OFFSET ?`
      );
      const { results: itemRows } = await itemsStmt
        .bind(...filterBindings, limit, offset)
        .all<LiquorItem>();

      items = (itemRows ?? []).map(normalizeRow);
    }

    let categories: LiquorCategorySummary[] = [];
    let brands: LiquorBrandSummary[] = [];

    if (includeFacets) {
      const { results: catRows } = await env.DB.prepare(
        `SELECT category_slug as slug, category_name as name, COUNT(*) as count,
                MIN(price_inr) as min_price_inr, MAX(price_inr) as max_price_inr
         FROM liquors
         GROUP BY category_slug, category_name
         ORDER BY count DESC, name ASC`
      ).all<CategoryRow>();

      categories = (catRows ?? []).map((c) => ({
        slug: c.slug,
        name: c.name,
        count: Number(c.count),
        min_price_inr: Number(c.min_price_inr),
        max_price_inr: Number(c.max_price_inr),
      }));

      const { results: brandRows } = await env.DB.prepare(
        `SELECT brand_slug as slug, brand_name as name, COUNT(*) as count
         FROM liquors
         GROUP BY brand_slug, brand_name
         ORDER BY name ASC`
      ).all<BrandRow>();

      brands = (brandRows ?? []).map((b) => ({
        slug: b.slug,
        name: b.name,
        count: Number(b.count),
      }));
    }

    const payload: LiquorsResponse = {
      dataVersion,
      total,
      offset,
      limit,
      items,
      categories,
      brands,
    };

    const validated = liquorsResponseSchema.parse(payload);
    const requestedVersion = url.searchParams.get('v');
    const headers = buildResponseHeaders(
      requestedVersion,
      dataVersion,
      request.headers.get('Origin'),
      request.url
    );

    if (request.method === 'HEAD') {
      return new Response(null, { status: 200, headers });
    }

    const response = Response.json(validated, { status: 200, headers });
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
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      }
    );
  }
}
