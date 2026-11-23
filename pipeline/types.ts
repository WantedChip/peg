/**
 * pipeline/types.ts
 *
 * Types, interfaces, and runtime Zod schemas for the Peg data pipeline.
 *
 * Adheres strictly to:
 * - Rule G1: Never Fabricate Data (unverified fields remain explicit null).
 * - Rule G2: Provenance on all data (stored with auditable source tags & timestamps).
 * - Rule G8: Currency is integer INR (whole rupees), time is Asia/Kolkata minutes.
 * - Roadmap §7.3: JSON Extraction Contract with evidence snippet, captured_at, confidence.
 */

import { z } from 'zod';
import type {
  Category,
  Serving,
  TaxProfile,
  HappyRule,
  Venue,
} from '../src/core/types';
import {
  categorySchema,
  servingSchema,
  taxProfileSchema,
  happyRuleSchema,
  inrPriceSchema,
  isoUtcTimestampSchema,
  dowSchema,
  dowMaskSchema,
  openMinSchema,
  closeMinSchema,
} from '../src/core/schemas';

// ---------------------------------------------------------------------------
// 1. Stage S0 Seed Types
// ---------------------------------------------------------------------------

/**
 * Raw element representation returned by Overpass API interpreter.
 */
export interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: {
    lat: number;
    lon: number;
  };
  tags?: Record<string, string>;
  nodes?: number[];
  members?: Array<{
    type: 'node' | 'way' | 'relation';
    ref: number;
    role: string;
  }>;
}

export interface OverpassResponse {
  version: number;
  generator?: string;
  osm3s?: {
    timestamp_osm_base?: string;
    copyright?: string;
  };
  elements: OverpassElement[];
}

/**
 * A draft venue record output by Stage S0, satisfying the canonical Venue schema.
 */
export type DraftVenue = Venue;

export interface SeedOptions {
  /** Target zone IDs to discover venues for (e.g. ['bandra', 'lower-parel']). Defaults to pilot zones. */
  targetZones?: string[];
  /** Path to zones GeoJSON file. Defaults to 'src/app/map/zones.geojson'. */
  zonesGeoJsonPath?: string;
  /** Directory for caching raw OSM responses. Defaults to 'dataset/raw/osm'. */
  rawCacheDir?: string;
  /** Directory for saving intermediate work files. Defaults to 'dataset/work'. */
  workOutputDir?: string;
  /** Bypass raw cache and re-query network. Defaults to false. */
  forceRefresh?: boolean;
  /** Inter-request throttle in milliseconds. Defaults to 1000ms. */
  rateLimitMs?: number;
  /** Primary Overpass API interpreter URL. */
  overpassUrl?: string;
  /** Custom fetch function, useful for offline unit test mocking. */
  fetcher?: typeof fetch;
}

export interface SeedStats {
  runId: string;
  startedAt: string;
  completedAt: string;
  zonesProcessed: number;
  elementsFetched: number;
  elementsInZone: number;
  venuesNormalized: number;
  duplicatesRemoved: number;
  venuesSaved: number;
  zoneCounts: Record<string, number>;
}

export interface SeedResult {
  success: boolean;
  venues: DraftVenue[];
  stats: SeedStats;
  outputFilePath: string;
}

// ---------------------------------------------------------------------------
// 2. Roadmap §7.3 Extraction Contract Types & Schemas
// ---------------------------------------------------------------------------

/**
 * Auditable evidence attached to every extracted candidate fact.
 */
export interface CandidateEvidence {
  kind: string; // 'url' | 'photo' | 'text' | 'document'
  ref: string; // Source URL, file path, or API ref
  snippet: string; // Exact verbatim source text the value was read from
  captured_at: string; // ISO 8601 UTC timestamp
  source_type?: string; // e.g. 'venue_official' | 'listing_directory'
}

export const candidateEvidenceSchema = z.object({
  kind: z.string().min(1, 'kind must not be empty'),
  ref: z.string().min(1, 'ref must not be empty'),
  snippet: z.string().min(1, 'snippet must not be empty'),
  captured_at: isoUtcTimestampSchema,
  source_type: z.string().optional(),
});

/**
 * Candidate menu item representation conforming to Roadmap §7.3.
 */
export interface CandidateMenuItemValue {
  category: Category;
  name: string;
  brand?: string | null;
  serving?: Serving | string | null;
  volume_ml?: number | null;
  price_inr: number | null; // Strict integer INR, null if missing per G1
  includes_tax?: boolean | null;
  is_signature?: boolean;
}

export const candidateMenuItemValueSchema = z.object({
  category: categorySchema,
  name: z.string().min(1, 'Item name must not be empty'),
  brand: z.string().nullable().optional(),
  serving: z.union([servingSchema, z.string()]).nullable().optional(),
  volume_ml: z.number().int().positive().nullable().optional(),
  price_inr: inrPriceSchema.nullable(),
  includes_tax: z.boolean().nullable().optional(),
  is_signature: z.boolean().optional(),
});

/**
 * Candidate operating hours block.
 */
export interface CandidateHoursBlock {
  dow: number; // 0=Monday ... 6=Sunday
  open_min: number; // minutes from 00:00 (0 <= open_min < 1440)
  close_min: number; // minutes from 00:00 (>= 0, > 1440 for post-midnight)
}

export const candidateHoursBlockSchema = z.object({
  dow: dowSchema,
  open_min: openMinSchema,
  close_min: closeMinSchema,
});

/**
 * Candidate happy hour promotional window.
 */
export interface CandidateHappyHourValue {
  dow_mask: number; // 1..127 bitmask
  start_min: number;
  end_min: number;
  rule: HappyRule;
  summary: string;
  applies_category?: Category | string | null;
}

export const candidateHappyHourValueSchema = z.object({
  dow_mask: dowMaskSchema,
  start_min: openMinSchema,
  end_min: closeMinSchema,
  rule: happyRuleSchema,
  summary: z.string().min(1, 'Happy hour summary must not be empty'),
  applies_category: z.union([categorySchema, z.string()]).nullable().optional(),
});

/**
 * Candidate tax profile hint.
 */
export interface CandidateTaxHintValue {
  profile: TaxProfile;
  hint: string;
  vat_pct?: number | null;
  gst_pct?: number | null;
  service_charge_pct?: number | null;
}

export const candidateTaxHintValueSchema = z.object({
  profile: taxProfileSchema,
  hint: z.string().min(1, 'Tax hint text must not be empty'),
  vat_pct: z.number().min(0).max(100).nullable().optional(),
  gst_pct: z.number().min(0).max(100).nullable().optional(),
  service_charge_pct: z.number().min(0).max(100).nullable().optional(),
});

/**
 * Candidate field generic container carrying explicit provenance.
 */
export interface CandidateField<T = unknown> {
  field: 'menu_item' | 'hours' | 'happy_hours' | 'tax_profile' | 'cost_for_two' | string;
  value: T;
  evidence: CandidateEvidence;
  confidence: number; // 0.0 to 1.0
  source_type: string; // e.g. 'venue_official' | 'listing_directory'
  source_ref: string; // Source URL or doc reference
}

export const candidateFieldSchema = z.object({
  field: z.string().min(1, 'field must not be empty'),
  value: z.unknown(),
  evidence: candidateEvidenceSchema,
  confidence: z.number().min(0).max(1),
  source_type: z.string().min(1, 'source_type must not be empty'),
  source_ref: z.string().min(1, 'source_ref must not be empty'),
});

/**
 * Venue extraction candidate envelope strictly adhering to Roadmap §7.3.
 */
export interface VenueExtractionCandidate {
  venue_ref: string; // e.g. "osm:node/123456" or "osm:way/654321"
  venue_id?: string; // ULID if known
  venue_name?: string;
  fields: CandidateField[];
  unknowns: string[];
}

export const venueExtractionCandidateSchema = z.object({
  venue_ref: z.string().min(1, 'venue_ref must not be empty'),
  venue_id: z.string().optional(),
  venue_name: z.string().optional(),
  fields: z.array(candidateFieldSchema),
  unknowns: z.array(z.string()),
});

// ---------------------------------------------------------------------------
// 3. Stage S1 & S2 Execution Options & Result Contracts
// ---------------------------------------------------------------------------

export interface ExtractOptions {
  /** Optional list of draft venues to extract from; defaults to loading dataset/work/s0_seed.json. */
  venues?: DraftVenue[];
  /** Path to seed file; defaults to dataset/work/s0_seed.json. */
  seedFilePath?: string;
  /** Output directory for candidates; defaults to dataset/work. */
  workOutputDir?: string;
  /** Raw captures cache directory; defaults to dataset/raw/venue_official. */
  rawCacheDir?: string;
  /** Force refetch bypassing raw cache. Defaults to false. */
  forceRefresh?: boolean;
  /** Inter-request throttle in milliseconds. Defaults to 0 (or 500ms in live crawl). */
  rateLimitMs?: number;
  /** Custom fetcher for offline testing/mocking. */
  fetcher?: typeof fetch;
}

export interface VerifyOptions {
  /** Optional list of draft venues to verify; defaults to loading dataset/work/s0_seed.json. */
  venues?: DraftVenue[];
  /** Path to seed file; defaults to dataset/work/s0_seed.json. */
  seedFilePath?: string;
  /** Output directory for candidates; defaults to dataset/work. */
  workOutputDir?: string;
  /** Raw captures cache directory; defaults to dataset/raw/directories. */
  rawCacheDir?: string;
  /** Force refetch bypassing raw cache. Defaults to false. */
  forceRefresh?: boolean;
  /** Inter-request throttle in milliseconds. Defaults to 0 (or 500ms in live crawl). */
  rateLimitMs?: number;
  /** Custom fetcher for offline testing/mocking. */
  fetcher?: typeof fetch;
}

export interface ExtractionStats {
  runId: string;
  stage: 'S1' | 'S2';
  startedAt: string;
  completedAt: string;
  venuesProcessed: number;
  fieldsExtracted: number;
  menuItemsCount: number;
  hoursCount: number;
  happyHoursCount: number;
  taxHintsCount: number;
  costForTwoCount: number;
  unknownsCount: number;
}

export interface ExtractionResult {
  success: boolean;
  candidates: VenueExtractionCandidate[];
  stats: ExtractionStats;
  outputFilePath: string;
}
