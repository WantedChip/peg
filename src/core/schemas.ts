/**
 * Zod Runtime Validation Schemas & Parsers for Peg
 *
 * Enforces:
 * - G1: Never Fabricate Data (strict nulls for missing values, no hallucinated defaults).
 * - G8: Currency is integer INR (whole rupees, non-negative),
 *       operating hours in local minutes from 00:00 (0 <= open_min < 1440, close_min >= 0),
 *       DOW in 0..6, DOW bitmasks in 1..127,
 *       and timestamps in ISO 8601 UTC format.
 */

import { z } from 'zod';
import type {
  HappyRule,
  Zone,
  VenueHoursBlock,
  MenuItem,
  HappyHour,
  Venue,
  IndexResponse,
  ZoneResponse,
  DryDaysResponse,
  MetaResponse,
  Correction,
  CorrectionSubmission,
  CorrectionResponse,
  RouteResponse,
} from './types';

// ---------------------------------------------------------------------------
// 1. Core Enumerations & Scalar Primaries
// ---------------------------------------------------------------------------

export const zoneStatusSchema = z.enum(['live', 'planned']);

export const venueTypeSchema = z.enum([
  'bar',
  'pub',
  'brewery',
  'lounge',
  'club',
  'shop',
]);

export const taxProfileSchema = z.enum([
  'standalone',
  'star_hotel',
  'unknown',
]);

export const priceBandSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
]);

export const categorySchema = z.enum([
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

export const servingSchema = z.enum([
  'pint',
  'bottle',
  'peg30',
  'peg60',
  'glass',
  'jug',
  'tower',
  'item',
]);

export const servingTypeSchema = servingSchema;

export const publicationStatusSchema = z.enum([
  'published',
  'draft',
  'hidden',
  'closed',
]);

export const recordStatusSchema = z.enum([
  'draft',
  'verified',
  'stale',
  'rejected',
]);

export const happyRuleTypeSchema = z.enum([
  'flat_price',
  'percent_off',
  'bogo',
  'info_only',
]);

export const tagKindSchema = z.enum([
  'vibe',
  'feature',
  'music',
  'crowd',
  'offer',
]);

export const dryDayScopeSchema = z.enum(['mumbai', 'maharashtra']);

export const correctionStatusSchema = z.enum([
  'pending',
  'accepted',
  'rejected',
  'spam',
]);

// ---------------------------------------------------------------------------
// 2. Numeric & Timestamp Primitives (Rule G8)
// ---------------------------------------------------------------------------

/**
 * Currency must be non-negative integer INR (whole rupees). Rejects floats and negative values.
 */
export const inrPriceSchema = z
  .number({
    error: 'Price must be a number',
  })
  .int('Price in INR must be an integer (whole rupees)')
  .min(0, 'Price in INR cannot be negative');

/**
 * Operating opening minutes from 00:00 local Asia/Kolkata: 0 <= open_min < 1440.
 */
export const openMinSchema = z
  .number({
    error: 'open_min must be a number',
  })
  .int('open_min must be an integer')
  .min(0, 'open_min must be >= 0 (minutes from 00:00)')
  .max(1439, 'open_min must be < 1440 (minutes within a calendar day)');

/**
 * Operating closing minutes from 00:00 local Asia/Kolkata: close_min >= 0.
 * May exceed 1440 for shifts extending past midnight (e.g. 1530 for 01:30 AM next day).
 */
export const closeMinSchema = z
  .number({
    error: 'close_min must be a number',
  })
  .int('close_min must be an integer')
  .min(0, 'close_min must be >= 0');

/**
 * Day of the week integer: 0=Monday ... 6=Sunday.
 */
export const dowSchema = z
  .number({
    error: 'dow must be a number',
  })
  .int('dow must be an integer')
  .min(0, 'dow must be between 0 (Monday) and 6 (Sunday)')
  .max(6, 'dow must be between 0 (Monday) and 6 (Sunday)');

/**
 * 7-bit Day of Week bitmask: bit0=Mon (1) ... bit6=Sun (64) => range 1..127.
 */
export const dowMaskSchema = z
  .number({
    error: 'dow_mask must be a number',
  })
  .int('dow_mask must be an integer')
  .min(1, 'dow_mask must be between 1 and 127')
  .max(127, 'dow_mask must be between 1 and 127');

/**
 * Strict ISO 8601 UTC timestamp format: YYYY-MM-DDTHH:mm:ss(.\d+)?(Z|+00:00).
 * Rejects rollover dates (e.g. Feb 30) and non-UTC timezone offsets.
 */
export const isoUtcTimestampSchema = z
  .string({
    error: 'Timestamp must be a string',
  })
  .refine(
    (val) => {
      if (
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]00:00)$/.test(
          val,
        )
      ) {
        return false;
      }
      const d = new Date(val);
      if (isNaN(d.getTime())) return false;
      const [datePart] = val.split('T');
      const [y, m, day] = datePart.split('-').map(Number);
      return (
        d.getUTCFullYear() === y &&
        d.getUTCMonth() + 1 === m &&
        d.getUTCDate() === day
      );
    },
    {
      message:
        'Must be a valid ISO 8601 UTC timestamp (e.g. 2026-11-20T12:00:00.000Z)',
    },
  );

/**
 * Calendar date string formatted as YYYY-MM-DD with real date calendar validation.
 */
export const dateStringSchema = z
  .string({
    error: 'Date must be a string',
  })
  .refine(
    (val) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
      const [y, m, d] = val.split('-').map(Number);
      const date = new Date(Date.UTC(y, m - 1, d));
      return (
        date.getUTCFullYear() === y &&
        date.getUTCMonth() + 1 === m &&
        date.getUTCDate() === d
      );
    },
    { message: 'Must be a valid calendar date in YYYY-MM-DD format' },
  );

// ---------------------------------------------------------------------------
// 3. Happy Hour Rules
// ---------------------------------------------------------------------------

export const flatPriceRuleSchema = z.object({
  type: z.literal('flat_price'),
  price_inr: inrPriceSchema,
});

export const percentOffRuleSchema = z.object({
  type: z.literal('percent_off'),
  percent: z
    .number()
    .min(0, 'percent must be >= 0')
    .max(100, 'percent must be <= 100'),
});

export const bogoRuleSchema = z.object({
  type: z.literal('bogo'),
});

export const infoOnlyRuleSchema = z.object({
  type: z.literal('info_only'),
  description: z.string().optional(),
});

export const happyRuleSchema = z.discriminatedUnion('type', [
  flatPriceRuleSchema,
  percentOffRuleSchema,
  bogoRuleSchema,
  infoOnlyRuleSchema,
]);

// ---------------------------------------------------------------------------
// 4. Tags & Zone Metadata
// ---------------------------------------------------------------------------

export const tagSchema = z.object({
  id: z.string().min(1, 'Tag id must not be empty'),
  label: z.string().min(1, 'Tag label must not be empty'),
  kind: tagKindSchema.optional(),
});

export const zoneSchema = z.object({
  id: z.string().min(1, 'Zone id must not be empty'),
  name: z.string().min(1, 'Zone name must not be empty'),
  grp: z.string().min(1, 'Zone group must not be empty'),
  center_lat: z
    .number()
    .min(-90, 'Latitude must be >= -90')
    .max(90, 'Latitude must be <= 90'),
  center_lng: z
    .number()
    .min(-180, 'Longitude must be >= -180')
    .max(180, 'Longitude must be <= 180'),
  status: zoneStatusSchema,
  polygon_geojson: z.string().nullable().optional(),
});

// ---------------------------------------------------------------------------
// 5. Operating Hours, Menu Items & Happy Hours
// ---------------------------------------------------------------------------

export const venueHoursBlockSchema = z.object({
  dow: dowSchema,
  open_min: openMinSchema,
  close_min: closeMinSchema,
  source_type: z.string().optional(),
  source_ref: z.string().nullable().optional(),
  status: z.union([recordStatusSchema, z.string()]).optional(),
  verified_at: isoUtcTimestampSchema.optional(),
});

export const menuItemSchema = z.object({
  id: z.string().min(1, 'Menu item id must not be empty'),
  venue_id: z.string().optional(),
  category: categorySchema,
  name: z.string().min(1, 'Menu item name must not be empty'),
  brand: z.string().nullable(),
  serving: z.union([servingSchema, z.string()]).nullable(),
  volume_ml: z
    .number()
    .int('volume_ml must be an integer')
    .positive('volume_ml must be positive')
    .nullable(),
  price_inr: inrPriceSchema,
  price_includes_tax: z
    .union([
      z.boolean(),
      z.literal(0).transform(() => false),
      z.literal(1).transform(() => true),
    ])
    .nullable(),
  is_signature: z.union([
    z.boolean(),
    z.literal(0).transform(() => false),
    z.literal(1).transform(() => true),
  ]),
  source_type: z.string().optional(),
  source_ref: z.string().nullable().optional(),
  status: z.union([recordStatusSchema, z.string()]).optional(),
  confidence: z.number().min(0).max(1).optional(),
  verified_at: isoUtcTimestampSchema,
  verified_by: z.string().nullable().optional(),
});

export const happyHourSchema = z.object({
  id: z.string().min(1, 'Happy hour id must not be empty'),
  venue_id: z.string().optional(),
  dow_mask: dowMaskSchema,
  start_min: openMinSchema,
  end_min: closeMinSchema,
  rule_type: happyRuleTypeSchema,
  applies_category: z
    .union([categorySchema, z.string()])
    .nullable()
    .optional(),
  rule_json: z.string().min(1, 'rule_json must not be empty'),
  summary: z.string().min(1, 'summary must not be empty'),
  source_type: z.string().optional(),
  source_ref: z.string().nullable().optional(),
  status: z.union([recordStatusSchema, z.string()]).optional(),
  verified_at: isoUtcTimestampSchema,
});

// ---------------------------------------------------------------------------
// 6. Full Venue Domain Entity
// ---------------------------------------------------------------------------

export const venueSchema = z.object({
  id: z.string().min(1, 'Venue id must not be empty'),
  zone_id: z.string().min(1, 'Zone id must not be empty'),
  type: venueTypeSchema,
  name: z.string().min(1, 'Venue name must not be empty'),
  lat: z
    .number()
    .min(-90, 'Latitude must be >= -90')
    .max(90, 'Latitude must be <= 90'),
  lng: z
    .number()
    .min(-180, 'Longitude must be >= -180')
    .max(180, 'Longitude must be <= 180'),
  address: z.string().nullable(),
  osm_type: z.string().nullable(),
  osm_id: z.number().int().nullable(),
  website: z.string().nullable(),
  instagram: z.string().nullable(),
  price_band: priceBandSchema.nullable(),
  cost_for_two_inr: inrPriceSchema.nullable(),
  tax_profile: taxProfileSchema,
  status: publicationStatusSchema,
  tags: z.array(tagSchema),
  hours: z.array(venueHoursBlockSchema),
  happy_hours: z.array(happyHourSchema),
  menu: z.array(menuItemSchema),
  created_at: isoUtcTimestampSchema.optional(),
  updated_at: isoUtcTimestampSchema.optional(),
});

// ---------------------------------------------------------------------------
// 7. Public API Response Contracts (Roadmap §6.1)
// ---------------------------------------------------------------------------

export const indexHourIntervalSchema = z.tuple([openMinSchema, closeMinSchema]);

export const indexVenueHoursSchema = z
  .array(z.array(indexHourIntervalSchema))
  .length(7, 'Hours array must have exactly 7 elements corresponding to DOW 0..6')
  .nullable();

export const indexVenueSchema = z.object({
  id: z.string().min(1, 'Venue id must not be empty'),
  z: z.string().min(1, 'Zone id must not be empty'),
  n: z.string().min(1, 'Venue name must not be empty'),
  t: venueTypeSchema,
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  pb: priceBandSchema.nullable(),
  h: indexVenueHoursSchema,
  hh: z.boolean(),
  tg: z.array(z.string()),
  vd: isoUtcTimestampSchema.nullable(),
});

export const indexResponseSchema = z.object({
  dataVersion: z
    .number()
    .int('dataVersion must be an integer')
    .min(1, 'dataVersion must be >= 1'),
  builtAt: isoUtcTimestampSchema,
  zones: z.array(
    z.object({
      id: z.string().min(1, 'Zone id must not be empty'),
      name: z.string().min(1, 'Zone name must not be empty'),
      status: zoneStatusSchema,
    }),
  ),
  venues: z.array(indexVenueSchema),
});

export const zoneDetailMenuSchema = z.object({
  id: z.string().min(1, 'Menu item id must not be empty'),
  cat: categorySchema,
  name: z.string().min(1, 'Menu item name must not be empty'),
  serving: z.string().nullable(),
  volumeMl: z
    .number()
    .int('volumeMl must be an integer')
    .positive('volumeMl must be positive')
    .nullable(),
  priceInr: inrPriceSchema,
  inclTax: z
    .union([
      z.boolean(),
      z.literal(0).transform(() => false),
      z.literal(1).transform(() => true),
    ])
    .nullable(),
  signature: z.union([
    z.boolean(),
    z.literal(0).transform(() => false),
    z.literal(1).transform(() => true),
  ]),
  verifiedAt: isoUtcTimestampSchema,
});

export const zoneDetailHappyHourSchema = z.object({
  dowMask: dowMaskSchema,
  start: openMinSchema,
  end: closeMinSchema,
  rule: happyRuleSchema,
  summary: z.string().min(1, 'Summary must not be empty'),
});

export const zoneDetailVenueSchema = z.object({
  id: z.string().min(1, 'Venue id must not be empty'),
  address: z.string().nullable(),
  website: z.string().nullable(),
  instagram: z.string().nullable(),
  costForTwoInr: inrPriceSchema.nullable(),
  menu: z.array(zoneDetailMenuSchema),
  happyHours: z.array(zoneDetailHappyHourSchema),
  tags: z.array(
    z.object({
      id: z.string().min(1),
      label: z.string().min(1),
    }),
  ),
});

export const zoneResponseSchema = z.object({
  dataVersion: z
    .number()
    .int('dataVersion must be an integer')
    .min(1, 'dataVersion must be >= 1'),
  zoneId: z.string().min(1, 'zoneId must not be empty'),
  venues: z.array(zoneDetailVenueSchema),
});

export const dryDayItemSchema = z.object({
  date: dateStringSchema,
  scope: dryDayScopeSchema,
  note: z.string().nullable(),
  sourceUrl: z.string().nullable(),
});

export const dryDaysResponseSchema = z.object({
  dataVersion: z
    .number()
    .int('dataVersion must be an integer')
    .min(1, 'dataVersion must be >= 1'),
  dryDays: z.array(dryDayItemSchema),
});

export const metaResponseSchema = z.object({
  dataVersion: z
    .number()
    .int('dataVersion must be an integer')
    .min(1, 'dataVersion must be >= 1'),
  builtAt: isoUtcTimestampSchema,
  zonesCount: z.number().int().min(0).optional(),
  venuesCount: z.number().int().min(0).optional(),
  sha: z.string().nullable().optional(),
});

export const correctionFieldSchema = z.enum([
  'price',
  'hours',
  'closed',
  'happy_hour',
  'other',
]);

export const correctionSchema = z.object({
  id: z.string().optional(),
  venue_id: z.string().min(1, 'venue_id must not be empty'),
  field: z.string().min(1, 'field must not be empty'),
  proposed_json: z.string().min(1, 'proposed_json must not be empty'),
  note: z.string().nullable().optional(),
  contact: z.string().nullable().optional(),
  status: correctionStatusSchema.optional(),
  created_at: isoUtcTimestampSchema.optional(),
  ip_hash: z.string().nullable().optional(),
});

export const correctionSubmissionSchema = z
  .object({
    venueId: z.string().min(1, 'venueId must not be empty').optional(),
    venue_id: z.string().min(1, 'venue_id must not be empty').optional(),
    field: z.string().min(1, 'field must not be empty'),
    proposedValue: z
      .union([z.string().min(1), z.record(z.string(), z.unknown()), z.array(z.unknown())])
      .optional(),
    proposed_json: z.string().min(1, 'proposed_json must not be empty').optional(),
    note: z.string().max(1000, 'note must be at most 1000 characters').nullable().optional(),
    contact: z.string().max(255, 'contact must be at most 255 characters').nullable().optional(),
    turnstileToken: z.string().min(1, 'Turnstile verification token is required').optional(),
    'cf-turnstile-response': z.string().min(1).optional(),
  })
  .refine((data) => Boolean(data.venueId || data.venue_id), {
    message: 'Either venueId or venue_id must be provided',
    path: ['venueId'],
  })
  .refine(
    (data) => Boolean(data.proposedValue !== undefined || data.proposed_json !== undefined),
    {
      message: 'Either proposedValue or proposed_json must be provided',
      path: ['proposedValue'],
    }
  )
  .refine(
    (data) => Boolean(data.turnstileToken || data['cf-turnstile-response']),
    {
      message: 'Turnstile verification token is required',
      path: ['turnstileToken'],
    }
  );

export const correctionResponseSchema = z.object({
  success: z.boolean(),
  id: z.string().min(1),
  status: z.literal('pending'),
  message: z.string().optional(),
  error: z.string().optional(),
  details: z.unknown().optional(),
});

// ---------------------------------------------------------------------------
// 8. Parsing & Validation Helpers
// ---------------------------------------------------------------------------

export function parseIndexResponse(data: unknown): IndexResponse {
  return indexResponseSchema.parse(data) as IndexResponse;
}

export function safeParseIndexResponse(data: unknown) {
  return indexResponseSchema.safeParse(data);
}

export function parseZoneResponse(data: unknown): ZoneResponse {
  return zoneResponseSchema.parse(data) as ZoneResponse;
}

export function safeParseZoneResponse(data: unknown) {
  return zoneResponseSchema.safeParse(data);
}

export function parseDryDaysResponse(data: unknown): DryDaysResponse {
  return dryDaysResponseSchema.parse(data) as DryDaysResponse;
}

export function safeParseDryDaysResponse(data: unknown) {
  return dryDaysResponseSchema.safeParse(data);
}

export function parseMetaResponse(data: unknown): MetaResponse {
  return metaResponseSchema.parse(data) as MetaResponse;
}

export function safeParseMetaResponse(data: unknown) {
  return metaResponseSchema.safeParse(data);
}

export function parseVenue(data: unknown): Venue {
  return venueSchema.parse(data) as Venue;
}

export function safeParseVenue(data: unknown) {
  return venueSchema.safeParse(data);
}

export function parseMenuItem(data: unknown): MenuItem {
  return menuItemSchema.parse(data) as MenuItem;
}

export function safeParseMenuItem(data: unknown) {
  return menuItemSchema.safeParse(data);
}

export function parseHappyHour(data: unknown): HappyHour {
  return happyHourSchema.parse(data) as HappyHour;
}

export function safeParseHappyHour(data: unknown) {
  return happyHourSchema.safeParse(data);
}

export function parseVenueHoursBlock(data: unknown): VenueHoursBlock {
  return venueHoursBlockSchema.parse(data) as VenueHoursBlock;
}

export function safeParseVenueHoursBlock(data: unknown) {
  return venueHoursBlockSchema.safeParse(data);
}

export function parseZone(data: unknown): Zone {
  return zoneSchema.parse(data) as Zone;
}

export function safeParseZone(data: unknown) {
  return zoneSchema.safeParse(data);
}

export function parseHappyRule(data: unknown): HappyRule {
  return happyRuleSchema.parse(data);
}

export function safeParseHappyRule(data: unknown) {
  return happyRuleSchema.safeParse(data);
}

export function parseHappyRuleJson(jsonStr: string): HappyRule {
  const parsed: unknown = JSON.parse(jsonStr);
  return happyRuleSchema.parse(parsed);
}

export function safeParseHappyRuleJson(jsonStr: string) {
  try {
    const parsed: unknown = JSON.parse(jsonStr);
    return happyRuleSchema.safeParse(parsed);
  } catch (err) {
    return {
      success: false as const,
      error: err instanceof Error ? err : new Error(String(err)),
    };
  }
}

export function parseCorrection(data: unknown): Correction {
  return correctionSchema.parse(data) as Correction;
}

export function safeParseCorrection(data: unknown) {
  return correctionSchema.safeParse(data);
}

export function parseCorrectionSubmission(data: unknown): CorrectionSubmission {
  return correctionSubmissionSchema.parse(data) as CorrectionSubmission;
}

export function safeParseCorrectionSubmission(data: unknown) {
  return correctionSubmissionSchema.safeParse(data);
}

export function parseCorrectionResponse(data: unknown): CorrectionResponse {
  return correctionResponseSchema.parse(data) as CorrectionResponse;
}

export function safeParseCorrectionResponse(data: unknown) {
  return correctionResponseSchema.safeParse(data);
}

// ---------------------------------------------------------------------------
// 8. Hop Route API Contracts
// ---------------------------------------------------------------------------

export const routeProfileSchema = z.enum(['driving', 'foot']);

export const routeLineStringSchema = z.object({
  type: z.literal('LineString'),
  coordinates: z
    .array(z.tuple([z.number().finite(), z.number().finite()]))
    .min(2, 'LineString must contain at least 2 positions'),
});

export const routeLegSchema = z.object({
  distanceMeters: z.number().finite().min(0),
  durationSeconds: z.number().finite().min(0),
});

export const routeResponseSchema = z.object({
  geometry: routeLineStringSchema,
  distanceMeters: z.number().finite().min(0),
  durationSeconds: z.number().finite().min(0),
  legs: z.array(routeLegSchema),
  fallback: z.boolean(),
});

export function parseRouteResponse(data: unknown): RouteResponse {
  return routeResponseSchema.parse(data) as RouteResponse;
}

export function safeParseRouteResponse(data: unknown) {
  return routeResponseSchema.safeParse(data);
}

// ---------------------------------------------------------------------------
// 9. Mumbai Liquor MRP Catalog Contracts
// ---------------------------------------------------------------------------

export const liquorItemSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  brand_name: z.string().min(1),
  brand_slug: z.string().min(1),
  category_name: z.string().min(1),
  category_slug: z.string().min(1),
  type_label: z.string().nullable(),
  price_inr: inrPriceSchema,
  volume_ml: z.number().int().positive(),
  tasting_notes: z.string().nullable(),
  base_product_slug: z.string().min(1),
});

export const liquorCategorySummarySchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  count: z.number().int().nonnegative(),
  min_price_inr: inrPriceSchema,
  max_price_inr: inrPriceSchema,
});

export const liquorBrandSummarySchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  count: z.number().int().nonnegative(),
});

export const liquorsResponseSchema = z.object({
  dataVersion: z.number().int().min(1),
  total: z.number().int().nonnegative(),
  offset: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  items: z.array(liquorItemSchema),
  categories: z.array(liquorCategorySummarySchema),
  brands: z.array(liquorBrandSummarySchema),
});

export function safeParseLiquorsResponse(data: unknown) {
  return liquorsResponseSchema.safeParse(data);
}
