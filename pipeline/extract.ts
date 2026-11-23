/**
 * pipeline/extract.ts
 *
 * Stage S1: Candidate Field Extraction Runner (Agent A)
 *
 * Extracts menu items, prices (integer INR, no rounding, explicit null if missing),
 * opening hours, happy hours, and tax hints from official venue channels (primary sources).
 *
 * Adheres strictly to:
 * - Rule G1: Never Fabricate Data (unverified fields remain explicit null).
 * - Rule G2: Provenance on all data (stored with exact evidence snippets & timestamps).
 * - Rule G5: Data Isolation (Raw captures in dataset/raw/venue_official/, work in dataset/work/).
 * - Rule G8: Currency is integer INR (whole rupees), times in Asia/Kolkata minutes.
 * - Roadmap §7.2: Stage S1 outputs candidate facts to dataset/work/s1_candidates.json.
 * - Roadmap §7.3: Strict JSON extraction contract.
 */

import fs from 'node:fs';
import path from 'node:path';
import type {
  DraftVenue,
  CandidateField,
  VenueExtractionCandidate,
  ExtractOptions,
  ExtractionResult,
  ExtractionStats,
} from './types';
import {
  venueExtractionCandidateSchema,
} from './types';
import {
  extractMenuItemFromLine,
  extractOperatingHoursFromText,
  extractHappyHoursFromText,
  extractTaxHintsFromText,
} from './utils/extractor';
import { generateUlid } from './utils/ulid';

export const PRIMARY_SOURCE_TYPE = 'venue_official';

/**
 * Raw cached capture representation on disk.
 */
export interface RawOfficialCapture {
  venue_id: string;
  venue_ref: string;
  venue_name: string;
  source_type: string;
  source_ref: string;
  captured_at: string;
  content: string;
}

/**
 * Sleeps for specified milliseconds for rate limiting.
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Resolves the primary authoritative source URL or reference for a draft venue.
 */
export function resolvePrimarySourceRef(venue: DraftVenue): string {
  if (venue.website && venue.website.trim().length > 0) {
    return venue.website.trim();
  }
  if (venue.instagram && venue.instagram.trim().length > 0) {
    const handle = venue.instagram.replace(/^@/, '').trim();
    return handle.startsWith('http')
      ? handle
      : `https://instagram.com/${handle}`;
  }
  return `https://peg.internal/official/${venue.id}`;
}

/**
 * Loads cached raw primary capture from disk if present.
 */
export function getCachedOfficialData(
  cacheDir: string,
  venueId: string,
  dateStr: string,
): RawOfficialCapture | null {
  // Check today's date directory first
  const todayFile = path.join(cacheDir, dateStr, `${venueId}.json`);
  if (fs.existsSync(todayFile)) {
    try {
      return JSON.parse(fs.readFileSync(todayFile, 'utf8')) as RawOfficialCapture;
    } catch {
      return null;
    }
  }

  // Fallback: check most recent date directory in cacheDir
  if (fs.existsSync(cacheDir)) {
    const dateDirs = fs
      .readdirSync(cacheDir)
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort()
      .reverse();

    for (const d of dateDirs) {
      const file = path.join(cacheDir, d, `${venueId}.json`);
      if (fs.existsSync(file)) {
        try {
          return JSON.parse(fs.readFileSync(file, 'utf8')) as RawOfficialCapture;
        } catch {
          continue;
        }
      }
    }
  }

  return null;
}

/**
 * Saves raw primary capture to disk under dataset/raw/venue_official/<YYYY-MM-DD>/<venue_id>.json.
 */
export function saveCachedOfficialData(
  cacheDir: string,
  venueId: string,
  dateStr: string,
  data: RawOfficialCapture,
): void {
  const dateDir = path.join(cacheDir, dateStr);
  fs.mkdirSync(dateDir, { recursive: true });
  const file = path.join(dateDir, `${venueId}.json`);
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

/**
 * Fetches raw content from primary source using HTTP or custom fetcher.
 */
export async function fetchPrimarySourceContent(
  sourceRef: string,
  fetchFn: typeof fetch = fetch,
): Promise<string | null> {
  if (!sourceRef.startsWith('http://') && !sourceRef.startsWith('https://')) {
    return null;
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    const response = await fetchFn(sourceRef, {
      method: 'GET',
      headers: {
        'User-Agent':
          'PegPipeline/1.0 (+https://github.com/WantedChip/peg; primary-extraction)',
        Accept: 'text/html,application/json,text/plain',
      },
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      return null;
    }

    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const json = await response.json();
      return JSON.stringify(json, null, 2);
    }

    return await response.text();
  } catch {
    return null;
  }
}

/**
 * Extracts candidate fields from raw capture content for a single venue.
 */
export function extractFieldsFromContent(
  content: string,
  venue: DraftVenue,
  sourceRef: string,
  capturedAt: string,
): { fields: CandidateField[]; unknowns: string[] } {
  const fields: CandidateField[] = [];
  const unknowns: string[] = [];

  const ctx = {
    sourceRef,
    sourceType: PRIMARY_SOURCE_TYPE,
    capturedAt,
    defaultConfidence: 0.95,
  };

  // 1. Operating Hours Extraction
  const hoursField = extractOperatingHoursFromText(content, ctx);
  if (hoursField) {
    fields.push(hoursField);
  } else {
    unknowns.push('hours');
  }

  // 2. Happy Hours Extraction
  const hhField = extractHappyHoursFromText(content, ctx);
  if (hhField) {
    fields.push(hhField);
  } else {
    unknowns.push('happy_hours');
  }

  // 3. Tax Hints Extraction
  const taxField = extractTaxHintsFromText(content, ctx);
  if (taxField) {
    fields.push(taxField);
  } else {
    unknowns.push('tax_profile');
  }

  // 4. Menu Items Extraction
  const lines = content.split('\n');
  let menuItemCount = 0;

  for (const line of lines) {
    const itemField = extractMenuItemFromLine(line, ctx);
    if (itemField) {
      fields.push(itemField);
      menuItemCount++;
    }
  }

  if (menuItemCount === 0) {
    unknowns.push('menu_item');
  }

  return { fields, unknowns };
}

/**
 * Main Stage S1 Extraction Runner.
 */
export async function runExtractStage(
  options: ExtractOptions = {},
): Promise<ExtractionResult> {
  const startedAt = new Date().toISOString();
  const runId = generateUlid();

  const workOutputDir =
    options.workOutputDir ?? path.resolve(process.cwd(), 'dataset/work');
  const rawCacheDir =
    options.rawCacheDir ??
    path.resolve(process.cwd(), 'dataset/raw/venue_official');
  const seedFilePath =
    options.seedFilePath ?? path.join(workOutputDir, 's0_seed.json');
  const forceRefresh = options.forceRefresh ?? false;
  const rateLimitMs = options.rateLimitMs ?? 0;
  const fetchFn = options.fetcher ?? fetch;

  // Ensure target directories exist
  fs.mkdirSync(rawCacheDir, { recursive: true });
  fs.mkdirSync(workOutputDir, { recursive: true });

  // Load draft venues
  let venues: DraftVenue[] = [];
  if (options.venues && options.venues.length > 0) {
    venues = options.venues;
  } else if (fs.existsSync(seedFilePath)) {
    const rawSeed = fs.readFileSync(seedFilePath, 'utf8');
    venues = JSON.parse(rawSeed) as DraftVenue[];
  } else {
    throw new Error(
      `Seed file not found at ${seedFilePath}. Run Stage S0 (npm run pipeline:seed) first or provide venues.`,
    );
  }

  const currentDateStr = startedAt.slice(0, 10);
  const candidates: VenueExtractionCandidate[] = [];

  let menuItemsTotal = 0;
  let hoursTotal = 0;
  let happyHoursTotal = 0;
  let taxHintsTotal = 0;
  let unknownsTotal = 0;

  for (let i = 0; i < venues.length; i++) {
    const venue = venues[i];

    if (i > 0 && rateLimitMs > 0) {
      await sleep(rateLimitMs);
    }

    const sourceRef = resolvePrimarySourceRef(venue);

    // 1. Check disk raw cache first
    let rawCapture: RawOfficialCapture | null = null;
    if (!forceRefresh) {
      rawCapture = getCachedOfficialData(rawCacheDir, venue.id, currentDateStr);
    }

    // 2. Fetch if not cached
    if (!rawCapture) {
      const fetchedContent = await fetchPrimarySourceContent(sourceRef, fetchFn);
      const content = fetchedContent ?? '';

      rawCapture = {
        venue_id: venue.id,
        venue_ref: `osm:${venue.osm_type || 'node'}/${venue.osm_id || venue.id}`,
        venue_name: venue.name,
        source_type: PRIMARY_SOURCE_TYPE,
        source_ref: sourceRef,
        captured_at: new Date().toISOString(),
        content,
      };

      saveCachedOfficialData(rawCacheDir, venue.id, currentDateStr, rawCapture);
    }

    // 3. Extract candidate fields from raw capture
    const { fields, unknowns } = extractFieldsFromContent(
      rawCapture.content,
      venue,
      sourceRef,
      rawCapture.captured_at,
    );

    // Update stats counters
    for (const f of fields) {
      if (f.field === 'menu_item') menuItemsTotal++;
      else if (f.field === 'hours') hoursTotal++;
      else if (f.field === 'happy_hours') happyHoursTotal++;
      else if (f.field === 'tax_profile') taxHintsTotal++;
    }
    unknownsTotal += unknowns.length;

    // 4. Construct candidate envelope conforming to Roadmap §7.3
    const candidate: VenueExtractionCandidate = {
      venue_ref: rawCapture.venue_ref,
      venue_id: venue.id,
      venue_name: venue.name,
      fields,
      unknowns,
    };

    // Strict runtime schema validation
    venueExtractionCandidateSchema.parse(candidate);

    candidates.push(candidate);
  }

  // 5. Save output to dataset/work/s1_candidates.json
  const outputFilePath = path.join(workOutputDir, 's1_candidates.json');
  fs.writeFileSync(outputFilePath, JSON.stringify(candidates, null, 2), 'utf8');

  const completedAt = new Date().toISOString();

  const stats: ExtractionStats = {
    runId,
    stage: 'S1',
    startedAt,
    completedAt,
    venuesProcessed: venues.length,
    fieldsExtracted: candidates.reduce((sum, c) => sum + c.fields.length, 0),
    menuItemsCount: menuItemsTotal,
    hoursCount: hoursTotal,
    happyHoursCount: happyHoursTotal,
    taxHintsCount: taxHintsTotal,
    costForTwoCount: 0,
    unknownsCount: unknownsTotal,
  };

  return {
    success: true,
    candidates,
    stats,
    outputFilePath,
  };
}

// ---------------------------------------------------------------------------
// Standalone CLI Execution Entry Point
// ---------------------------------------------------------------------------
if (process.argv[1] && process.argv[1].endsWith('extract.ts')) {
  const args = process.argv.slice(2);
  const forceRefresh = args.includes('--refresh');
  const seedArg = args.find((a) => a.startsWith('--seed='));
  const seedFilePath = seedArg ? seedArg.replace('--seed=', '') : undefined;
  const outArg = args.find((a) => a.startsWith('--out='));
  const workOutputDir = outArg ? outArg.replace('--out=', '') : undefined;

  runExtractStage({
    forceRefresh,
    seedFilePath,
    workOutputDir,
  })
    .then((result) => {
      console.log('Stage S1 Extraction Successful!');
      console.log(`- Run ID: ${result.stats.runId}`);
      console.log(`- Venues Processed: ${result.stats.venuesProcessed}`);
      console.log(`- Fields Extracted: ${result.stats.fieldsExtracted}`);
      console.log(`- Menu Items: ${result.stats.menuItemsCount}`);
      console.log(`- Hours Blocks: ${result.stats.hoursCount}`);
      console.log(`- Happy Hours: ${result.stats.happyHoursCount}`);
      console.log(`- Tax Hints: ${result.stats.taxHintsCount}`);
      console.log(`- Unknowns: ${result.stats.unknownsCount}`);
      console.log(`- Output File: ${result.outputFilePath}`);
    })
    .catch((err) => {
      console.error('Stage S1 Extraction Failed:', err);
      process.exit(1);
    });
}
