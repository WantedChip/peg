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

// ---------------------------------------------------------------------------
// 4. Stage S3 Reconcile & Stage S4/S5 Adjudication Types & Schemas
// ---------------------------------------------------------------------------

export type QuarantineReason =
  | 'price_conflict'
  | 'serving_conflict'
  | 'hours_conflict'
  | 'tax_conflict'
  | 'happy_hour_conflict'
  | 'cost_for_two_conflict'
  | 'single_source'
  | 'sanity_anomaly'
  | 'unpriced_item';

export const quarantineReasonSchema = z.enum([
  'price_conflict',
  'serving_conflict',
  'hours_conflict',
  'tax_conflict',
  'happy_hour_conflict',
  'cost_for_two_conflict',
  'single_source',
  'sanity_anomaly',
  'unpriced_item',
]);

export type QuarantineStatus = 'quarantined' | 'adjudicated' | 'rejected';

export const quarantineStatusSchema = z.enum([
  'quarantined',
  'adjudicated',
  'rejected',
]);

export interface QuarantineItem<T = unknown> {
  id: string; // ULID
  venue_ref: string;
  venue_id?: string;
  venue_name?: string;
  field: string;
  item_key?: string;
  reason: QuarantineReason;
  message: string;
  s1_value: T | null;
  s1_evidence: CandidateEvidence | null;
  s2_value: T | null;
  s2_evidence: CandidateEvidence | null;
  status: QuarantineStatus;
  created_at: string;
  adjudicated_by?: string | null;
  adjudicated_at?: string | null;
  adjudication_choice?: 's1' | 's2' | null;
  adjudication_evidence?: CandidateEvidence | null;
  adjudication_notes?: string | null;
}

export const quarantineItemSchema = z.object({
  id: z.string().min(1, 'id must not be empty'),
  venue_ref: z.string().min(1, 'venue_ref must not be empty'),
  venue_id: z.string().optional(),
  venue_name: z.string().optional(),
  field: z.string().min(1, 'field must not be empty'),
  item_key: z.string().optional(),
  reason: quarantineReasonSchema,
  message: z.string().min(1, 'message must not be empty'),
  s1_value: z.unknown().nullable(),
  s1_evidence: candidateEvidenceSchema.nullable(),
  s2_value: z.unknown().nullable(),
  s2_evidence: candidateEvidenceSchema.nullable(),
  status: quarantineStatusSchema,
  created_at: isoUtcTimestampSchema,
  adjudicated_by: z.string().nullable().optional(),
  adjudicated_at: isoUtcTimestampSchema.nullable().optional(),
  adjudication_choice: z.enum(['s1', 's2']).nullable().optional(),
  adjudication_evidence: candidateEvidenceSchema.nullable().optional(),
  adjudication_notes: z.string().nullable().optional(),
});

export interface ReconciledEligibleItem<T = unknown> {
  id: string; // ULID
  venue_ref: string;
  venue_id?: string;
  venue_name?: string;
  field: string;
  item_key?: string;
  value: T;
  sources: CandidateEvidence[];
  confidence: number;
  status: 'eligible';
  verified_at: string;
  verified_by: string; // 'reconciler' | 'agent_c' | 'human'
  reconciled_at: string;
}

export const reconciledEligibleItemSchema = z.object({
  id: z.string().min(1, 'id must not be empty'),
  venue_ref: z.string().min(1, 'venue_ref must not be empty'),
  venue_id: z.string().optional(),
  venue_name: z.string().optional(),
  field: z.string().min(1, 'field must not be empty'),
  item_key: z.string().optional(),
  value: z.unknown(),
  sources: z.array(candidateEvidenceSchema).min(1, 'At least one source evidence required'),
  confidence: z.number().min(0).max(1),
  status: z.literal('eligible'),
  verified_at: isoUtcTimestampSchema,
  verified_by: z.string().min(1, 'verified_by must not be empty'),
  reconciled_at: isoUtcTimestampSchema,
});

export interface AdjudicationAction {
  quarantine_id: string;
  choice: 's1' | 's2' | 'reject';
  evidence: CandidateEvidence;
  adjudicated_by: string; // e.g. 'agent_c' or 'human'
  notes?: string;
}

export const adjudicationActionSchema = z.object({
  quarantine_id: z.string().min(1, 'quarantine_id is required'),
  choice: z.enum(['s1', 's2', 'reject']),
  evidence: candidateEvidenceSchema,
  adjudicated_by: z.string().min(1, 'adjudicated_by is required'),
  notes: z.string().optional(),
});

export interface ReconcileOptions {
  /** Optional S1 candidates array in memory; defaults to reading dataset/work/s1_candidates.json */
  s1Candidates?: VenueExtractionCandidate[];
  /** Optional S2 candidates array in memory; defaults to reading dataset/work/s2_candidates.json */
  s2Candidates?: VenueExtractionCandidate[];
  /** Path to S1 candidates file; defaults to dataset/work/s1_candidates.json */
  s1FilePath?: string;
  /** Path to S2 candidates file; defaults to dataset/work/s2_candidates.json */
  s2FilePath?: string;
  /** Output directory for work files; defaults to dataset/work */
  workOutputDir?: string;
  /** Custom sanity configuration path; defaults to pipeline/config/sanity.json */
  sanityConfigPath?: string;
  /** Whether to validate against sanity boundaries. Defaults to true. */
  checkSanity?: boolean;
}

export interface ReconcileStats {
  runId: string;
  startedAt: string;
  completedAt: string;
  venuesProcessed: number;
  totalCandidatesCompared: number;
  eligibleCount: number;
  quarantinedCount: number;
  conflictsByReason: Record<QuarantineReason, number>;
}

export interface ReconcileResult {
  success: boolean;
  eligible: ReconciledEligibleItem[];
  quarantine: QuarantineItem[];
  stats: ReconcileStats;
  eligibleFilePath: string;
  quarantineFilePath: string;
}

export interface AdjudicateOptions {
  /** Output directory for work files; defaults to dataset/work */
  workOutputDir?: string;
  /** Path to quarantine file; defaults to dataset/work/quarantine.json */
  quarantineFilePath?: string;
  /** Path to eligible file; defaults to dataset/work/s3_eligible.json */
  eligibleFilePath?: string;
  /** Adjudication actions to execute in-memory */
  actions?: AdjudicationAction[];
  /** Path to JSON file containing adjudication actions array */
  actionsFilePath?: string;
}

export interface AdjudicateStats {
  runId: string;
  startedAt: string;
  completedAt: string;
  totalQuarantined: number;
  actionsApplied: number;
  adjudicatedCount: number;
  rejectedCount: number;
  remainingQuarantinedCount: number;
}

export interface AdjudicateResult {
  success: boolean;
  eligible: ReconciledEligibleItem[];
  quarantine: QuarantineItem[];
  stats: AdjudicateStats;
  eligibleFilePath: string;
  quarantineFilePath: string;
}

// ---------------------------------------------------------------------------
// 5. Stage S6 Build DB & Integrity Types & Schemas
// ---------------------------------------------------------------------------

export interface BuildDbOptions {
  /** Target database path; defaults to 'database/peg.db' */
  dbPath?: string;
  /** In-memory DB instance for testing */
  inMemory?: boolean;
  /** Custom migration file path; defaults to 'database/migrations/0001_init.sql' */
  migrationFilePath?: string;
  /** Path to eligible facts file; defaults to 'dataset/work/s3_eligible.json' */
  eligibleFilePath?: string;
  /** Array of verified eligible items passed in-memory */
  eligibleItems?: ReconciledEligibleItem[];
  /** Path to draft/candidate venues file; defaults to 'dataset/work/s0_seed.json' */
  seedFilePath?: string;
  /** Array of venues passed in-memory */
  venues?: DraftVenue[];
  /** Path to zones GeoJSON file; defaults to 'src/app/map/zones.geojson' */
  zonesGeoJsonPath?: string;
  /** Optional target SQL dump path; e.g. 'database/peg.sql' */
  sqlDumpPath?: string;
  /** Target zone IDs to build for (e.g. ['bandra', 'lower-parel']); if omitted, builds for all zones in dataset */
  targetZones?: string[];
  /** Whether to execute integrity check after building. Defaults to true. */
  runIntegrityCheck?: boolean;
}

export interface BuildDbStats {
  runId: string;
  startedAt: string;
  completedAt: string;
  dataVersion: number;
  zonesInserted: number;
  venuesInserted: number;
  venuesDraftSkipped: number;
  menuItemsInserted: number;
  hoursInserted: number;
  happyHoursInserted: number;
  tagsInserted: number;
  venueTagsInserted: number;
  dbPath: string;
  sqlDumpPath?: string;
  sqlStatementsCount?: number;
  maxStatementSizeBytes?: number;
}

export interface BuildDbResult {
  success: boolean;
  dbPath: string;
  sqlDumpPath?: string;
  stats: BuildDbStats;
  integrity?: IntegrityResult;
}

export interface IntegrityOptions {
  /** Database instance or path to SQLite file; defaults to 'database/peg.db' */
  db?: any;
  dbPath?: string;
  /** Path to SQL dump file to validate statement sizes; defaults to 'database/peg.sql' if exists */
  sqlFilePath?: string;
  /** Explicit SQL statements array to validate statement sizes */
  sqlStatements?: string[];
  /** Maximum statement size limit in bytes. Defaults to 102,400 (100 KB). */
  maxStatementSizeBytes?: number;
}

export interface IntegrityViolation {
  rule: string;
  message: string;
  details?: unknown;
}

export interface IntegrityStats {
  venuesCount: number;
  menuItemsCount: number;
  hoursCount: number;
  happyHoursCount: number;
  zonesCount: number;
  tagsCount: number;
  venueTagsCount: number;
  draftRowsCount: number;
  foreignKeyViolationsCount: number;
  maxStatementSizeBytes: number;
  statementsCheckedCount: number;
}

export interface IntegrityResult {
  success: boolean;
  integrityCheckPassed: boolean;
  foreignKeyCheckPassed: boolean;
  zeroDraftRowsPassed: boolean;
  referentialIntegrityPassed: boolean;
  statementSizeCheckPassed: boolean;
  metaCheckPassed: boolean;
  violations: IntegrityViolation[];
  stats: IntegrityStats;
}

export const integrityViolationSchema = z.object({
  rule: z.string().min(1),
  message: z.string().min(1),
  details: z.unknown().optional(),
});

export const integrityStatsSchema = z.object({
  venuesCount: z.number().int().min(0),
  menuItemsCount: z.number().int().min(0),
  hoursCount: z.number().int().min(0),
  happyHoursCount: z.number().int().min(0),
  zonesCount: z.number().int().min(0),
  tagsCount: z.number().int().min(0),
  venueTagsCount: z.number().int().min(0),
  draftRowsCount: z.number().int().min(0),
  foreignKeyViolationsCount: z.number().int().min(0),
  maxStatementSizeBytes: z.number().int().min(0),
  statementsCheckedCount: z.number().int().min(0),
});

export const integrityResultSchema = z.object({
  success: z.boolean(),
  integrityCheckPassed: z.boolean(),
  foreignKeyCheckPassed: z.boolean(),
  zeroDraftRowsPassed: z.boolean(),
  referentialIntegrityPassed: z.boolean(),
  statementSizeCheckPassed: z.boolean(),
  metaCheckPassed: z.boolean(),
  violations: z.array(integrityViolationSchema),
  stats: integrityStatsSchema,
});

// ---------------------------------------------------------------------------
// 6. Stage S7 Evaluation & Golden Benchmark Types & Schemas
// ---------------------------------------------------------------------------

/**
 * Hand-verified menu item benchmark record.
 */
export interface GoldenMenuItem {
  name: string;
  category: Category | string;
  brand?: string | null;
  serving?: Serving | string | null;
  volume_ml?: number | null;
  price_inr: number;
  price_includes_tax?: boolean | number | null;
  is_signature?: boolean;
  evidence?: CandidateEvidence;
}

export const goldenMenuItemSchema = z.object({
  name: z.string().min(1, 'Item name must not be empty'),
  category: z.union([categorySchema, z.string()]),
  brand: z.string().nullable().optional(),
  serving: z.union([servingSchema, z.string()]).nullable().optional(),
  volume_ml: z.number().int().positive().nullable().optional(),
  price_inr: inrPriceSchema,
  price_includes_tax: z.union([z.boolean(), z.number()]).nullable().optional(),
  is_signature: z.boolean().optional(),
  evidence: candidateEvidenceSchema.optional(),
});

/**
 * Hand-verified operating hours block.
 */
export interface GoldenHours {
  dow: number;
  open_min: number;
  close_min: number;
  evidence?: CandidateEvidence;
}

export const goldenHoursSchema = z.object({
  dow: dowSchema,
  open_min: openMinSchema,
  close_min: closeMinSchema,
  evidence: candidateEvidenceSchema.optional(),
});

/**
 * Hand-verified venue benchmark representing Bandra and Lower Parel pilot venues.
 * Satisfies Roadmap §7.5.
 */
export interface GoldenVenue {
  id?: string;
  name: string;
  zone_id: string;
  osm_type?: string | null;
  osm_id?: number | null;
  address?: string | null;
  tax_profile: TaxProfile;
  cost_for_two_inr?: number | null;
  verified_at?: string;
  verified_by?: string;
  evidence?: CandidateEvidence;
  hours?: GoldenHours[];
  menu: GoldenMenuItem[];
}

export const goldenVenueSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1, 'Venue name must not be empty'),
  zone_id: z.string().min(1, 'zone_id must not be empty'),
  osm_type: z.string().nullable().optional(),
  osm_id: z.number().int().nullable().optional(),
  address: z.string().nullable().optional(),
  tax_profile: taxProfileSchema,
  cost_for_two_inr: z.number().int().positive().nullable().optional(),
  verified_at: isoUtcTimestampSchema.optional(),
  verified_by: z.string().optional(),
  evidence: candidateEvidenceSchema.optional(),
  hours: z.array(goldenHoursSchema).optional(),
  menu: z.array(goldenMenuItemSchema),
});

/**
 * Category-level accuracy metrics.
 */
export interface EvalCategoryMetrics {
  category: string;
  totalChecked: number;
  exactMatches: number;
  mismatches: number;
  missingInPublished: number;
  accuracyPct: number;
}

export const evalCategoryMetricsSchema = z.object({
  category: z.string().min(1),
  totalChecked: z.number().int().min(0),
  exactMatches: z.number().int().min(0),
  mismatches: z.number().int().min(0),
  missingInPublished: z.number().int().min(0),
  accuracyPct: z.number().min(0).max(100),
});

/**
 * Field-level accuracy metrics across all entities.
 */
export interface EvalFieldMetrics {
  fieldName: string;
  totalChecked: number;
  exactMatches: number;
  mismatches: number;
  missingInPublished: number;
  accuracyPct: number;
}

export const evalFieldMetricsSchema = z.object({
  fieldName: z.string().min(1),
  totalChecked: z.number().int().min(0),
  exactMatches: z.number().int().min(0),
  mismatches: z.number().int().min(0),
  missingInPublished: z.number().int().min(0),
  accuracyPct: z.number().min(0).max(100),
});

/**
 * Discrepancy item recording specific mismatch or missing entity.
 */
export interface EvalMismatchDetail {
  venueId?: string;
  venueName: string;
  zoneId: string;
  entityType: 'menu_item' | 'venue' | 'hours' | 'tax_profile';
  identifier: string;
  field: string;
  category?: string;
  goldenValue: unknown;
  publishedValue: unknown;
  reason: 'mismatch' | 'missing_in_published';
}

export const evalMismatchDetailSchema = z.object({
  venueId: z.string().optional(),
  venueName: z.string().min(1),
  zoneId: z.string().min(1),
  entityType: z.enum(['menu_item', 'venue', 'hours', 'tax_profile']),
  identifier: z.string().min(1),
  field: z.string().min(1),
  category: z.string().optional(),
  goldenValue: z.unknown(),
  publishedValue: z.unknown(),
  reason: z.enum(['mismatch', 'missing_in_published']),
});

/**
 * Full accuracy evaluation report structure.
 */
export interface EvalReport {
  runId: string;
  evaluatedAt: string;
  dbPath: string;
  goldenPath: string;
  targetZones: string[];
  venuesEvaluatedCount: number;
  venuesMatchedCount: number;
  venuesMissingCount: number;
  gateThresholdPct: number;
  gatePassed: boolean;
  priceAccuracyPct: number;
  overallAccuracyPct: number;
  categoryMetrics: Record<string, EvalCategoryMetrics>;
  fieldMetrics: Record<string, EvalFieldMetrics>;
  mismatches: EvalMismatchDetail[];
  summary: string;
}

export const evalReportSchema = z.object({
  runId: z.string().min(1),
  evaluatedAt: isoUtcTimestampSchema,
  dbPath: z.string().min(1),
  goldenPath: z.string().min(1),
  targetZones: z.array(z.string()),
  venuesEvaluatedCount: z.number().int().min(0),
  venuesMatchedCount: z.number().int().min(0),
  venuesMissingCount: z.number().int().min(0),
  gateThresholdPct: z.number().min(0).max(100),
  gatePassed: z.boolean(),
  priceAccuracyPct: z.number().min(0).max(100),
  overallAccuracyPct: z.number().min(0).max(100),
  categoryMetrics: z.record(z.string(), evalCategoryMetricsSchema),
  fieldMetrics: z.record(z.string(), evalFieldMetricsSchema),
  mismatches: z.array(evalMismatchDetailSchema),
  summary: z.string(),
});

/**
 * Configuration options for evaluation runner.
 */
export interface EvalOptions {
  /** In-memory DatabaseSync instance or custom DB connection */
  db?: unknown;
  /** Path to compiled SQLite database; defaults to 'database/peg.db' */
  dbPath?: string;
  /** Path to golden set JSON file; defaults to 'dataset/golden/sample.json' or fallback to 'pipeline/fixtures/golden.json' */
  goldenPath?: string;
  /** Array of golden venues passed in-memory */
  goldenVenues?: GoldenVenue[];
  /** Quality gate threshold percentage (e.g. 95.0); defaults to 95.0 */
  gateThresholdPct?: number;
  /** Optional file path to output JSON or text report */
  reportOutputPath?: string;
  /** Target zones filter (e.g. ['bandra', 'lower-parel']) */
  targetZones?: string[];
  /** Price tolerance in INR (defaults to 0 for strict digit-for-digit exact match) */
  toleranceInr?: number;
  /** Whether to populate dataset/golden/sample.json if missing. Defaults to true. */
  ensureDatasetGoldenFile?: boolean;
}

export const evalOptionsSchema = z.object({
  db: z.unknown().optional(),
  dbPath: z.string().optional(),
  goldenPath: z.string().optional(),
  goldenVenues: z.array(goldenVenueSchema).optional(),
  gateThresholdPct: z.number().min(0).max(100).optional(),
  reportOutputPath: z.string().optional(),
  targetZones: z.array(z.string()).optional(),
  toleranceInr: z.number().int().min(0).optional(),
  ensureDatasetGoldenFile: z.boolean().optional(),
});

/**
 * Execution result returned by evaluation runner.
 */
export interface EvalResult {
  success: boolean;
  gatePassed: boolean;
  report: EvalReport;
}

export const evalResultSchema = z.object({
  success: z.boolean(),
  gatePassed: z.boolean(),
  report: evalReportSchema,
});



