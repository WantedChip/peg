/**
 * scripts/seed-local-d1.ts
 *
 * Local Cloudflare D1 Database Seeding Utility for Peg
 *
 * Reads fixture datasets (`fixtures/zones.json`, `fixtures/venues.json`, `src/app/map/zones.geojson`),
 * generates Cloudflare D1 / SQLite compatible SQL INSERT statements, writes them to `database/seed_local.sql`,
 * and optionally applies them to the local Cloudflare D1 instance via Wrangler CLI.
 *
 * Adheres strictly to:
 * - Rule G1: Zero fabricated data, explicit nulls for missing values.
 * - Rule G5: Only fake fixtures in fixtures/, database artifacts gitignored.
 * - Rule G8: Integer INR currency, local Asia/Kolkata minutes from 00:00, ISO 8601 UTC timestamps.
 * - Rule G11: Local operations ONLY, zero remote Cloudflare modifications.
 * - Cloudflare D1 limits: Statements well under 100 KB, no transaction control (BEGIN / COMMIT).
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

import type {
  Zone,
  Venue,
  DryDayItem,
} from '../src/core/types';

import rawZones from '../fixtures/zones.json';
import rawVenues from '../fixtures/venues.json';
import {
  getMockDryDaysResponse,
  FIXTURE_DATA_VERSION,
  FIXTURE_BUILT_AT,
} from '../fixtures';

export interface SeedOptions {
  zones?: Zone[];
  venues?: Venue[];
  dryDays?: DryDayItem[];
  meta?: Record<string, string | number>;
  polygonMap?: Map<string, object>;
  geoJsonPath?: string;
}

export interface SeedExecutionResult {
  success: boolean;
  output: string;
  exitCode: number;
}

/**
 * Escapes single quotes for standard SQL literals.
 */
export function escapeSqlString(value: string): string {
  return value.replace(/'/g, "''");
}

/**
 * Formats a JavaScript value into a valid SQLite / D1 literal.
 */
export function formatSqlValue(value: unknown): string {
  if (value === null || value === undefined) {
    return 'NULL';
  }
  if (typeof value === 'boolean') {
    return value ? '1' : '0';
  }
  if (typeof value === 'number') {
    if (Number.isNaN(value) || !Number.isFinite(value)) {
      return 'NULL';
    }
    return String(value);
  }
  if (typeof value === 'string') {
    return `'${escapeSqlString(value)}'`;
  }
  if (typeof value === 'object') {
    return `'${escapeSqlString(JSON.stringify(value))}'`;
  }
  return `'${escapeSqlString(String(value))}'`;
}

/**
 * Loads zone polygon geometries from zones.geojson into a Map keyed by zone ID.
 */
export function loadPolygonMap(geoJsonPath?: string): Map<string, object> {
  const resolved = geoJsonPath
    ? path.resolve(geoJsonPath)
    : path.resolve(process.cwd(), 'src/app/map/zones.geojson');
  const polygonMap = new Map<string, object>();
  try {
    if (fs.existsSync(resolved)) {
      const raw = fs.readFileSync(resolved, 'utf-8');
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.features)) {
        for (const feature of parsed.features) {
          if (feature?.properties?.id && feature.geometry) {
            polygonMap.set(feature.properties.id, feature.geometry);
          }
        }
      }
    }
  } catch (err) {
    console.warn('Warning: Could not load zones.geojson for polygon data:', err);
  }
  return polygonMap;
}

/**
 * Generates SQL statements populating the `zones` table.
 */
export function generateZoneStatements(
  zones: Zone[] = rawZones as Zone[],
  polygonsMap?: Map<string, object>
): string[] {
  const polyMap = polygonsMap ?? loadPolygonMap();
  return zones.map((z) => {
    const polygon = polyMap.get(z.id);
    const polygonJson = polygon ? JSON.stringify(polygon) : null;
    return (
      `INSERT OR IGNORE INTO zones (id, name, grp, center_lat, center_lng, polygon_geojson, status) VALUES (` +
      `${formatSqlValue(z.id)}, ` +
      `${formatSqlValue(z.name)}, ` +
      `${formatSqlValue(z.grp)}, ` +
      `${formatSqlValue(z.center_lat)}, ` +
      `${formatSqlValue(z.center_lng)}, ` +
      `${formatSqlValue(polygonJson)}, ` +
      `${formatSqlValue(z.status ?? 'live')}` +
      `);`
    );
  });
}

/**
 * Generates SQL statements populating the `tags` table with unique tags from venues.
 * Enforces tag ID uniqueness and unique tag labels (name column).
 */
export function generateTagStatements(venues: Venue[] = rawVenues as Venue[]): string[] {
  const tagMap = new Map<string, { id: string; label: string; kind?: string }>();
  for (const v of venues) {
    for (const t of v.tags ?? []) {
      if (!tagMap.has(t.id)) {
        tagMap.set(t.id, t);
      }
    }
  }

  const statements: string[] = [];
  for (const tag of tagMap.values()) {
    statements.push(
      `INSERT OR IGNORE INTO tags (id, name, category) VALUES (` +
      `${formatSqlValue(tag.id)}, ` +
      `${formatSqlValue(tag.label)}, ` +
      `${formatSqlValue(tag.kind ?? 'feature')}` +
      `);`
    );
  }
  return statements;
}

/**
 * Generates SQL statements populating the `venues` table.
 */
export function generateVenueStatements(venues: Venue[] = rawVenues as Venue[]): string[] {
  return venues.map((v) => {
    const priceBand = v.price_band !== null && v.price_band !== undefined ? String(v.price_band) : null;
    return (
      `INSERT OR IGNORE INTO venues (id, zone_id, type, name, lat, lng, address, osm_type, osm_id, website, instagram, price_band, cost_for_two_inr, tax_profile, status) VALUES (` +
      `${formatSqlValue(v.id)}, ` +
      `${formatSqlValue(v.zone_id)}, ` +
      `${formatSqlValue(v.type)}, ` +
      `${formatSqlValue(v.name)}, ` +
      `${formatSqlValue(v.lat)}, ` +
      `${formatSqlValue(v.lng)}, ` +
      `${formatSqlValue(v.address ?? null)}, ` +
      `${formatSqlValue(v.osm_type ?? null)}, ` +
      `${formatSqlValue(v.osm_id ?? null)}, ` +
      `${formatSqlValue(v.website ?? null)}, ` +
      `${formatSqlValue(v.instagram ?? null)}, ` +
      `${formatSqlValue(priceBand)}, ` +
      `${formatSqlValue(v.cost_for_two_inr ?? null)}, ` +
      `${formatSqlValue(v.tax_profile ?? null)}, ` +
      `${formatSqlValue(v.status ?? 'active')}` +
      `);`
    );
  });
}

/**
 * Generates SQL statements populating the `venue_tags` junction table.
 */
export function generateVenueTagStatements(venues: Venue[] = rawVenues as Venue[]): string[] {
  const statements: string[] = [];
  for (const v of venues) {
    for (const t of v.tags ?? []) {
      statements.push(
        `INSERT OR IGNORE INTO venue_tags (venue_id, tag_id) VALUES (` +
        `${formatSqlValue(v.id)}, ` +
        `${formatSqlValue(t.id)}` +
        `);`
      );
    }
  }
  return statements;
}

/**
 * Generates SQL statements populating the `venue_hours` table.
 */
export function generateVenueHourStatements(venues: Venue[] = rawVenues as Venue[]): string[] {
  const statements: string[] = [];
  for (const v of venues) {
    (v.hours ?? []).forEach((block, idx) => {
      const id = `${v.id}_h_${block.dow}_${idx}`;
      statements.push(
        `INSERT OR IGNORE INTO venue_hours (id, venue_id, dow, open_min, close_min, source_type, source_ref, status, verified_at) VALUES (` +
        `${formatSqlValue(id)}, ` +
        `${formatSqlValue(v.id)}, ` +
        `${formatSqlValue(block.dow)}, ` +
        `${formatSqlValue(block.open_min)}, ` +
        `${formatSqlValue(block.close_min)}, ` +
        `${formatSqlValue(block.source_type ?? 'mock_fixture')}, ` +
        `${formatSqlValue(block.source_ref ?? null)}, ` +
        `${formatSqlValue(block.status ?? 'active')}, ` +
        `${formatSqlValue(block.verified_at ?? null)}` +
        `);`
      );
    });
  }
  return statements;
}

/**
 * Generates SQL statements populating the `menu_items` table.
 */
export function generateMenuItemStatements(venues: Venue[] = rawVenues as Venue[]): string[] {
  const statements: string[] = [];
  for (const v of venues) {
    for (const item of v.menu ?? []) {
      const inclTax = item.price_includes_tax ? 1 : 0;
      const isSig = item.is_signature ? 1 : 0;
      statements.push(
        `INSERT OR IGNORE INTO menu_items (id, venue_id, category, name, brand, serving, volume_ml, price_inr, price_includes_tax, is_signature, source_type, source_ref, status, confidence, verified_at, verified_by, run_id) VALUES (` +
        `${formatSqlValue(item.id)}, ` +
        `${formatSqlValue(v.id)}, ` +
        `${formatSqlValue(item.category)}, ` +
        `${formatSqlValue(item.name)}, ` +
        `${formatSqlValue(item.brand ?? null)}, ` +
        `${formatSqlValue(item.serving ?? null)}, ` +
        `${formatSqlValue(item.volume_ml ?? null)}, ` +
        `${formatSqlValue(item.price_inr)}, ` +
        `${formatSqlValue(inclTax)}, ` +
        `${formatSqlValue(isSig)}, ` +
        `${formatSqlValue(item.source_type ?? 'mock_fixture')}, ` +
        `${formatSqlValue(item.source_ref ?? null)}, ` +
        `${formatSqlValue(item.status ?? 'active')}, ` +
        `${formatSqlValue(item.confidence ?? 1.0)}, ` +
        `${formatSqlValue(item.verified_at ?? null)}, ` +
        `${formatSqlValue(item.verified_by ?? null)}, ` +
        `NULL` +
        `);`
      );
    }
  }
  return statements;
}

/**
 * Generates SQL statements populating the `happy_hours` table.
 */
export function generateHappyHourStatements(venues: Venue[] = rawVenues as Venue[]): string[] {
  const statements: string[] = [];
  for (const v of venues) {
    for (const hh of v.happy_hours ?? []) {
      statements.push(
        `INSERT OR IGNORE INTO happy_hours (id, venue_id, dow_mask, start_min, end_min, rule_type, applies_category, rule_json, summary, source_type, source_ref, status, verified_at) VALUES (` +
        `${formatSqlValue(hh.id)}, ` +
        `${formatSqlValue(v.id)}, ` +
        `${formatSqlValue(hh.dow_mask)}, ` +
        `${formatSqlValue(hh.start_min)}, ` +
        `${formatSqlValue(hh.end_min)}, ` +
        `${formatSqlValue(hh.rule_type)}, ` +
        `${formatSqlValue(hh.applies_category ?? null)}, ` +
        `${formatSqlValue(hh.rule_json ?? null)}, ` +
        `${formatSqlValue(hh.summary ?? null)}, ` +
        `${formatSqlValue(hh.source_type ?? 'mock_fixture')}, ` +
        `${formatSqlValue(hh.source_ref ?? null)}, ` +
        `${formatSqlValue(hh.status ?? 'active')}, ` +
        `${formatSqlValue(hh.verified_at ?? null)}` +
        `);`
      );
    }
  }
  return statements;
}

/**
 * Generates SQL statements populating the `dry_days` table.
 */
export function generateDryDayStatements(
  dryDays: DryDayItem[] = getMockDryDaysResponse().dryDays
): string[] {
  return dryDays.map((d) => (
    `INSERT OR IGNORE INTO dry_days (date, scope, note, source_url) VALUES (` +
    `${formatSqlValue(d.date)}, ` +
    `${formatSqlValue(d.scope)}, ` +
    `${formatSqlValue(d.note)}, ` +
    `${formatSqlValue(d.sourceUrl ?? null)}` +
    `);`
  ));
}

/**
 * Generates SQL statements populating the `meta` configuration table.
 */
export function generateMetaStatements(
  meta?: Record<string, string | number>,
  zonesCount: number = (rawZones as Zone[]).length,
  venuesCount: number = (rawVenues as Venue[]).length
): string[] {
  const metaRecords: Record<string, string | number> = meta ?? {
    data_version: FIXTURE_DATA_VERSION,
    built_at: FIXTURE_BUILT_AT,
    zones_count: zonesCount,
    venues_count: venuesCount,
    sha: 'local-dev-seed',
  };

  return Object.entries(metaRecords).map(([k, v]) => (
    `INSERT OR REPLACE INTO meta (key, value) VALUES (` +
    `${formatSqlValue(k)}, ` +
    `${formatSqlValue(String(v))}` +
    `);`
  ));
}

/**
 * Compiles all seed SQL statements in topological foreign-key order.
 */
export function generateAllSeedStatements(options?: SeedOptions): string[] {
  const zones = options?.zones ?? (rawZones as Zone[]);
  const venues = options?.venues ?? (rawVenues as Venue[]);
  const dryDays = options?.dryDays ?? getMockDryDaysResponse().dryDays;
  const polyMap = options?.polygonMap ?? loadPolygonMap(options?.geoJsonPath);

  return [
    ...generateZoneStatements(zones, polyMap),
    ...generateTagStatements(venues),
    ...generateVenueStatements(venues),
    ...generateVenueTagStatements(venues),
    ...generateVenueHourStatements(venues),
    ...generateMenuItemStatements(venues),
    ...generateHappyHourStatements(venues),
    ...generateDryDayStatements(dryDays),
    ...generateMetaStatements(options?.meta, zones.length, venues.length),
  ];
}

/**
 * Generates a clean, valid SQL seed script string omitting transaction control statements.
 */
export function generateSeedSql(options?: SeedOptions): string {
  const zones = options?.zones ?? (rawZones as Zone[]);
  const venues = options?.venues ?? (rawVenues as Venue[]);
  const dryDays = options?.dryDays ?? getMockDryDaysResponse().dryDays;
  const polyMap = options?.polygonMap ?? loadPolygonMap(options?.geoJsonPath);

  const lines: string[] = [
    '-- Peg Local D1 Database Seed Script',
    `-- Generated at: ${new Date().toISOString()}`,
    '-- NOTE: No transaction control statements per Cloudflare D1 requirements.',
    '',
    '-- 1. zones',
    ...generateZoneStatements(zones, polyMap),
    '',
    '-- 2. tags',
    ...generateTagStatements(venues),
    '',
    '-- 3. venues',
    ...generateVenueStatements(venues),
    '',
    '-- 4. venue_tags',
    ...generateVenueTagStatements(venues),
    '',
    '-- 5. venue_hours',
    ...generateVenueHourStatements(venues),
    '',
    '-- 6. menu_items',
    ...generateMenuItemStatements(venues),
    '',
    '-- 7. happy_hours',
    ...generateHappyHourStatements(venues),
    '',
    '-- 8. dry_days',
    ...generateDryDayStatements(dryDays),
    '',
    '-- 9. meta',
    ...generateMetaStatements(options?.meta, zones.length, venues.length),
    '',
  ];

  return lines.join('\n');
}

/**
 * Writes the generated seed SQL script to a file on disk.
 */
export function writeSeedSqlFile(
  filePath: string = path.resolve(process.cwd(), 'database/seed_local.sql'),
  options?: SeedOptions
): { filePath: string; byteCount: number; statementCount: number } {
  const sql = generateSeedSql(options);
  const statements = generateAllSeedStatements(options);
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(filePath, sql, 'utf-8');
  return {
    filePath,
    byteCount: Buffer.byteLength(sql, 'utf-8'),
    statementCount: statements.length,
  };
}

/**
 * Executes a generated SQL seed file against local Cloudflare D1 using Wrangler CLI.
 */
export function executeLocalD1Seed(
  sqlFilePath: string = path.resolve(process.cwd(), 'database/seed_local.sql')
): SeedExecutionResult {
  const cwd = process.cwd();
  const isWindows = process.platform === 'win32';
  const command = isWindows ? 'npx.cmd' : 'npx';
  const args = ['wrangler', 'd1', 'execute', 'peg', '--local', `--file=${sqlFilePath}`, '--yes'];

  const proc = spawnSync(command, args, {
    cwd,
    shell: true,
    encoding: 'utf-8',
    env: process.env,
  });

  return {
    success: proc.status === 0,
    output: (proc.stdout || '') + (proc.stderr || ''),
    exitCode: proc.status ?? 1,
  };
}

/**
 * Detects whether this file was executed directly from the command line.
 */
function isDirectExecution(): boolean {
  if (process.env.VITEST) {
    return false;
  }
  if (typeof process === 'undefined' || !process.argv || process.argv.length < 2) {
    return false;
  }
  const isViteNode = process.argv.some((arg: string) => arg.toLowerCase().includes('vite-node'));
  const isSelf = process.argv.some((arg: string) => arg.toLowerCase().includes('seed-local-d1'));
  return isViteNode || isSelf;
}

/**
 * CLI execution entry point
 */
export function runCli(): void {
  const args = process.argv.slice(2);
  const shouldExecute = args.includes('--execute');
  const fileArgIdx = args.indexOf('--file');
  const targetFile =
    fileArgIdx !== -1 && args[fileArgIdx + 1]
      ? path.resolve(args[fileArgIdx + 1])
      : path.resolve(process.cwd(), 'database/seed_local.sql');

  const { filePath, byteCount, statementCount } = writeSeedSqlFile(targetFile);
  console.log(`[seed-local-d1] Generated ${statementCount} SQL statements (${byteCount} bytes) -> ${filePath}`);

  if (shouldExecute) {
    console.log(`[seed-local-d1] Applying seed to local D1 instance...`);
    const result = executeLocalD1Seed(filePath);
    if (!result.success) {
      console.error(`[seed-local-d1] Failed to execute seed in local D1:\n${result.output}`);
      process.exit(result.exitCode);
    }
    console.log(`[seed-local-d1] Local D1 seeded successfully.`);
  }
}

if (isDirectExecution()) {
  runCli();
}
