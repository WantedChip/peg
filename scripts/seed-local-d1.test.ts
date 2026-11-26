import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';

import {
  escapeSqlString,
  formatSqlValue,
  loadPolygonMap,
  generateZoneStatements,
  generateTagStatements,
  generateVenueStatements,
  generateVenueTagStatements,
  generateVenueHourStatements,
  generateMenuItemStatements,
  generateHappyHourStatements,
  generateDryDayStatements,
  generateMetaStatements,
  generateAllSeedStatements,
  generateSeedSql,
  writeSeedSqlFile,
} from './seed-local-d1';

import {
  metaResponseSchema,
  dryDaysResponseSchema,
  indexVenueSchema,
} from '../src/core/schemas';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite');

describe('Local D1 Seeding Utility (scripts/seed-local-d1.ts)', () => {
  const schemaMigrationPath = path.resolve(process.cwd(), 'database/migrations/0001_init.sql');

  describe('escapeSqlString and formatSqlValue', () => {
    it('escapes single quotes correctly for SQLite literals', () => {
      expect(escapeSqlString("O'Malley's")).toBe("O''Malley''s");
      expect(escapeSqlString("Chef's Canapés")).toBe("Chef''s Canapés");
      expect(escapeSqlString('Simple String')).toBe('Simple String');
      expect(escapeSqlString('')).toBe('');
    });

    it('formats null and undefined as SQL NULL literal', () => {
      expect(formatSqlValue(null)).toBe('NULL');
      expect(formatSqlValue(undefined)).toBe('NULL');
    });

    it('formats boolean values as integers 1 or 0', () => {
      expect(formatSqlValue(true)).toBe('1');
      expect(formatSqlValue(false)).toBe('0');
    });

    it('formats finite numbers as numeric strings and invalid numbers as NULL', () => {
      expect(formatSqlValue(123)).toBe('123');
      expect(formatSqlValue(0)).toBe('0');
      expect(formatSqlValue(-45)).toBe('-45');
      expect(formatSqlValue(19.055)).toBe('19.055');
      expect(formatSqlValue(NaN)).toBe('NULL');
      expect(formatSqlValue(Infinity)).toBe('NULL');
    });

    it('formats strings wrapped in single quotes with escaped internal quotes', () => {
      expect(formatSqlValue('Colaba')).toBe("'Colaba'");
      expect(formatSqlValue("Mock Bar's Special")).toBe("'Mock Bar''s Special'");
    });

    it('formats objects and arrays as JSON string literals', () => {
      const obj = { type: 'bogo' };
      expect(formatSqlValue(obj)).toBe("'{\"type\":\"bogo\"}'");
    });
  });

  describe('GeoJSON Polygon Loading', () => {
    it('loads polygon geometries for all 16 coverage zones from zones.geojson', () => {
      const polygonMap = loadPolygonMap();
      expect(polygonMap.size).toBe(16);
      expect(polygonMap.has('bandra')).toBe(true);
      expect(polygonMap.has('colaba')).toBe(true);
      expect(polygonMap.has('lower-parel')).toBe(true);
      const bandraGeometry = polygonMap.get('bandra') as { type: string; coordinates: unknown };
      expect(bandraGeometry?.type).toBe('Polygon');
      expect(Array.isArray(bandraGeometry?.coordinates)).toBe(true);
    });

    it('handles non-existent GeoJSON files gracefully returning an empty map', () => {
      const emptyMap = loadPolygonMap(path.resolve(process.cwd(), 'non_existent_file.geojson'));
      expect(emptyMap.size).toBe(0);
    });
  });

  describe('SQL Statement Generators', () => {
    it('generates 16 zone statements matching MMR coverage zones with polygon GeoJSON', () => {
      const statements = generateZoneStatements();
      expect(statements.length).toBe(16);
      for (const sql of statements) {
        expect(sql).toMatch(/^INSERT OR IGNORE INTO zones /);
        expect(sql).toContain("'live'");
        expect(sql.endsWith(';')).toBe(true);
      }
      const bandraStmt = statements.find((s) => s.includes("'bandra'"));
      expect(bandraStmt).toBeDefined();
      expect(bandraStmt).toContain('Polygon');
    });

    it('generates 37 unique tag statements extracted across venues', () => {
      const statements = generateTagStatements();
      expect(statements.length).toBe(37);
      for (const sql of statements) {
        expect(sql).toMatch(/^INSERT OR IGNORE INTO tags /);
        expect(sql.endsWith(';')).toBe(true);
      }
      expect(statements.some((s) => s.includes("'craft_beer'"))).toBe(true);
      expect(statements.some((s) => s.includes("'pocket_friendly'"))).toBe(true);
    });

    it('generates 25 venue statements with proper price bands, types, and coordinates', () => {
      const statements = generateVenueStatements();
      expect(statements.length).toBe(25);
      for (const sql of statements) {
        expect(sql).toMatch(/^INSERT OR IGNORE INTO venues /);
        expect(sql.endsWith(';')).toBe(true);
      }
      const taproomStmt = statements.find((s) => s.includes('mock_v_bandra_craft_taproom'));
      expect(taproomStmt).toBeDefined();
      expect(taproomStmt).toContain("'bandra'");
      expect(taproomStmt).toContain("'brewery'");
      expect(taproomStmt).toContain("'2'"); // price_band formatted as string
    });

    it('generates 74 venue_tags statements mapping venues to tags', () => {
      const statements = generateVenueTagStatements();
      expect(statements.length).toBe(74);
      for (const sql of statements) {
        expect(sql).toMatch(/^INSERT OR IGNORE INTO venue_tags /);
        expect(sql.endsWith(';')).toBe(true);
      }
    });

    it('generates 162 venue_hours statements with valid day-of-week and minutes boundaries', () => {
      const statements = generateVenueHourStatements();
      expect(statements.length).toBe(162);
      for (const sql of statements) {
        expect(sql).toMatch(/^INSERT OR IGNORE INTO venue_hours /);
        expect(sql.endsWith(';')).toBe(true);
      }
    });

    it('generates 77 menu_items statements with boolean tax and signature flags', () => {
      const statements = generateMenuItemStatements();
      expect(statements.length).toBe(77);
      for (const sql of statements) {
        expect(sql).toMatch(/^INSERT OR IGNORE INTO menu_items /);
        expect(sql.endsWith(';')).toBe(true);
      }
      const itemWithSig = statements.find((s) => s.includes('mock_m_b01_01'));
      expect(itemWithSig).toBeDefined();
      expect(itemWithSig).toContain("'beer'");
    });

    it('generates 22 happy_hours statements preserving valid rule_json strings', () => {
      const statements = generateHappyHourStatements();
      expect(statements.length).toBe(22);
      for (const sql of statements) {
        expect(sql).toMatch(/^INSERT OR IGNORE INTO happy_hours /);
        expect(sql.endsWith(';')).toBe(true);
      }
      const hhBogo = statements.find((s) => s.includes('mock_hh_b01'));
      expect(hhBogo).toBeDefined();
      expect(hhBogo).toContain("'bogo'");
    });

    it('generates 4 dry_days statements for upcoming Maharashtra dry days', () => {
      const statements = generateDryDayStatements();
      expect(statements.length).toBe(4);
      for (const sql of statements) {
        expect(sql).toMatch(/^INSERT OR IGNORE INTO dry_days /);
        expect(sql.endsWith(';')).toBe(true);
      }
      expect(statements.some((s) => s.includes('2026-01-26'))).toBe(true);
      expect(statements.some((s) => s.includes('2026-05-01'))).toBe(true);
      expect(statements.some((s) => s.includes('2026-08-15'))).toBe(true);
      expect(statements.some((s) => s.includes('2026-10-02'))).toBe(true);
    });

    it('generates 5 meta statements populating configuration keys', () => {
      const statements = generateMetaStatements();
      expect(statements.length).toBe(5);
      for (const sql of statements) {
        expect(sql).toMatch(/^INSERT OR REPLACE INTO meta /);
        expect(sql.endsWith(';')).toBe(true);
      }
      expect(statements.some((s) => s.includes("'data_version'") && s.includes("'1'"))).toBe(true);
      expect(statements.some((s) => s.includes("'built_at'"))).toBe(true);
      expect(statements.some((s) => s.includes("'zones_count'") && s.includes("'16'"))).toBe(true);
      expect(statements.some((s) => s.includes("'venues_count'") && s.includes("'25'"))).toBe(true);
      expect(statements.some((s) => s.includes("'sha'") && s.includes("'local-dev-seed'"))).toBe(true);
    });
  });

  describe('Cloudflare D1 Statement Constraints & Formatting', () => {
    it('generates exactly 422 statements in total', () => {
      const allStatements = generateAllSeedStatements();
      expect(allStatements.length).toBe(422);
    });

    it('ensures every single statement is well under Cloudflare D1 limit (100 KB)', () => {
      const allStatements = generateAllSeedStatements();
      for (const stmt of allStatements) {
        const bytes = Buffer.byteLength(stmt, 'utf-8');
        expect(bytes).toBeLessThan(100 * 1024);
        // In practice, individual statements are concise (< 5 KB)
        expect(bytes).toBeLessThan(5000);
      }
    });

    it('strictly omits transaction control statements (BEGIN / COMMIT) for D1 import compatibility', () => {
      const fullSql = generateSeedSql();
      // Strip SQL comment lines
      const executableLines = fullSql
        .split('\n')
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n');

      expect(executableLines).not.toMatch(/\bBEGIN\b/i);
      expect(executableLines).not.toMatch(/\bCOMMIT\b/i);
      expect(executableLines).not.toMatch(/\bROLLBACK\b/i);
    });

    it('organizes statements in proper foreign-key topological order', () => {
      const fullSql = generateSeedSql();
      const zonesPos = fullSql.indexOf('-- 1. zones');
      const tagsPos = fullSql.indexOf('-- 2. tags');
      const venuesPos = fullSql.indexOf('-- 3. venues');
      const venueTagsPos = fullSql.indexOf('-- 4. venue_tags');
      const venueHoursPos = fullSql.indexOf('-- 5. venue_hours');
      const menuItemsPos = fullSql.indexOf('-- 6. menu_items');
      const happyHoursPos = fullSql.indexOf('-- 7. happy_hours');
      const dryDaysPos = fullSql.indexOf('-- 8. dry_days');
      const metaPos = fullSql.indexOf('-- 9. meta');

      expect(zonesPos).toBeLessThan(venuesPos);
      expect(tagsPos).toBeLessThan(venuesPos);
      expect(venuesPos).toBeLessThan(venueTagsPos);
      expect(venuesPos).toBeLessThan(venueHoursPos);
      expect(venuesPos).toBeLessThan(menuItemsPos);
      expect(venuesPos).toBeLessThan(happyHoursPos);
      expect(happyHoursPos).toBeLessThan(dryDaysPos);
      expect(dryDaysPos).toBeLessThan(metaPos);
    });
  });

  describe('Database Execution & In-Memory SQLite Validation', () => {
    let db: DatabaseSyncType;

    beforeEach(() => {
      db = new DatabaseSync(':memory:');
      db.exec('PRAGMA foreign_keys = ON;');
      const migrationSql = fs.readFileSync(schemaMigrationPath, 'utf-8');
      db.exec(migrationSql);
    });

    it('executes all generated seed statements cleanly without any errors', () => {
      const statements = generateAllSeedStatements();
      expect(() => {
        for (const sql of statements) {
          db.exec(sql);
        }
      }).not.toThrow();
    });

    it('populates exact expected record counts across all seeded tables', () => {
      const statements = generateAllSeedStatements();
      for (const sql of statements) {
        db.exec(sql);
      }

      const getCount = (table: string): number => {
        const row = db.prepare(`SELECT count(*) as count FROM ${table}`).get() as { count: number };
        return row.count;
      };

      expect(getCount('zones')).toBe(16);
      expect(getCount('tags')).toBe(37);
      expect(getCount('venues')).toBe(25);
      expect(getCount('venue_tags')).toBe(74);
      expect(getCount('venue_hours')).toBe(162);
      expect(getCount('menu_items')).toBe(77);
      expect(getCount('happy_hours')).toBe(22);
      expect(getCount('dry_days')).toBe(4);
      expect(getCount('meta')).toBe(5);
    });

    it('is completely idempotent when executed multiple consecutive times', () => {
      const statements = generateAllSeedStatements();
      // First run
      for (const sql of statements) {
        db.exec(sql);
      }
      // Second run (must not throw foreign key or unique constraint errors)
      expect(() => {
        for (const sql of statements) {
          db.exec(sql);
        }
      }).not.toThrow();

      const venueCountRow = db.prepare('SELECT count(*) as count FROM venues').get() as { count: number };
      expect(venueCountRow.count).toBe(25);
    });

    it('seeds meta table matching metaResponseSchema contracts', () => {
      const statements = generateAllSeedStatements();
      for (const sql of statements) {
        db.exec(sql);
      }

      const rows = db.prepare('SELECT key, value FROM meta').all() as Array<{ key: string; value: string }>;
      const metaMap = new Map(rows.map((r) => [r.key, r.value]));

      expect(metaMap.get('data_version')).toBe('1');
      expect(metaMap.get('zones_count')).toBe('16');
      expect(metaMap.get('venues_count')).toBe('25');

      const parsedMeta = metaResponseSchema.safeParse({
        dataVersion: parseInt(metaMap.get('data_version')!, 10),
        builtAt: metaMap.get('built_at'),
        zonesCount: parseInt(metaMap.get('zones_count')!, 10),
        venuesCount: parseInt(metaMap.get('venues_count')!, 10),
        sha: metaMap.get('sha'),
      });
      expect(parsedMeta.success).toBe(true);
    });

    it('seeds dry_days table matching dryDaysResponseSchema contracts', () => {
      const statements = generateAllSeedStatements();
      for (const sql of statements) {
        db.exec(sql);
      }

      const rows = db.prepare('SELECT date, scope, note, source_url FROM dry_days ORDER BY date ASC').all() as Array<{
        date: string;
        scope: string;
        note: string;
        source_url: string | null;
      }>;

      const dryDaysPayload = {
        dataVersion: 1,
        dryDays: rows.map((r) => ({
          date: r.date,
          scope: r.scope,
          note: r.note,
          sourceUrl: r.source_url ?? undefined,
        })),
      };

      const parsed = dryDaysResponseSchema.safeParse(dryDaysPayload);
      expect(parsed.success).toBe(true);
      expect(rows.length).toBe(4);
    });

    it('allows query joins for compact venue index matching indexVenueSchema', () => {
      const statements = generateAllSeedStatements();
      for (const sql of statements) {
        db.exec(sql);
      }

      const venueRow = db.prepare(
        "SELECT id, zone_id, type, name, lat, lng, price_band FROM venues WHERE id = 'mock_v_bandra_craft_taproom'"
      ).get() as {
        id: string;
        zone_id: string;
        type: string;
        name: string;
        lat: number;
        lng: number;
        price_band: string;
      };

      expect(venueRow).toBeDefined();

      const hoursRows = db.prepare(
        "SELECT dow, open_min, close_min FROM venue_hours WHERE venue_id = 'mock_v_bandra_craft_taproom' ORDER BY dow ASC"
      ).all() as Array<{ dow: number; open_min: number; close_min: number }>;

      const h: [number, number][][] = [[], [], [], [], [], [], []];
      for (const hr of hoursRows) {
        h[hr.dow].push([hr.open_min, hr.close_min]);
      }

      const tagsRows = db.prepare(
        "SELECT tag_id FROM venue_tags WHERE venue_id = 'mock_v_bandra_craft_taproom'"
      ).all() as Array<{ tag_id: string }>;

      const candidate = {
        id: venueRow.id,
        z: venueRow.zone_id,
        n: venueRow.name,
        t: venueRow.type,
        lat: venueRow.lat,
        lng: venueRow.lng,
        pb: parseInt(venueRow.price_band, 10),
        h,
        hh: true,
        tg: tagsRows.map((r) => r.tag_id),
        vd: '2026-11-20T12:00:00.000Z',
      };

      const parsed = indexVenueSchema.safeParse(candidate);
      expect(parsed.success).toBe(true);
    });
  });

  describe('File Export Utility (writeSeedSqlFile)', () => {
    const tempDir = path.resolve(process.cwd(), 'node_modules/.tmp_test_seed');
    const tempFile = path.join(tempDir, 'test_seed.sql');

    beforeEach(() => {
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    });

    it('writes the compiled SQL seed script to a specified file path', () => {
      const result = writeSeedSqlFile(tempFile);
      expect(result.filePath).toBe(tempFile);
      expect(result.statementCount).toBe(422);
      expect(result.byteCount).toBeGreaterThan(100000);
      expect(fs.existsSync(tempFile)).toBe(true);

      const content = fs.readFileSync(tempFile, 'utf-8');
      expect(content).toContain('-- Peg Local D1 Database Seed Script');
      expect(content).toContain('INSERT OR IGNORE INTO zones');

      // Cleanup
      fs.rmSync(tempDir, { recursive: true, force: true });
    });
  });

  describe('Project Configuration & Scripts Validation', () => {
    it('validates package.json contains db:migrate:local and db:seed:local npm scripts', () => {
      const pkgPath = path.resolve(process.cwd(), 'package.json');
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));

      expect(pkg.scripts['db:migrate:local']).toBeDefined();
      expect(pkg.scripts['db:migrate:local']).toContain('wrangler d1 migrations apply peg --local');

      expect(pkg.scripts['db:seed:local']).toBeDefined();
      expect(pkg.scripts['db:seed:local']).toContain('npm run db:migrate:local');
      expect(pkg.scripts['db:seed:local']).toContain('scripts/seed-local-d1.ts');
    });

    it('validates wrangler.jsonc contains migrations_dir pointing to database/migrations', () => {
      const wranglerPath = path.resolve(process.cwd(), 'wrangler.jsonc');
      const wranglerContent = fs.readFileSync(wranglerPath, 'utf-8');
      // Strip comments for JSON parsing
      const jsonText = wranglerContent.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
      const config = JSON.parse(jsonText);

      expect(config.d1_databases[0].migrations_dir).toBe('database/migrations');
    });

    it('validates vite.config.ts configures dev proxy forwarding /api/* to 127.0.0.1:8787', () => {
      const viteConfigPath = path.resolve(process.cwd(), 'vite.config.ts');
      const viteConfig = fs.readFileSync(viteConfigPath, 'utf-8');

      expect(viteConfig).toContain("'/api'");
      expect(viteConfig).toContain('http://127.0.0.1:8787');
      expect(viteConfig).toContain('changeOrigin: true');
    });
  });
});
