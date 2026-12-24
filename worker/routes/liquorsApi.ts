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
 * Handles GET /api/liquors requests.
 * Supports query params:
 * - q: case-insensitive substring match against name, brand_name, category_name, type_label, tasting_notes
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

    const conditions: string[] = [];
    const bindings: (string | number)[] = [];

    if (category) {
      conditions.push('category_slug = ?');
      bindings.push(category);
    }

    if (brand) {
      conditions.push('brand_slug = ?');
      bindings.push(brand);
    }

    if (q) {
      const pattern = `%${q.toLowerCase()}%`;
      conditions.push(
        '(LOWER(name) LIKE ? OR LOWER(brand_name) LIKE ? OR LOWER(category_name) LIKE ? OR LOWER(COALESCE(type_label, \'\')) LIKE ? OR LOWER(COALESCE(tasting_notes, \'\')) LIKE ?)'
      );
      bindings.push(pattern, pattern, pattern, pattern, pattern);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const orderClause = resolveOrderClause(sort);

    const countStmt = env.DB.prepare(`SELECT COUNT(*) as total FROM liquors ${whereClause}`);
    const countRow =
      bindings.length > 0
        ? await countStmt.bind(...bindings).first<CountRow>()
        : await countStmt.first<CountRow>();
    const total = Number(countRow?.total ?? 0);

    const itemsStmt = env.DB.prepare(
      `SELECT slug, name, brand_name, brand_slug, category_name, category_slug,
              type_label, price_inr, volume_ml, tasting_notes, base_product_slug
       FROM liquors
       ${whereClause}
       ORDER BY ${orderClause}
       LIMIT ? OFFSET ?`
    );
    const { results: itemRows } = await itemsStmt
      .bind(...bindings, limit, offset)
      .all<LiquorItem>();

    const items: LiquorItem[] = (itemRows ?? []).map((row) => ({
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
    }));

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
