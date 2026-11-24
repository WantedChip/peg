/**
 * pipeline/eval.ts
 *
 * Accuracy Evaluation Runner for Peg Data Pipeline
 *
 * Compares published records in `database/peg.db` (or SQLite database instance)
 * against the golden set benchmark records of hand-verified venues in Bandra
 * and Lower Parel.
 *
 * Strict Requirements:
 * - Ingests / populates `dataset/golden/sample.json` from `pipeline/fixtures/golden.json` if absent.
 * - Compares published venues, menu items, operating hours, and tax profiles against golden ground truth.
 * - Calculates field-level exact-match accuracy per category (beer, whisky/spirits, wine, cocktails, mocktails, food) and overall.
 * - Evaluates exact price match (strict digit-for-digit integer INR), serving match, volume match, operating hours match, and tax profile match.
 * - Computes accuracy metrics: total checked, exact matches, mismatches, missing in published, accuracy percentage.
 * - Asserts launch quality gate (>=95% exact-match on published prices per Roadmap §7.5 and Phase v0.8 DoD).
 * - Provides standalone CLI entry point (`npm run pipeline:eval`) with configurable flags (--db=, --golden=, --gate=95, --report=).
 *
 * Adheres strictly to:
 * - Rule G1: Never Fabricate Data (unverified fields remain explicit null).
 * - Rule G2: Provenance on all data.
 * - Rule G5: Data Isolation (golden dataset under dataset/golden/, tracked fixtures under pipeline/fixtures/).
 * - Rule G8: Currency is integer INR (whole rupees), time is Asia/Kolkata minutes.
 * - Roadmap §7.5: Measuring Quality (Golden Set benchmark & quality gate).
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';
import {
  type GoldenVenue,
  type GoldenMenuItem,
  type GoldenHours,
  type EvalCategoryMetrics,
  type EvalFieldMetrics,
  type EvalMismatchDetail,
  type EvalReport,
  type EvalOptions,
  type EvalResult,
  goldenVenueSchema,
} from './types';
import { generateUlid } from './utils/ulid';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite');

// Canonical benchmark fixtures path
export const DEFAULT_FIXTURE_PATH = 'pipeline/fixtures/golden.json';
// Active dataset benchmark path
export const DEFAULT_GOLDEN_PATH = 'dataset/golden/sample.json';
// Default compiled database path
export const DEFAULT_DB_PATH = 'database/peg.db';
// Default launch quality gate threshold (Roadmap §7.5)
export const DEFAULT_GATE_THRESHOLD_PCT = 95.0;

/**
 * Normalizes a string by lower-casing and stripping non-alphanumeric characters.
 */
export function normalizeString(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '').trim();
}

/**
 * Cleans a venue name by removing testing artifacts ('mock', '(test)')
 * for robust cross-reference matching.
 */
export function cleanVenueName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\(test\)/g, '')
    .replace(/\bmock\b/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

/**
 * Cleans a menu item name for robust matching across slight naming variants.
 */
export function cleanItemName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\bmock\b/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

/**
 * Ensures the golden dataset file exists in `dataset/golden/sample.json`.
 * If missing, copies from tracked canonical fixtures `pipeline/fixtures/golden.json`.
 */
export function ensureGoldenDataset(options: {
  goldenPath?: string;
  fixturePath?: string;
} = {}): string {
  const targetPath = options.goldenPath
    ? path.resolve(process.cwd(), options.goldenPath)
    : path.resolve(process.cwd(), DEFAULT_GOLDEN_PATH);

  if (fs.existsSync(targetPath)) {
    return targetPath;
  }

  const sourceFixturePath = options.fixturePath
    ? path.resolve(process.cwd(), options.fixturePath)
    : path.resolve(process.cwd(), DEFAULT_FIXTURE_PATH);

  if (fs.existsSync(sourceFixturePath)) {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.copyFileSync(sourceFixturePath, targetPath);
    return targetPath;
  }

  return targetPath;
}

/**
 * Loads and validates golden benchmark venues from memory or JSON file.
 */
export function loadGoldenVenues(options: EvalOptions = {}): GoldenVenue[] {
  if (options.goldenVenues && Array.isArray(options.goldenVenues)) {
    const parsed = goldenVenueSchema.array().safeParse(options.goldenVenues);
    if (!parsed.success) {
      throw new Error(`Invalid golden venues array: ${parsed.error.message}`);
    }
    return parsed.data;
  }

  const resolvedPath = ensureGoldenDataset({
    goldenPath: options.goldenPath,
  });

  if (!fs.existsSync(resolvedPath)) {
    // If not found, try fallback directly to fixture
    const fixturePath = path.resolve(process.cwd(), DEFAULT_FIXTURE_PATH);
    if (fs.existsSync(fixturePath)) {
      const raw = fs.readFileSync(fixturePath, 'utf8');
      const data = JSON.parse(raw);
      const list = Array.isArray(data) ? data : data.venues;
      return goldenVenueSchema.array().parse(list);
    }
    throw new Error(
      `Golden benchmark file not found at '${resolvedPath}' or '${fixturePath}'.`,
    );
  }

  const raw = fs.readFileSync(resolvedPath, 'utf8');
  const data = JSON.parse(raw);
  const list = Array.isArray(data) ? data : (data.venues ?? []);
  const parsed = goldenVenueSchema.array().safeParse(list);
  if (!parsed.success) {
    throw new Error(`Invalid golden venues schema in '${resolvedPath}': ${parsed.error.message}`);
  }
  return parsed.data;
}

/**
 * Internal representations of records queried from published SQLite database.
 */
export interface PublishedVenueRecord {
  id: string;
  name: string;
  zone_id: string;
  osm_type?: string | null;
  osm_id?: number | null;
  address?: string | null;
  tax_profile?: string | null;
  cost_for_two_inr?: number | null;
  status: string;
}

export interface PublishedMenuItemRecord {
  id: string;
  venue_id: string;
  category: string;
  name: string;
  brand?: string | null;
  serving?: string | null;
  volume_ml?: number | null;
  price_inr: number;
  price_includes_tax?: number | null;
  is_signature?: number | null;
  status: string;
}

export interface PublishedHoursRecord {
  id: string;
  venue_id: string;
  dow: number;
  open_min: number;
  close_min: number;
  status: string;
}

export interface PublishedDatabaseState {
  venues: PublishedVenueRecord[];
  menuItemsByVenueId: Map<string, PublishedMenuItemRecord[]>;
  hoursByVenueId: Map<string, PublishedHoursRecord[]>;
}

/**
 * Loads published database state from an open DatabaseSync instance.
 */
export function queryPublishedDatabase(
  db: DatabaseSyncType,
  targetZones?: string[],
): PublishedDatabaseState {
  let venueQuery = `
    SELECT id, name, zone_id, osm_type, osm_id, address, tax_profile, cost_for_two_inr, status
    FROM venues
    WHERE status IN ('active', 'published', 'verified')
  `;
  if (targetZones && targetZones.length > 0) {
    const placeholders = targetZones.map(() => '?').join(',');
    venueQuery += ` AND zone_id IN (${placeholders})`;
  }

  const venues = (
    targetZones && targetZones.length > 0
      ? db.prepare(venueQuery).all(...targetZones)
      : db.prepare(venueQuery).all()
  ) as unknown as PublishedVenueRecord[];

  const menuItems = db
    .prepare(
      `SELECT id, venue_id, category, name, brand, serving, volume_ml, price_inr, price_includes_tax, is_signature, status
       FROM menu_items
       WHERE status IN ('active', 'published', 'verified')`,
    )
    .all() as unknown as PublishedMenuItemRecord[];

  const hours = db
    .prepare(
      `SELECT id, venue_id, dow, open_min, close_min, status
       FROM venue_hours
       WHERE status IN ('active', 'published', 'verified')`,
    )
    .all() as unknown as PublishedHoursRecord[];

  const menuItemsByVenueId = new Map<string, PublishedMenuItemRecord[]>();
  for (const item of menuItems) {
    const list = menuItemsByVenueId.get(item.venue_id) ?? [];
    list.push(item);
    menuItemsByVenueId.set(item.venue_id, list);
  }

  const hoursByVenueId = new Map<string, PublishedHoursRecord[]>();
  for (const h of hours) {
    const list = hoursByVenueId.get(h.venue_id) ?? [];
    list.push(h);
    hoursByVenueId.set(h.venue_id, list);
  }

  return {
    venues,
    menuItemsByVenueId,
    hoursByVenueId,
  };
}

/**
 * Matches a golden venue against published venues using multi-tier fallback:
 * 1. Direct ID match
 * 2. OSM ID match
 * 3. Exact normalized name + zone match
 * 4. Cleaned name + zone match
 */
export function matchVenue(
  golden: GoldenVenue,
  publishedVenues: PublishedVenueRecord[],
): PublishedVenueRecord | undefined {
  if (golden.id) {
    const exactId = publishedVenues.find((v) => v.id === golden.id);
    if (exactId) return exactId;
  }

  if (golden.osm_id != null) {
    const osmMatch = publishedVenues.find((v) => v.osm_id === golden.osm_id);
    if (osmMatch) return osmMatch;
  }

  const normGolden = normalizeString(golden.name);
  const exactName = publishedVenues.find(
    (v) => v.zone_id === golden.zone_id && normalizeString(v.name) === normGolden,
  );
  if (exactName) return exactName;

  const cleanGolden = cleanVenueName(golden.name);
  const cleanMatch = publishedVenues.find(
    (v) => v.zone_id === golden.zone_id && cleanVenueName(v.name) === cleanGolden,
  );
  if (cleanMatch) return cleanMatch;

  return undefined;
}

/**
 * Matches a golden menu item against candidate published items for a venue.
 */
export function matchMenuItem(
  goldenItem: GoldenMenuItem,
  publishedItems: PublishedMenuItem[],
): PublishedMenuItemRecord | undefined {
  const normGolden = normalizeString(goldenItem.name);
  const cleanGolden = cleanItemName(goldenItem.name);

  // 1. Exact name match
  const exact = publishedItems.find(
    (p) => p.name.trim().toLowerCase() === goldenItem.name.trim().toLowerCase(),
  );
  if (exact) return exact;

  // 2. Normalized name match
  const normMatch = publishedItems.find(
    (p) => normalizeString(p.name) === normGolden,
  );
  if (normMatch) return normMatch;

  // 3. Cleaned name match with serving/category disambiguation
  const cleanCandidates = publishedItems.filter(
    (p) => cleanItemName(p.name) === cleanGolden,
  );

  if (cleanCandidates.length === 1) {
    return cleanCandidates[0];
  }

  if (cleanCandidates.length > 1) {
    if (goldenItem.serving) {
      const servingMatch = cleanCandidates.find(
        (c) => (c.serving ?? '').toLowerCase() === (goldenItem.serving ?? '').toLowerCase(),
      );
      if (servingMatch) return servingMatch;
    }
    const catMatch = cleanCandidates.find((c) => c.category === goldenItem.category);
    if (catMatch) return catMatch;
    return cleanCandidates[0];
  }

  return undefined;
}

export type PublishedMenuItem = PublishedMenuItemRecord;

/**
 * Groups / aliases categories into standard reporting buckets.
 */
export const SPIRIT_CATEGORIES = new Set([
  'whisky',
  'vodka',
  'rum',
  'gin',
  'tequila',
]);

/**
 * Helper to update accumulator metrics.
 */
function recordMetric(
  acc: {
    totalChecked: number;
    exactMatches: number;
    mismatches: number;
    missingInPublished: number;
  },
  status: 'match' | 'mismatch' | 'missing',
) {
  acc.totalChecked += 1;
  if (status === 'match') {
    acc.exactMatches += 1;
  } else if (status === 'mismatch') {
    acc.mismatches += 1;
  } else {
    acc.missingInPublished += 1;
  }
}

function calculatePct(exact: number, total: number): number {
  if (total === 0) return 100.0;
  return Number(((exact / total) * 100).toFixed(2));
}

/**
 * Runs the Accuracy Evaluation benchmark against the golden set.
 */
export function runEvalStage(options: EvalOptions = {}): EvalResult {
  const evaluatedAt = new Date().toISOString();
  const runId = generateUlid();

  const gateThresholdPct = options.gateThresholdPct ?? DEFAULT_GATE_THRESHOLD_PCT;
  const toleranceInr = options.toleranceInr ?? 0;
  const rawDbPath = options.dbPath ?? DEFAULT_DB_PATH;
  const goldenPath = options.goldenPath ?? DEFAULT_GOLDEN_PATH;

  // 1. Load Golden Benchmark
  const goldenVenues = loadGoldenVenues(options);

  // Filter golden venues by target zones if specified
  const targetZones = options.targetZones && options.targetZones.length > 0
    ? options.targetZones
    : [...new Set(goldenVenues.map((v) => v.zone_id))];

  const filteredGoldenVenues = goldenVenues.filter((gv) =>
    targetZones.includes(gv.zone_id),
  );

  // 2. Open Published Database
  let db: DatabaseSyncType;
  let shouldCloseDb = false;

  if (options.db) {
    db = options.db as DatabaseSyncType;
  } else {
    const resolvedDbPath = path.resolve(process.cwd(), rawDbPath);
    if (!fs.existsSync(resolvedDbPath)) {
      throw new Error(`Database file not found at '${resolvedDbPath}'`);
    }
    db = new DatabaseSync(resolvedDbPath);
    shouldCloseDb = true;
  }

  try {
    // 3. Query Published Data
    const publishedState = queryPublishedDatabase(db, targetZones);

    // 4. Track Evaluation Metrics
    const categoryAcc = new Map<
      string,
      {
        totalChecked: number;
        exactMatches: number;
        mismatches: number;
        missingInPublished: number;
      }
    >();

    const fieldAcc = new Map<
      string,
      {
        totalChecked: number;
        exactMatches: number;
        mismatches: number;
        missingInPublished: number;
      }
    >();

    const getCatAcc = (cat: string) => {
      let entry = categoryAcc.get(cat);
      if (!entry) {
        entry = { totalChecked: 0, exactMatches: 0, mismatches: 0, missingInPublished: 0 };
        categoryAcc.set(cat, entry);
      }
      return entry;
    };

    const getFieldAcc = (field: string) => {
      let entry = fieldAcc.get(field);
      if (!entry) {
        entry = { totalChecked: 0, exactMatches: 0, mismatches: 0, missingInPublished: 0 };
        fieldAcc.set(field, entry);
      }
      return entry;
    };

    const mismatches: EvalMismatchDetail[] = [];
    let venuesMatchedCount = 0;
    let venuesMissingCount = 0;

    // 5. Evaluate Each Golden Venue
    for (const golden of filteredGoldenVenues) {
      const publishedVenue = matchVenue(golden, publishedState.venues);

      if (!publishedVenue) {
        venuesMissingCount++;

        // Venue itself is missing
        mismatches.push({
          venueId: golden.id,
          venueName: golden.name,
          zoneId: golden.zone_id,
          entityType: 'venue',
          identifier: golden.name,
          field: 'venue',
          goldenValue: golden.name,
          publishedValue: null,
          reason: 'missing_in_published',
        });

        // Record tax profile missing
        recordMetric(getFieldAcc('tax_profile'), 'missing');

        // Record all operating hours missing
        for (const h of golden.hours ?? []) {
          recordMetric(getFieldAcc('hours'), 'missing');
        }

        // Record all menu items missing
        for (const m of golden.menu) {
          const cat = m.category.toLowerCase();
          recordMetric(getCatAcc(cat), 'missing');
          if (SPIRIT_CATEGORIES.has(cat)) {
            recordMetric(getCatAcc('spirits'), 'missing');
            recordMetric(getCatAcc('whisky/spirits'), 'missing');
          }
          if (cat === 'cocktail') recordMetric(getCatAcc('cocktails'), 'missing');
          if (cat === 'mocktail') recordMetric(getCatAcc('mocktails'), 'missing');
          recordMetric(getCatAcc('overall'), 'missing');

          recordMetric(getFieldAcc('price_inr'), 'missing');
          recordMetric(getFieldAcc('serving'), 'missing');
          recordMetric(getFieldAcc('volume_ml'), 'missing');

          mismatches.push({
            venueId: golden.id,
            venueName: golden.name,
            zoneId: golden.zone_id,
            entityType: 'menu_item',
            identifier: m.name,
            field: 'price_inr',
            category: cat,
            goldenValue: m.price_inr,
            publishedValue: null,
            reason: 'missing_in_published',
          });
        }
        continue;
      }

      venuesMatchedCount++;

      // Evaluate Tax Profile
      const taxFieldAcc = getFieldAcc('tax_profile');
      if (publishedVenue.tax_profile === golden.tax_profile) {
        recordMetric(taxFieldAcc, 'match');
      } else {
        recordMetric(taxFieldAcc, 'mismatch');
        mismatches.push({
          venueId: publishedVenue.id,
          venueName: golden.name,
          zoneId: golden.zone_id,
          entityType: 'tax_profile',
          identifier: 'tax_profile',
          field: 'tax_profile',
          goldenValue: golden.tax_profile,
          publishedValue: publishedVenue.tax_profile,
          reason: 'mismatch',
        });
      }

      // Evaluate Operating Hours
      const publishedHours = publishedState.hoursByVenueId.get(publishedVenue.id) ?? [];
      const hoursFieldAcc = getFieldAcc('hours');

      for (const goldenHour of golden.hours ?? []) {
        const pubHour = publishedHours.find((h) => h.dow === goldenHour.dow);
        if (!pubHour) {
          recordMetric(hoursFieldAcc, 'missing');
          mismatches.push({
            venueId: publishedVenue.id,
            venueName: golden.name,
            zoneId: golden.zone_id,
            entityType: 'hours',
            identifier: `dow_${goldenHour.dow}`,
            field: 'hours',
            goldenValue: { open_min: goldenHour.open_min, close_min: goldenHour.close_min },
            publishedValue: null,
            reason: 'missing_in_published',
          });
        } else if (
          pubHour.open_min === goldenHour.open_min &&
          pubHour.close_min === goldenHour.close_min
        ) {
          recordMetric(hoursFieldAcc, 'match');
        } else {
          recordMetric(hoursFieldAcc, 'mismatch');
          mismatches.push({
            venueId: publishedVenue.id,
            venueName: golden.name,
            zoneId: golden.zone_id,
            entityType: 'hours',
            identifier: `dow_${goldenHour.dow}`,
            field: 'hours',
            goldenValue: { open_min: goldenHour.open_min, close_min: goldenHour.close_min },
            publishedValue: { open_min: pubHour.open_min, close_min: pubHour.close_min },
            reason: 'mismatch',
          });
        }
      }

      // Evaluate Menu Items
      const publishedMenuItems = publishedState.menuItemsByVenueId.get(publishedVenue.id) ?? [];

      for (const goldenItem of golden.menu) {
        const cat = goldenItem.category.toLowerCase();
        const catAcc = getCatAcc(cat);
        const overallCatAcc = getCatAcc('overall');

        const isSpirit = SPIRIT_CATEGORIES.has(cat);
        const spiritsAcc = isSpirit ? getCatAcc('spirits') : null;
        const whiskySpiritsAcc = isSpirit ? getCatAcc('whisky/spirits') : null;
        const cocktailsAcc = cat === 'cocktail' ? getCatAcc('cocktails') : null;
        const mocktailsAcc = cat === 'mocktail' ? getCatAcc('mocktails') : null;

        const priceFieldAcc = getFieldAcc('price_inr');
        const servingFieldAcc = getFieldAcc('serving');
        const volumeFieldAcc = getFieldAcc('volume_ml');

        const matchedItem = matchMenuItem(goldenItem, publishedMenuItems);

        if (!matchedItem) {
          recordMetric(catAcc, 'missing');
          recordMetric(overallCatAcc, 'missing');
          if (spiritsAcc) recordMetric(spiritsAcc, 'missing');
          if (whiskySpiritsAcc) recordMetric(whiskySpiritsAcc, 'missing');
          if (cocktailsAcc) recordMetric(cocktailsAcc, 'missing');
          if (mocktailsAcc) recordMetric(mocktailsAcc, 'missing');

          recordMetric(priceFieldAcc, 'missing');
          recordMetric(servingFieldAcc, 'missing');
          recordMetric(volumeFieldAcc, 'missing');

          mismatches.push({
            venueId: publishedVenue.id,
            venueName: golden.name,
            zoneId: golden.zone_id,
            entityType: 'menu_item',
            identifier: goldenItem.name,
            field: 'price_inr',
            category: cat,
            goldenValue: goldenItem.price_inr,
            publishedValue: null,
            reason: 'missing_in_published',
          });
          continue;
        }

        // 1. Price evaluation (strict digit-for-digit integer INR)
        const priceDiff = Math.abs(matchedItem.price_inr - goldenItem.price_inr);
        const priceMatches = priceDiff <= toleranceInr;

        if (priceMatches) {
          recordMetric(catAcc, 'match');
          recordMetric(overallCatAcc, 'match');
          if (spiritsAcc) recordMetric(spiritsAcc, 'match');
          if (whiskySpiritsAcc) recordMetric(whiskySpiritsAcc, 'match');
          if (cocktailsAcc) recordMetric(cocktailsAcc, 'match');
          if (mocktailsAcc) recordMetric(mocktailsAcc, 'match');
          recordMetric(priceFieldAcc, 'match');
        } else {
          recordMetric(catAcc, 'mismatch');
          recordMetric(overallCatAcc, 'mismatch');
          if (spiritsAcc) recordMetric(spiritsAcc, 'mismatch');
          if (whiskySpiritsAcc) recordMetric(whiskySpiritsAcc, 'mismatch');
          if (cocktailsAcc) recordMetric(cocktailsAcc, 'mismatch');
          if (mocktailsAcc) recordMetric(mocktailsAcc, 'mismatch');
          recordMetric(priceFieldAcc, 'mismatch');

          mismatches.push({
            venueId: publishedVenue.id,
            venueName: golden.name,
            zoneId: golden.zone_id,
            entityType: 'menu_item',
            identifier: goldenItem.name,
            field: 'price_inr',
            category: cat,
            goldenValue: goldenItem.price_inr,
            publishedValue: matchedItem.price_inr,
            reason: 'mismatch',
          });
        }

        // 2. Serving evaluation
        const normalizeServing = (s: string | null) => {
          if (!s) return null;
          const clean = s.toLowerCase().trim();
          if (clean === 'pitcher') return 'jug';
          return clean;
        };
        const gServing = normalizeServing(goldenItem.serving);
        const pServing = normalizeServing(matchedItem.serving);
        if (gServing === pServing) {
          recordMetric(servingFieldAcc, 'match');
        } else {
          recordMetric(servingFieldAcc, 'mismatch');
          mismatches.push({
            venueId: publishedVenue.id,
            venueName: golden.name,
            zoneId: golden.zone_id,
            entityType: 'menu_item',
            identifier: goldenItem.name,
            field: 'serving',
            category: cat,
            goldenValue: goldenItem.serving ?? null,
            publishedValue: matchedItem.serving ?? null,
            reason: 'mismatch',
          });
        }

        // 3. Volume evaluation
        const gVol = goldenItem.volume_ml ?? null;
        const pVol = matchedItem.volume_ml ?? null;
        if (gVol === pVol) {
          recordMetric(volumeFieldAcc, 'match');
        } else {
          recordMetric(volumeFieldAcc, 'mismatch');
          mismatches.push({
            venueId: publishedVenue.id,
            venueName: golden.name,
            zoneId: golden.zone_id,
            entityType: 'menu_item',
            identifier: goldenItem.name,
            field: 'volume_ml',
            category: cat,
            goldenValue: goldenItem.volume_ml ?? null,
            publishedValue: matchedItem.volume_ml ?? null,
            reason: 'mismatch',
          });
        }
      }
    }

    // 6. Compile Metrics Maps into Final Result
    const categoryMetrics: Record<string, EvalCategoryMetrics> = {};
    for (const [cat, acc] of categoryAcc.entries()) {
      categoryMetrics[cat] = {
        category: cat,
        totalChecked: acc.totalChecked,
        exactMatches: acc.exactMatches,
        mismatches: acc.mismatches,
        missingInPublished: acc.missingInPublished,
        accuracyPct: calculatePct(acc.exactMatches, acc.totalChecked),
      };
    }

    const fieldMetrics: Record<string, EvalFieldMetrics> = {};
    for (const [fName, acc] of fieldAcc.entries()) {
      fieldMetrics[fName] = {
        fieldName: fName,
        totalChecked: acc.totalChecked,
        exactMatches: acc.exactMatches,
        mismatches: acc.mismatches,
        missingInPublished: acc.missingInPublished,
        accuracyPct: calculatePct(acc.exactMatches, acc.totalChecked),
      };
    }

    const overallCat = categoryMetrics['overall'] ?? {
      category: 'overall',
      totalChecked: 0,
      exactMatches: 0,
      mismatches: 0,
      missingInPublished: 0,
      accuracyPct: 100.0,
    };

    const priceAccuracyPct = overallCat.accuracyPct;
    const gatePassed = priceAccuracyPct >= gateThresholdPct;

    // Overall field accuracy (sum of all checked fields)
    let totalFieldsChecked = 0;
    let totalFieldsMatches = 0;
    for (const f of Object.values(fieldMetrics)) {
      totalFieldsChecked += f.totalChecked;
      totalFieldsMatches += f.exactMatches;
    }
    const overallAccuracyPct = calculatePct(totalFieldsMatches, totalFieldsChecked);

    // 7. Format Clean Summary
    const summary = generateSummaryText({
      runId,
      evaluatedAt,
      dbPath: rawDbPath,
      goldenPath,
      targetZones,
      venuesEvaluatedCount: filteredGoldenVenues.length,
      venuesMatchedCount,
      venuesMissingCount,
      gateThresholdPct,
      gatePassed,
      priceAccuracyPct,
      overallAccuracyPct,
      categoryMetrics,
      fieldMetrics,
      mismatches,
    });

    const report: EvalReport = {
      runId,
      evaluatedAt,
      dbPath: rawDbPath,
      goldenPath,
      targetZones,
      venuesEvaluatedCount: filteredGoldenVenues.length,
      venuesMatchedCount,
      venuesMissingCount,
      gateThresholdPct,
      gatePassed,
      priceAccuracyPct,
      overallAccuracyPct,
      categoryMetrics,
      fieldMetrics,
      mismatches,
      summary,
    };

    // 8. Output Report File if Requested
    if (options.reportOutputPath) {
      const outPath = path.resolve(process.cwd(), options.reportOutputPath);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      if (outPath.endsWith('.json')) {
        fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf8');
      } else {
        fs.writeFileSync(outPath, summary, 'utf8');
      }
    }

    return {
      success: true,
      gatePassed,
      report,
    };
  } finally {
    if (shouldCloseDb && db) {
      try {
        db.close();
      } catch {
        // Ignored
      }
    }
  }
}

/**
 * Formats a clean tabular summary of accuracy evaluation metrics.
 */
export function generateSummaryText(report: Omit<EvalReport, 'summary'>): string {
  const lines: string[] = [];
  lines.push('================================================================================');
  lines.push('               PEGASUS PIPELINE ACCURACY EVALUATION REPORT                     ');
  lines.push('================================================================================');
  lines.push(`Run ID:                 ${report.runId}`);
  lines.push(`Evaluated At:           ${report.evaluatedAt}`);
  lines.push(`Database:               ${report.dbPath}`);
  lines.push(`Golden Benchmark:       ${report.goldenPath}`);
  lines.push(`Pilot Target Zones:     ${report.targetZones.join(', ')}`);
  lines.push(`Venues Evaluated:       ${report.venuesEvaluatedCount} (Matched: ${report.venuesMatchedCount}, Missing: ${report.venuesMissingCount})`);
  lines.push('--------------------------------------------------------------------------------');

  const gateStatus = report.gatePassed ? 'PASSED (OK)' : 'FAILED';
  lines.push(`LAUNCH QUALITY GATE:    ${gateStatus}`);
  lines.push(`Gate Threshold:         >= ${report.gateThresholdPct.toFixed(1)}% exact match`);
  lines.push(`Published Price Match:  ${report.priceAccuracyPct.toFixed(2)}%`);
  lines.push(`Overall Field Match:    ${report.overallAccuracyPct.toFixed(2)}%`);
  lines.push('--------------------------------------------------------------------------------');

  // Category Table
  lines.push('PRICE ACCURACY BY CATEGORY:');
  lines.push('Category             Checked  Matches  Mismatches  Missing   Accuracy %');
  lines.push('-------------------  -------  -------  ----------  -------  -----------');

  const priorityOrder = [
    'beer',
    'whisky',
    'spirits',
    'whisky/spirits',
    'wine',
    'cocktail',
    'mocktail',
    'food',
    'overall',
  ];

  const sortedCats = Object.keys(report.categoryMetrics).sort((a, b) => {
    const idxA = priorityOrder.indexOf(a);
    const idxB = priorityOrder.indexOf(b);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.localeCompare(b);
  });

  for (const cat of sortedCats) {
    const m = report.categoryMetrics[cat];
    const catStr = cat.padEnd(19);
    const checkedStr = String(m.totalChecked).padStart(7);
    const matchesStr = String(m.exactMatches).padStart(7);
    const mismatchesStr = String(m.mismatches).padStart(10);
    const missingStr = String(m.missingInPublished).padStart(7);
    const pctStr = `${m.accuracyPct.toFixed(2)}%`.padStart(11);
    lines.push(`${catStr}  ${checkedStr}  ${matchesStr}  ${mismatchesStr}  ${missingStr}  ${pctStr}`);
  }

  lines.push('--------------------------------------------------------------------------------');

  // Field Breakdown Table
  lines.push('FIELD-LEVEL ACCURACY BREAKDOWN:');
  lines.push('Field Name           Checked  Matches  Mismatches  Missing   Accuracy %');
  lines.push('-------------------  -------  -------  ----------  -------  -----------');

  for (const [fName, m] of Object.entries(report.fieldMetrics)) {
    const fStr = fName.padEnd(19);
    const checkedStr = String(m.totalChecked).padStart(7);
    const matchesStr = String(m.exactMatches).padStart(7);
    const mismatchesStr = String(m.mismatches).padStart(10);
    const missingStr = String(m.missingInPublished).padStart(7);
    const pctStr = `${m.accuracyPct.toFixed(2)}%`.padStart(11);
    lines.push(`${fStr}  ${checkedStr}  ${matchesStr}  ${mismatchesStr}  ${missingStr}  ${pctStr}`);
  }

  lines.push('--------------------------------------------------------------------------------');

  // Mismatches sample
  if (report.mismatches.length > 0) {
    lines.push(`DISCREPANCIES DETECTED (${report.mismatches.length} total):`);
    const sample = report.mismatches.slice(0, 10);
    for (const d of sample) {
      lines.push(`- [${d.reason}] [${d.zoneId}] ${d.venueName} > ${d.identifier} (${d.field})`);
      lines.push(`    Golden:    ${JSON.stringify(d.goldenValue)}`);
      lines.push(`    Published: ${JSON.stringify(d.publishedValue)}`);
    }
    if (report.mismatches.length > 10) {
      lines.push(`  ... and ${report.mismatches.length - 10} more discrepancies.`);
    }
  } else {
    lines.push('ZERO DISCREPANCIES: All evaluated fields match golden benchmarks digit-for-digit!');
  }

  lines.push('================================================================================');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Standalone CLI Execution Entry Point
// ---------------------------------------------------------------------------
if (
  process.argv[1] &&
  (process.argv[1].endsWith('eval.ts') || process.argv.some((a) => a.includes('eval.ts')))
) {
  const args = process.argv.slice(2);
  const dbArg = args.find((a) => a.startsWith('--db='));
  const dbPath = dbArg ? dbArg.replace('--db=', '') : undefined;

  const goldenArg = args.find((a) => a.startsWith('--golden='));
  const goldenPath = goldenArg ? goldenArg.replace('--golden=', '') : undefined;

  const gateArg = args.find((a) => a.startsWith('--gate='));
  const gateThresholdPct = gateArg
    ? parseFloat(gateArg.replace('--gate=', ''))
    : DEFAULT_GATE_THRESHOLD_PCT;

  const reportArg = args.find((a) => a.startsWith('--report='));
  const reportOutputPath = reportArg ? reportArg.replace('--report=', '') : undefined;

  const tolArg = args.find((a) => a.startsWith('--tolerance='));
  const toleranceInr = tolArg ? parseInt(tolArg.replace('--tolerance=', ''), 10) : 0;

  console.log('Running accuracy evaluation benchmark against golden set...');
  try {
    const result = runEvalStage({
      dbPath,
      goldenPath,
      gateThresholdPct,
      reportOutputPath,
      toleranceInr,
    });

    console.log(result.report.summary);

    if (!result.gatePassed) {
      console.error(
        `\n[ERROR] Pipeline accuracy (${result.report.priceAccuracyPct}%) did not meet launch gate (>= ${gateThresholdPct}%).`,
      );
      process.exit(1);
    } else {
      console.log(
        `\n[SUCCESS] Pipeline accuracy (${result.report.priceAccuracyPct}%) satisfies launch quality gate (>= ${gateThresholdPct}%).`,
      );
    }
  } catch (err) {
    console.error('Accuracy Evaluation failed:', err);
    process.exit(1);
  }
}
