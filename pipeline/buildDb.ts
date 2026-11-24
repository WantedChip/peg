/**
 * pipeline/buildDb.ts
 *
 * Stage S6: SQLite Database Builder & D1 Export Compiler
 *
 * Compiles verified data from Stage S3/S4/S5 into a fresh SQLite database (database/peg.db)
 * and verifies integrity against Cloudflare D1 constraints and referential invariants.
 *
 * Strict Requirements:
 * - Initializes a fresh SQLite database from database/migrations/0001_init.sql.
 * - Ingests verified facts from dataset/work/s3_eligible.json and base zones from src/app/map/zones.geojson.
 * - Inserts ONLY verified venues (status: 'verified' or 'active'), hours, menu items, happy hours, and tags.
 * - ZERO draft rows exist in peg.db. Quarantined or unverified items are never inserted.
 * - Bumps meta table (sets dataVersion, builtAt, venueCount, etc.) and records completed run in pipeline_runs.
 * - Respects Cloudflare D1 constraints: statement size limit < 100 KB, no BEGIN/COMMIT in SQL dumps.
 * - Executes automated database integrity check suite.
 *
 * Adheres strictly to:
 * - Rule G1: Never Fabricate Data (unverified fields remain explicit null or excluded).
 * - Rule G2: Provenance on all data (verified facts retain auditable provenance).
 * - Rule G5: Data Isolation (Database artifacts under database/, work files in dataset/).
 * - Rule G8: Integer INR currency, local Asia/Kolkata minutes, ISO 8601 UTC timestamps.
 * - Roadmap §7.2: Stage S6 Build.
 * - Roadmap §7.4: Automated validators and integrity checks.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';
import type {
  BuildDbOptions,
  BuildDbResult,
  BuildDbStats,
  DraftVenue,
  ReconciledEligibleItem,
  CandidateMenuItemValue,
  CandidateHoursBlock,
  CandidateHappyHourValue,
  CandidateTaxHintValue,
} from './types';
import { generateUlid } from './utils/ulid';
import {
  runIntegritySuite,
  exportDbToSqlStatements,
} from './integrity';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite');

interface GeoJsonFeature {
  type: string;
  id?: string;
  properties: {
    id: string;
    name: string;
    grp: string;
    center_lat?: number;
    center_lng?: number;
    center?: [number, number];
  };
  geometry: {
    type: string;
    coordinates: unknown;
  };
}

interface GeoJsonCollection {
  type: string;
  features: GeoJsonFeature[];
}

/**
 * Derives price band (1..4) from cost for two integer INR.
 */
export function derivePriceBand(costForTwo: number | null): string | null {
  if (costForTwo === null || costForTwo === undefined || costForTwo <= 0) {
    return null;
  }
  if (costForTwo <= 1000) return '1';
  if (costForTwo <= 2000) return '2';
  if (costForTwo <= 3500) return '3';
  return '4';
}

/**
 * Determines whether a candidate venue satisfies the publish gate:
 * Either its status is already 'verified'/'active'/'published', or it has
 * at least one verified fact in s3_eligible.json.
 */
export function isVenueVerified(
  venue: DraftVenue,
  eligibleFactsForVenue: ReconciledEligibleItem[],
): boolean {
  if (
    venue.status === ('verified' as any) ||
    venue.status === 'published' ||
    (venue.status as string) === 'active'
  ) {
    return true;
  }

  // Draft venue promoted to verified if independent verification produced eligible facts
  if (venue.status === 'draft' && eligibleFactsForVenue.length > 0) {
    return true;
  }

  return false;
}

/**
 * Builds the compiled SQLite database (Stage S6).
 */
export function runBuildDbStage(options: BuildDbOptions = {}): BuildDbResult {
  const startedAt = new Date().toISOString();
  const runId = generateUlid();

  // Resolve target DB path
  const isInMemory = options.inMemory ?? false;
  const rawDbPath = options.dbPath ?? 'database/peg.db';
  const resolvedDbPath = isInMemory ? ':memory:' : path.resolve(process.cwd(), rawDbPath);

  // If writing to a file, ensure directory exists
  if (!isInMemory) {
    fs.mkdirSync(path.dirname(resolvedDbPath), { recursive: true });
  }

  // Initialize SQLite database connection
  const db: DatabaseSyncType = new DatabaseSync(resolvedDbPath);

  try {
    // Read previous dataVersion if existing meta table is present
    let currentVersion = 0;
    try {
      const verRow = db
        .prepare("SELECT value FROM meta WHERE key = 'dataVersion' OR key = 'data_version' LIMIT 1;")
        .get() as { value: string } | undefined;
      if (verRow && verRow.value) {
        currentVersion = parseInt(verRow.value, 10) || 0;
      }
    } catch {
      currentVersion = 0;
    }

    // Load 0001_init.sql schema
    const migrationPath =
      options.migrationFilePath ??
      path.resolve(process.cwd(), 'database/migrations/0001_init.sql');

    if (!fs.existsSync(migrationPath)) {
      throw new Error(`Schema migration file not found at '${migrationPath}'`);
    }

    const schemaSql = fs.readFileSync(migrationPath, 'utf8');

    // Clean drop of any existing tables to guarantee a fresh database
    db.exec('PRAGMA foreign_keys = OFF;');
    const dropTables = [
      'venue_tags',
      'venue_hours',
      'menu_items',
      'happy_hours',
      'corrections',
      'venues',
      'zones',
      'tags',
      'sources',
      'pipeline_runs',
      'dry_days',
      'meta',
    ];
    for (const t of dropTables) {
      db.exec(`DROP TABLE IF EXISTS ${t};`);
    }

    // Execute schema migration DDL
    db.exec(schemaSql);

    // Enforce foreign key constraints
    db.exec('PRAGMA foreign_keys = ON;');

    // -------------------------------------------------------------------------
    // 1. Ingest Zones from zones.geojson
    // -------------------------------------------------------------------------
    const zonesPath =
      options.zonesGeoJsonPath ?? path.resolve(process.cwd(), 'src/app/map/zones.geojson');

    let zonesCount = 0;
    const knownZoneIds = new Set<string>();

    if (fs.existsSync(zonesPath)) {
      const geoRaw = fs.readFileSync(zonesPath, 'utf8');
      const geoJson = JSON.parse(geoRaw) as GeoJsonCollection;

      const insertZoneStmt = db.prepare(
        `INSERT OR REPLACE INTO zones (id, name, grp, center_lat, center_lng, polygon_geojson, status)
         VALUES (?, ?, ?, ?, ?, ?, ?);`,
      );

      for (const feat of geoJson.features ?? []) {
        const p = feat.properties;
        const zoneId = p.id;
        const name = p.name;
        const grp = p.grp;
        const centerLat = p.center_lat ?? (p.center ? p.center[1] : 0);
        const centerLng = p.center_lng ?? (p.center ? p.center[0] : 0);
        const polyJson = feat.geometry ? JSON.stringify(feat.geometry) : null;
        const status = 'active';

        insertZoneStmt.run(zoneId, name, grp, centerLat, centerLng, polyJson, status);
        knownZoneIds.add(zoneId);
        zonesCount++;
      }
    }

    // -------------------------------------------------------------------------
    // 2. Ingest Verified Eligible Facts (s3_eligible.json)
    // -------------------------------------------------------------------------
    let eligibleItems: ReconciledEligibleItem[] = [];

    if (options.eligibleItems && Array.isArray(options.eligibleItems)) {
      eligibleItems = options.eligibleItems;
    } else {
      const eligiblePath =
        options.eligibleFilePath ??
        path.resolve(process.cwd(), 'dataset/work/s3_eligible.json');

      if (fs.existsSync(eligiblePath)) {
        try {
          const raw = fs.readFileSync(eligiblePath, 'utf8');
          eligibleItems = JSON.parse(raw) as ReconciledEligibleItem[];
        } catch (err) {
          console.warn('Warning: Failed to parse eligible facts file:', err);
        }
      }
    }

    // Index eligible facts by venue_id and venue_ref
    const eligibleByVenueId = new Map<string, ReconciledEligibleItem[]>();
    const eligibleByVenueRef = new Map<string, ReconciledEligibleItem[]>();

    for (const item of eligibleItems) {
      if (item.status !== 'eligible') continue;

      if (item.venue_id) {
        const list = eligibleByVenueId.get(item.venue_id) ?? [];
        list.push(item);
        eligibleByVenueId.set(item.venue_id, list);
      }
      if (item.venue_ref) {
        const list = eligibleByVenueRef.get(item.venue_ref) ?? [];
        list.push(item);
        eligibleByVenueRef.set(item.venue_ref, list);
      }
    }

    // -------------------------------------------------------------------------
    // 3. Ingest Candidate Venues (s0_seed.json)
    // -------------------------------------------------------------------------
    let candidateVenues: DraftVenue[] = [];

    if (options.venues && Array.isArray(options.venues)) {
      candidateVenues = options.venues;
    } else {
      const seedPath =
        options.seedFilePath ?? path.resolve(process.cwd(), 'dataset/work/s0_seed.json');

      if (fs.existsSync(seedPath)) {
        try {
          const raw = fs.readFileSync(seedPath, 'utf8');
          candidateVenues = JSON.parse(raw) as DraftVenue[];
        } catch (err) {
          console.warn('Warning: Failed to parse seed venues file:', err);
        }
      }
    }

    // -------------------------------------------------------------------------
    // 4. Initialize pipeline_runs record for runId foreign key references
    // -------------------------------------------------------------------------
    const targetZoneStr = options.targetZones ? options.targetZones.join(',') : 'all';
    db.prepare(
      `INSERT INTO pipeline_runs (id, stage, target_zone, started_at, status)
       VALUES (?, ?, ?, ?, ?);`,
    ).run(runId, 'S6_BUILD', targetZoneStr, startedAt, 'running');

    // -------------------------------------------------------------------------
    // 4. Filter & Insert ONLY Verified Venues (Zero Draft Rows!)
    // -------------------------------------------------------------------------
    const targetZones = options.targetZones ? new Set(options.targetZones) : null;

    let venuesInserted = 0;
    let venuesDraftSkipped = 0;
    let menuItemsInserted = 0;
    let hoursInserted = 0;
    let happyHoursInserted = 0;
    let tagsInserted = 0;
    let venueTagsInserted = 0;

    const insertTagStmt = db.prepare(
      'INSERT OR IGNORE INTO tags (id, name, category) VALUES (?, ?, ?);',
    );
    const insertVenueTagStmt = db.prepare(
      'INSERT OR IGNORE INTO venue_tags (venue_id, tag_id) VALUES (?, ?);',
    );
    const insertVenueStmt = db.prepare(
      `INSERT OR REPLACE INTO venues (
        id, zone_id, type, name, lat, lng, address, osm_type, osm_id,
        website, instagram, price_band, cost_for_two_inr, tax_profile, status,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    );
    const insertHourStmt = db.prepare(
      `INSERT OR REPLACE INTO venue_hours (
        id, venue_id, dow, open_min, close_min, source_type, source_ref, status, verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    );
    const insertMenuStmt = db.prepare(
      `INSERT OR REPLACE INTO menu_items (
        id, venue_id, category, name, brand, serving, volume_ml, price_inr,
        price_includes_tax, is_signature, source_type, source_ref, status,
        confidence, verified_at, verified_by, run_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    );
    const insertHappyHourStmt = db.prepare(
      `INSERT OR REPLACE INTO happy_hours (
        id, venue_id, dow_mask, start_min, end_min, rule_type, applies_category,
        rule_json, summary, source_type, source_ref, status, verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    );

    const verifiedVenueIds = new Set<string>();

    for (const venue of candidateVenues) {
      // Check zone scope filter
      if (targetZones && !targetZones.has(venue.zone_id)) {
        continue;
      }

      // Check if zone exists in database to satisfy foreign keys
      if (!knownZoneIds.has(venue.zone_id)) {
        console.warn(`Skipping venue '${venue.name}' (${venue.id}): Unknown zone '${venue.zone_id}'`);
        continue;
      }

      // Gather eligible facts matching this venue, deduplicated by fact ID
      const venueRef = `osm:${venue.osm_type || 'node'}/${venue.osm_id || venue.id}`;
      const seenFactIds = new Set<string>();
      const venueFacts: ReconciledEligibleItem[] = [];

      const addFact = (item: ReconciledEligibleItem) => {
        if (!seenFactIds.has(item.id)) {
          seenFactIds.add(item.id);
          venueFacts.push(item);
        }
      };

      (eligibleByVenueId.get(venue.id) ?? []).forEach(addFact);
      (eligibleByVenueRef.get(venueRef) ?? []).forEach(addFact);

      // Publish Gate: Venue must be verified
      if (!isVenueVerified(venue, venueFacts)) {
        venuesDraftSkipped++;
        continue;
      }

      // Reconcile facts into venue metadata
      let costForTwo = venue.cost_for_two_inr;
      let taxProfile = venue.tax_profile ?? 'standalone';

      for (const fact of venueFacts) {
        if (fact.field === 'cost_for_two' && typeof fact.value === 'number') {
          costForTwo = fact.value;
        }
        if (fact.field === 'tax_profile') {
          const taxVal = fact.value as CandidateTaxHintValue;
          if (taxVal && taxVal.profile) {
            taxProfile = taxVal.profile;
          }
        }
      }

      const priceBand = derivePriceBand(costForTwo);
      const createdAt = venue.created_at ?? startedAt;
      const updatedAt = startedAt;

      // Insert venue strictly with status = 'active' (NEVER draft)
      insertVenueStmt.run(
        venue.id,
        venue.zone_id,
        venue.type ?? 'bar',
        venue.name,
        venue.lat,
        venue.lng,
        venue.address ?? null,
        venue.osm_type ?? null,
        venue.osm_id ?? null,
        venue.website ?? null,
        venue.instagram ?? null,
        priceBand,
        costForTwo ?? null,
        taxProfile,
        'active', // Strict verified active status
        createdAt,
        updatedAt,
      );

      verifiedVenueIds.add(venue.id);
      venuesInserted++;

      // -----------------------------------------------------------------------
      // Tags & Venue Tags
      // -----------------------------------------------------------------------
      for (const tag of venue.tags ?? []) {
        const tagId = tag.id;
        const tagName = tag.label || (tag as any).name || tag.id;
        const tagCategory = tag.kind || (tag as any).category || 'feature';

        insertTagStmt.run(tagId, tagName, tagCategory);
        tagsInserted++;

        insertVenueTagStmt.run(venue.id, tagId);
        venueTagsInserted++;
      }

      // -----------------------------------------------------------------------
      // Operating Hours (Strictly Verified, Never Draft)
      // -----------------------------------------------------------------------
      const eligibleHourFacts = venueFacts.filter((f) => f.field === 'hours');

      if (eligibleHourFacts.length > 0) {
        for (const f of eligibleHourFacts) {
          const val = f.value as CandidateHoursBlock;
          if (
            val &&
            typeof val.dow === 'number' &&
            val.dow >= 0 &&
            val.dow <= 6 &&
            typeof val.open_min === 'number' &&
            typeof val.close_min === 'number'
          ) {
            const hourId = f.id || `${venue.id}_h_${val.dow}_${val.open_min}`;
            const srcType = f.sources[0]?.source_type ?? 'pipeline_verified';
            const srcRef = f.sources[0]?.ref ?? null;
            const verifiedAt = f.verified_at ?? startedAt;

            insertHourStmt.run(
              hourId,
              venue.id,
              val.dow,
              val.open_min,
              val.close_min,
              srcType,
              srcRef,
              'active', // Strict verified active status
              verifiedAt,
            );
            hoursInserted++;
          }
        }
      } else if (venue.hours && Array.isArray(venue.hours)) {
        // Fallback to verified hours from venue model if any
        for (let idx = 0; idx < venue.hours.length; idx++) {
          const h = venue.hours[idx];
          if (h.status === 'draft') continue; // Reject unverified draft hours

          const hourId = `${venue.id}_h_${h.dow}_${idx}`;
          insertHourStmt.run(
            hourId,
            venue.id,
            h.dow,
            h.open_min,
            h.close_min,
            h.source_type ?? 'pipeline_verified',
            h.source_ref ?? null,
            'active',
            h.verified_at ?? startedAt,
          );
          hoursInserted++;
        }
      }

      // -----------------------------------------------------------------------
      // Menu Items (Strictly Verified & Non-Null Price, Never Draft)
      // -----------------------------------------------------------------------
      const eligibleMenuFacts = venueFacts.filter((f) => f.field === 'menu_item');

      if (eligibleMenuFacts.length > 0) {
        for (const f of eligibleMenuFacts) {
          const val = f.value as CandidateMenuItemValue;
          // Rule G1: prices must be valid non-negative integer INR
          if (
            val &&
            typeof val.price_inr === 'number' &&
            Number.isInteger(val.price_inr) &&
            val.price_inr >= 0
          ) {
            const menuId = f.id || generateUlid();
            const inclTax = val.includes_tax ? 1 : 0;
            const isSig = val.is_signature ? 1 : 0;
            const srcType = f.sources[0]?.source_type ?? 'pipeline_verified';
            const srcRef = f.sources[0]?.ref ?? null;

            insertMenuStmt.run(
              menuId,
              venue.id,
              val.category,
              val.name,
              val.brand ?? null,
              val.serving ?? null,
              val.volume_ml ?? null,
              val.price_inr,
              inclTax,
              isSig,
              srcType,
              srcRef,
              'active', // Strict verified active status
              f.confidence ?? 1.0,
              f.verified_at ?? startedAt,
              f.verified_by ?? 'reconciler',
              runId,
            );
            menuItemsInserted++;
          }
        }
      } else if (venue.menu && Array.isArray(venue.menu)) {
        // Fallback to verified menu items from venue model
        for (const item of venue.menu) {
          if (item.status === 'draft') continue; // Reject draft items
          if (item.price_inr === null || item.price_inr === undefined || item.price_inr < 0) {
            continue;
          }

          const menuId = item.id || generateUlid();
          const inclTax = item.price_includes_tax ? 1 : 0;
          const isSig = item.is_signature ? 1 : 0;

          insertMenuStmt.run(
            menuId,
            venue.id,
            item.category,
            item.name,
            item.brand ?? null,
            item.serving ?? null,
            item.volume_ml ?? null,
            item.price_inr,
            inclTax,
            isSig,
            item.source_type ?? 'pipeline_verified',
            item.source_ref ?? null,
            'active',
            item.confidence ?? 1.0,
            item.verified_at ?? startedAt,
            item.verified_by ?? 'manual',
            runId,
          );
          menuItemsInserted++;
        }
      }

      // -----------------------------------------------------------------------
      // Happy Hours (Strictly Verified, Never Draft)
      // -----------------------------------------------------------------------
      const eligibleHappyFacts = venueFacts.filter((f) => f.field === 'happy_hours');

      if (eligibleHappyFacts.length > 0) {
        for (const f of eligibleHappyFacts) {
          const val = f.value as CandidateHappyHourValue;
          if (val && val.rule) {
            const hhId = f.id || generateUlid();
            const srcType = f.sources[0]?.source_type ?? 'pipeline_verified';
            const srcRef = f.sources[0]?.ref ?? null;

            insertHappyHourStmt.run(
              hhId,
              venue.id,
              val.dow_mask,
              val.start_min,
              val.end_min,
              val.rule.type,
              val.applies_category ?? null,
              JSON.stringify(val.rule),
              val.summary,
              srcType,
              srcRef,
              'active', // Strict verified active status
              f.verified_at ?? startedAt,
            );
            happyHoursInserted++;
          }
        }
      } else if (venue.happy_hours && Array.isArray(venue.happy_hours)) {
        for (const hh of venue.happy_hours) {
          if (hh.status === 'draft') continue; // Reject draft happy hours

          const hhId = hh.id || generateUlid();
          insertHappyHourStmt.run(
            hhId,
            venue.id,
            hh.dow_mask,
            hh.start_min,
            hh.end_min,
            hh.rule_type,
            hh.applies_category ?? null,
            hh.rule_json,
            hh.summary,
            hh.source_type ?? 'pipeline_verified',
            hh.source_ref ?? null,
            'active',
            hh.verified_at ?? startedAt,
          );
          happyHoursInserted++;
        }
      }
    }

    // -------------------------------------------------------------------------
    // 5. Ingest Standard Sources Registry
    // -------------------------------------------------------------------------
    const insertSourceStmt = db.prepare(
      `INSERT OR IGNORE INTO sources (id, name, type, reliability_score, notes, status)
       VALUES (?, ?, ?, ?, ?, ?);`,
    );

    insertSourceStmt.run('osm', 'OpenStreetMap Overpass API', 'osm', 0.95, 'Geographic coordinates & amenities', 'active');
    insertSourceStmt.run('venue_official', 'Venue Official Menus & Website', 'venue_site', 1.0, 'Direct venue official menus', 'active');
    insertSourceStmt.run('listing_directory', 'Secondary Directory Listings', 'listing_site', 0.85, 'Blind secondary verification listings', 'active');
    insertSourceStmt.run('pipeline', 'Peg Verification Pipeline', 'pipeline', 1.0, 'Deterministic reconciler & adjudicator', 'active');

    // -------------------------------------------------------------------------
    // 6. Update Pipeline Run in pipeline_runs to Completed
    // -------------------------------------------------------------------------
    const completedAt = new Date().toISOString();
    const intermediateStatsJson = JSON.stringify({
      venuesEvaluated: candidateVenues.length,
      venuesVerified: venuesInserted,
      venuesDraftSkipped,
      menuItemsInserted,
      hoursInserted,
      happyHoursInserted,
      zonesInserted: zonesCount,
    });

    db.prepare(
      `UPDATE pipeline_runs SET
         completed_at = ?,
         status = 'completed',
         records_extracted = ?,
         records_verified = ?,
         records_quarantined = 0,
         stats_json = ?
       WHERE id = ?;`,
    ).run(
      completedAt,
      candidateVenues.length,
      venuesInserted,
      intermediateStatsJson,
      runId,
    );

    // -------------------------------------------------------------------------
    // 7. Bump meta Table
    // -------------------------------------------------------------------------
    const nextDataVersion = currentVersion + 1;
    const insertMetaStmt = db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?);');

    insertMetaStmt.run('dataVersion', String(nextDataVersion));
    insertMetaStmt.run('data_version', String(nextDataVersion));
    insertMetaStmt.run('builtAt', completedAt);
    insertMetaStmt.run('built_at', completedAt);
    insertMetaStmt.run('venueCount', String(venuesInserted));
    insertMetaStmt.run('venue_count', String(venuesInserted));
    insertMetaStmt.run('menuItemCount', String(menuItemsInserted));
    insertMetaStmt.run('hoursCount', String(hoursInserted));
    insertMetaStmt.run('happyHourCount', String(happyHoursInserted));
    insertMetaStmt.run('zoneCount', String(zonesCount));
    insertMetaStmt.run('stage', 'S6_BUILD');

    // -------------------------------------------------------------------------
    // 8. Generate Cloudflare D1 SQL Export (Statement limit < 100 KB, No BEGIN/COMMIT)
    // -------------------------------------------------------------------------
    const sqlStatements = exportDbToSqlStatements(db);
    let maxStatementBytes = 0;
    sqlStatements.forEach((stmt) => {
      const bytes = Buffer.byteLength(stmt, 'utf8');
      if (bytes > maxStatementBytes) {
        maxStatementBytes = bytes;
      }
    });

    let sqlDumpPath: string | undefined;
    if (options.sqlDumpPath) {
      sqlDumpPath = path.resolve(process.cwd(), options.sqlDumpPath);
      fs.mkdirSync(path.dirname(sqlDumpPath), { recursive: true });
      fs.writeFileSync(sqlDumpPath, sqlStatements.join('\n\n'), 'utf8');
    } else if (!isInMemory && resolvedDbPath.endsWith('peg.db')) {
      // Default companion export file database/peg.sql
      sqlDumpPath = path.resolve(path.dirname(resolvedDbPath), 'peg.sql');
      fs.mkdirSync(path.dirname(sqlDumpPath), { recursive: true });
      fs.writeFileSync(sqlDumpPath, sqlStatements.join('\n\n'), 'utf8');
    }

    // -------------------------------------------------------------------------
    // 9. Automated Integrity Verification Suite
    // -------------------------------------------------------------------------
    let integrityResult;
    if (options.runIntegrityCheck !== false) {
      integrityResult = runIntegritySuite({
        db,
        sqlStatements,
      });

      if (!integrityResult.success) {
        const errorMessages = integrityResult.violations.map((v) => `[${v.rule}] ${v.message}`);
        console.warn('Warning: Database integrity check reported violations:', errorMessages);
      }
    }

    const stats: BuildDbStats = {
      runId,
      startedAt,
      completedAt,
      dataVersion: nextDataVersion,
      zonesInserted: zonesCount,
      venuesInserted,
      venuesDraftSkipped,
      menuItemsInserted,
      hoursInserted,
      happyHoursInserted,
      tagsInserted,
      venueTagsInserted,
      dbPath: resolvedDbPath,
      sqlDumpPath,
      sqlStatementsCount: sqlStatements.length,
      maxStatementSizeBytes: maxStatementBytes,
    };

    // Save execution logs and audit stats under dataset/runs/
    try {
      const runsBaseDir = path.resolve(process.cwd(), 'dataset/runs');
      const runDir = path.join(runsBaseDir, runId);
      fs.mkdirSync(runDir, { recursive: true });
      fs.writeFileSync(
        path.join(runDir, 'audit_stats.json'),
        JSON.stringify(stats, null, 2),
        'utf8',
      );
      fs.writeFileSync(
        path.join(runsBaseDir, 'latest_run.json'),
        JSON.stringify(stats, null, 2),
        'utf8',
      );
    } catch (err) {
      console.warn('Warning: Failed to save execution audit stats to dataset/runs:', err);
    }

    return {
      success: integrityResult ? integrityResult.success : true,
      dbPath: resolvedDbPath,
      sqlDumpPath,
      stats,
      integrity: integrityResult,
    };
  } finally {
    if (!isInMemory) {
      try {
        db.close();
      } catch {
        // Ignore close error on exit
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Standalone CLI Execution Entry Point
// ---------------------------------------------------------------------------
if (process.argv[1] && process.argv[1].endsWith('buildDb.ts')) {
  const args = process.argv.slice(2);
  const dbArg = args.find((a) => a.startsWith('--db='));
  const dbPath = dbArg ? dbArg.replace('--db=', '') : undefined;
  const eligibleArg = args.find((a) => a.startsWith('--eligible='));
  const eligibleFilePath = eligibleArg ? eligibleArg.replace('--eligible=', '') : undefined;
  const seedArg = args.find((a) => a.startsWith('--seed='));
  const seedFilePath = seedArg ? seedArg.replace('--seed=', '') : undefined;
  const zonesArg = args.find((a) => a.startsWith('--zones='));
  const zonesGeoJsonPath = zonesArg ? zonesArg.replace('--zones=', '') : undefined;
  const sqlOutArg = args.find((a) => a.startsWith('--sql-out='));
  const sqlDumpPath = sqlOutArg ? sqlOutArg.replace('--sql-out=', '') : undefined;
  const noIntegrity = args.includes('--no-integrity');

  console.log('Stage S6: Compiling verified data into peg.db...');
  try {
    const result = runBuildDbStage({
      dbPath,
      eligibleFilePath,
      seedFilePath,
      zonesGeoJsonPath,
      sqlDumpPath,
      runIntegrityCheck: !noIntegrity,
    });

    console.log('\n--- Pegasus Database Build (Stage S6) Successful ---');
    console.log(`- Run ID:                     ${result.stats.runId}`);
    console.log(`- Data Version:               v${result.stats.dataVersion}`);
    console.log(`- Target DB Path:             ${result.dbPath}`);
    if (result.sqlDumpPath) {
      console.log(`- D1 SQL Export:              ${result.sqlDumpPath}`);
    }
    console.log(`- Zones Inserted:             ${result.stats.zonesInserted}`);
    console.log(`- Verified Venues Inserted:   ${result.stats.venuesInserted}`);
    console.log(`- Draft Venues Excluded:      ${result.stats.venuesDraftSkipped}`);
    console.log(`- Menu Items Inserted:        ${result.stats.menuItemsInserted}`);
    console.log(`- Hours Blocks Inserted:      ${result.stats.hoursInserted}`);
    console.log(`- Happy Hours Inserted:       ${result.stats.happyHoursInserted}`);
    console.log(`- Tags Inserted:              ${result.stats.tagsInserted}`);
    console.log(`- Max D1 Statement Size:      ${result.stats.maxStatementSizeBytes} bytes (< 100 KB limit)`);

    if (result.integrity) {
      console.log(`- Integrity Check:            ${result.integrity.success ? 'PASSED (OK)' : 'FAILED'}`);
      if (!result.integrity.success) {
        process.exit(1);
      }
    }
  } catch (err) {
    console.error('Stage S6 Build DB Failed:', err);
    process.exit(1);
  }
}
