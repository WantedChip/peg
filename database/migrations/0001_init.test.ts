import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';

const require = createRequire(import.meta.url);
// node:sqlite is available natively in Node 22+
const { DatabaseSync } = require('node:sqlite');

describe('Database Schema Migration 0001_init.sql', () => {
  const migrationPath = path.resolve(process.cwd(), 'database/migrations/0001_init.sql');
  let sqlContent: string;
  let db: DatabaseSyncType;

  beforeEach(() => {
    sqlContent = fs.readFileSync(migrationPath, 'utf-8');
    db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON;');
  });

  it('exists and contains non-empty SQL content', () => {
    expect(fs.existsSync(migrationPath)).toBe(true);
    expect(sqlContent.trim().length).toBeGreaterThan(0);
  });

  it('omits transaction control statements (BEGIN / COMMIT) for Cloudflare D1 compatibility', () => {
    // Strip SQL comments
    const executableSql = sqlContent.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(executableSql).not.toMatch(/\bBEGIN\b/i);
    expect(executableSql).not.toMatch(/\bCOMMIT\b/i);
  });

  it('parses and executes successfully in an in-memory SQLite database', () => {
    expect(() => {
      db.exec(sqlContent);
    }).not.toThrow();
  });

  it('creates exactly the 12 required tables', () => {
    db.exec(sqlContent);

    const rows = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name;")
      .all() as Array<{ name: string }>;

    const tableNames = rows.map((r) => r.name);
    const expectedTables = [
      'corrections',
      'dry_days',
      'happy_hours',
      'menu_items',
      'meta',
      'pipeline_runs',
      'sources',
      'tags',
      'venue_hours',
      'venue_tags',
      'venues',
      'zones',
    ];

    expect(tableNames.sort()).toEqual(expectedTables.sort());
    expect(tableNames.length).toBe(12);
  });

  it('creates the required and beneficial indexes', () => {
    db.exec(sqlContent);

    const rows = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%' ORDER BY name;")
      .all() as Array<{ name: string }>;

    const indexNames = rows.map((r) => r.name);

    // Explicitly required in sub-phase v0.1.5 specification
    expect(indexNames).toContain('idx_venues_zone');
    expect(indexNames).toContain('idx_menu_venue');

    // Beneficial foreign key & search indexes
    expect(indexNames).toContain('idx_venues_status');
    expect(indexNames).toContain('idx_venue_hours_venue');
    expect(indexNames).toContain('idx_menu_category');
    expect(indexNames).toContain('idx_happy_hours_venue');
    expect(indexNames).toContain('idx_venue_tags_tag');
    expect(indexNames).toContain('idx_corrections_venue');
    expect(indexNames).toContain('idx_pipeline_runs_stage');
  });

  it('verifies column structures for core tables', () => {
    db.exec(sqlContent);

    const getColumns = (tableName: string): string[] => {
      const cols = db.prepare(`PRAGMA table_info(${tableName});`).all() as Array<{ name: string }>;
      return cols.map((c) => c.name);
    };

    // zones
    expect(getColumns('zones')).toEqual(
      expect.arrayContaining(['id', 'name', 'grp', 'center_lat', 'center_lng', 'polygon_geojson', 'status'])
    );

    // venues
    expect(getColumns('venues')).toEqual(
      expect.arrayContaining([
        'id',
        'zone_id',
        'type',
        'name',
        'lat',
        'lng',
        'address',
        'osm_type',
        'osm_id',
        'website',
        'instagram',
        'price_band',
        'cost_for_two_inr',
        'tax_profile',
        'status',
        'created_at',
        'updated_at',
      ])
    );

    // venue_hours
    expect(getColumns('venue_hours')).toEqual(
      expect.arrayContaining([
        'id',
        'venue_id',
        'dow',
        'open_min',
        'close_min',
        'source_type',
        'source_ref',
        'status',
        'verified_at',
      ])
    );

    // menu_items
    expect(getColumns('menu_items')).toEqual(
      expect.arrayContaining([
        'id',
        'venue_id',
        'category',
        'name',
        'brand',
        'serving',
        'volume_ml',
        'price_inr',
        'price_includes_tax',
        'is_signature',
        'source_type',
        'source_ref',
        'status',
        'confidence',
        'verified_at',
        'verified_by',
        'run_id',
      ])
    );

    // happy_hours
    expect(getColumns('happy_hours')).toEqual(
      expect.arrayContaining([
        'id',
        'venue_id',
        'dow_mask',
        'start_min',
        'end_min',
        'rule_type',
        'applies_category',
        'rule_json',
        'summary',
        'source_type',
        'source_ref',
        'status',
        'verified_at',
      ])
    );

    // corrections
    expect(getColumns('corrections')).toEqual(
      expect.arrayContaining([
        'id',
        'venue_id',
        'field',
        'proposed_json',
        'note',
        'contact',
        'status',
        'created_at',
        'ip_hash',
      ])
    );

    // dry_days
    expect(getColumns('dry_days')).toEqual(expect.arrayContaining(['date', 'scope', 'note', 'source_url']));

    // meta
    expect(getColumns('meta')).toEqual(expect.arrayContaining(['key', 'value']));
  });

  it('supports end-to-end data insertion and relational integrity', () => {
    db.exec(sqlContent);

    // 1. Insert zone
    db.prepare(
      `INSERT INTO zones (id, name, grp, center_lat, center_lng, polygon_geojson, status)
       VALUES (?, ?, ?, ?, ?, ?, ?);`
    ).run('bandra-west', 'Bandra West', 'Bandra & Western Suburbs', 19.0596, 72.8295, null, 'active');

    // 2. Insert pipeline run
    db.prepare(
      `INSERT INTO pipeline_runs (id, stage, target_zone, status)
       VALUES (?, ?, ?, ?);`
    ).run('run-001', 'S0', 'bandra-west', 'completed');

    // 3. Insert source
    db.prepare(
      `INSERT INTO sources (id, name, type, url, reliability_score)
       VALUES (?, ?, ?, ?, ?);`
    ).run('osm-mumbai', 'OpenStreetMap Mumbai', 'osm', 'https://www.openstreetmap.org', 0.95);

    // 4. Insert tag
    db.prepare(
      `INSERT INTO tags (id, name, category)
       VALUES (?, ?, ?);`
    ).run('craft-beer', 'Craft Beer', 'beverage');

    // 5. Insert venue
    db.prepare(
      `INSERT INTO venues (id, zone_id, type, name, lat, lng, address, price_band, cost_for_two_inr, tax_profile, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`
    ).run(
      'doolally-bandra',
      'bandra-west',
      'brewery',
      'Doolally Taproom Bandra',
      19.0601,
      72.834,
      'Bandra West, Mumbai',
      'mid',
      1800,
      'standard_composite',
      'active'
    );

    // 6. Insert venue_tags
    db.prepare(
      `INSERT INTO venue_tags (venue_id, tag_id)
       VALUES (?, ?);`
    ).run('doolally-bandra', 'craft-beer');

    // 7. Insert venue_hours
    db.prepare(
      `INSERT INTO venue_hours (id, venue_id, dow, open_min, close_min, status)
       VALUES (?, ?, ?, ?, ?, ?);`
    ).run('vh-001', 'doolally-bandra', 5, 720, 1560, 'active');

    // 8. Insert menu_items
    db.prepare(
      `INSERT INTO menu_items (id, venue_id, category, name, brand, serving, volume_ml, price_inr, price_includes_tax, is_signature, status, run_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`
    ).run('item-001', 'doolally-bandra', 'beer', 'Apple Cider', 'Doolally', 'pint', 500, 399, 1, 1, 'active', 'run-001');

    // 9. Insert happy_hours
    db.prepare(
      `INSERT INTO happy_hours (id, venue_id, dow_mask, start_min, end_min, rule_type, applies_category, summary, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`
    ).run('hh-001', 'doolally-bandra', 62, 720, 1140, '1_plus_1', 'beer', '1+1 on Craft Pints before 7 PM', 'active');

    // 10. Insert corrections
    db.prepare(
      `INSERT INTO corrections (id, venue_id, field, proposed_json, note, status)
       VALUES (?, ?, ?, ?, ?, ?);`
    ).run('corr-001', 'doolally-bandra', 'cost_for_two_inr', '2000', 'Prices updated for 2026', 'pending');

    // 11. Insert dry_days
    db.prepare(
      `INSERT INTO dry_days (date, scope, note, source_url)
       VALUES (?, ?, ?, ?);`
    ).run('2026-10-02', 'all', 'Gandhi Jayanti', 'https://excise.maharashtra.gov.in');

    // 12. Insert meta
    db.prepare(
      `INSERT INTO meta (key, value)
       VALUES (?, ?);`
    ).run('schema_version', '1.0.0');

    // Query back and verify
    const venue = db.prepare('SELECT * FROM venues WHERE id = ?;').get('doolally-bandra') as { name: string; cost_for_two_inr: number };
    expect(venue.name).toBe('Doolally Taproom Bandra');
    expect(venue.cost_for_two_inr).toBe(1800);

    const menuItem = db.prepare('SELECT * FROM menu_items WHERE id = ?;').get('item-001') as { price_inr: number; brand: string };
    expect(menuItem.price_inr).toBe(399);
    expect(menuItem.brand).toBe('Doolally');

    const dryDay = db.prepare('SELECT * FROM dry_days WHERE date = ?;').get('2026-10-02') as { note: string };
    expect(dryDay.note).toBe('Gandhi Jayanti');
  });

  it('enforces foreign key constraints when enabled', () => {
    db.exec(sqlContent);

    // Inserting a venue referencing a non-existent zone must fail
    expect(() => {
      db.prepare(
        `INSERT INTO venues (id, zone_id, type, name, lat, lng, status)
         VALUES (?, ?, ?, ?, ?, ?, ?);`
      ).run('test-bar', 'non-existent-zone', 'bar', 'Test Bar', 19.0, 72.8, 'active');
    }).toThrow();
  });

  it('enforces table check constraints', () => {
    db.exec(sqlContent);

    // First create zone and venue
    db.prepare(
      `INSERT INTO zones (id, name, grp, center_lat, center_lng, status)
       VALUES (?, ?, ?, ?, ?, ?);`
    ).run('z1', 'Zone 1', 'Group', 19.0, 72.8, 'active');

    db.prepare(
      `INSERT INTO venues (id, zone_id, type, name, lat, lng, status)
       VALUES (?, ?, ?, ?, ?, ?, ?);`
    ).run('v1', 'z1', 'bar', 'Venue 1', 19.0, 72.8, 'active');

    // Negative price should violate CHECK (price_inr >= 0)
    expect(() => {
      db.prepare(
        `INSERT INTO menu_items (id, venue_id, category, name, price_inr, status)
         VALUES (?, ?, ?, ?, ?, ?);`
      ).run('m1', 'v1', 'beer', 'Bad Item', -100, 'active');
    }).toThrow();

    // Invalid day of week should violate CHECK (dow >= 0 AND dow <= 6)
    expect(() => {
      db.prepare(
        `INSERT INTO venue_hours (id, venue_id, dow, open_min, close_min, status)
         VALUES (?, ?, ?, ?, ?, ?);`
      ).run('vh-bad', 'v1', 7, 600, 1200, 'active');
    }).toThrow();
  });
});
