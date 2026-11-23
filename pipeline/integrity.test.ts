import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';
import {
  runIntegritySuite,
  validateSqlStatementSizes,
  splitSqlStatements,
  exportDbToSqlStatements,
  formatSqlValue,
  DEFAULT_MAX_STATEMENT_SIZE_BYTES,
} from './integrity';
import { runBuildDbStage } from './buildDb';
import type { DraftVenue, ReconciledEligibleItem } from './types';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite');

describe('pipeline/integrity.ts', () => {
  const migrationPath = path.resolve(process.cwd(), 'database/migrations/0001_init.sql');
  const schemaSql = fs.readFileSync(migrationPath, 'utf8');

  describe('splitSqlStatements', () => {
    it('splits standard SQL statements separated by semicolons', () => {
      const sql = 'INSERT INTO a VALUES (1); INSERT INTO b VALUES (2);';
      const stmts = splitSqlStatements(sql);
      expect(stmts).toHaveLength(2);
      expect(stmts[0]).toBe('INSERT INTO a VALUES (1);');
      expect(stmts[1]).toBe('INSERT INTO b VALUES (2);');
    });

    it('preserves semicolons and escaped quotes inside string literals', () => {
      const sql = "INSERT INTO venues (name) VALUES ('Joe''s Bar; & Lounge; Mumbai');";
      const stmts = splitSqlStatements(sql);
      expect(stmts).toHaveLength(1);
      expect(stmts[0]).toBe("INSERT INTO venues (name) VALUES ('Joe''s Bar; & Lounge; Mumbai');");
    });

    it('strips single-line and multi-line comments', () => {
      const sql = `
        -- Initial comment
        INSERT INTO a VALUES (1); -- inline comment
        /* Multi-line
           comment; here */
        INSERT INTO b VALUES (2);
      `;
      const stmts = splitSqlStatements(sql);
      expect(stmts).toHaveLength(2);
      expect(stmts[0]).toContain('INSERT INTO a VALUES (1);');
      expect(stmts[1]).toContain('INSERT INTO b VALUES (2);');
    });
  });

  describe('validateSqlStatementSizes', () => {
    it('passes when all statements are well within the 100 KB limit', () => {
      const stmts = [
        'INSERT INTO zones (id, name) VALUES (\'bandra\', \'Bandra\');',
        'INSERT INTO tags (id, name) VALUES (\'cocktails\', \'Cocktails\');',
      ];
      const res = validateSqlStatementSizes(stmts, DEFAULT_MAX_STATEMENT_SIZE_BYTES);
      expect(res.valid).toBe(true);
      expect(res.violations).toHaveLength(0);
      expect(res.maxStatementSizeBytes).toBeLessThan(DEFAULT_MAX_STATEMENT_SIZE_BYTES);
    });

    it('detects and flags statement exceeding maxStatementSizeBytes', () => {
      const hugeValue = 'x'.repeat(105 * 1024);
      const stmts = [`INSERT INTO meta (key, value) VALUES ('large', '${hugeValue}');`];
      const res = validateSqlStatementSizes(stmts, 100 * 1024);
      expect(res.valid).toBe(false);
      expect(res.violations).toHaveLength(1);
      expect(res.violations[0].rule).toBe('d1_statement_size_limit');
      expect(res.violations[0].message).toContain('exceeds D1 limit');
    });

    it('detects and flags prohibited BEGIN TRANSACTION and COMMIT statements', () => {
      const stmts = [
        'BEGIN TRANSACTION;',
        'INSERT INTO a VALUES (1);',
        'COMMIT;',
      ];
      const res = validateSqlStatementSizes(stmts);
      expect(res.valid).toBe(false);
      expect(res.violations).toHaveLength(2);
      expect(res.violations[0].rule).toBe('d1_no_transaction_control');
      expect(res.violations[1].rule).toBe('d1_no_transaction_control');
    });
  });

  describe('exportDbToSqlStatements', () => {
    let db: DatabaseSyncType;

    beforeEach(() => {
      db = new DatabaseSync(':memory:');
      db.exec(schemaSql);
    });

    it('exports tables into chunked D1 INSERT statements without transaction control', () => {
      db.exec(
        "INSERT INTO zones (id, name, grp, center_lat, center_lng, status) VALUES ('bandra', 'Bandra', 'Western', 19.05, 72.83, 'active');",
      );
      db.exec(
        "INSERT INTO venues (id, zone_id, type, name, lat, lng, status) VALUES ('v1', 'bandra', 'bar', 'Test Bar', 19.05, 72.83, 'active');",
      );

      const stmts = exportDbToSqlStatements(db, 10);
      expect(stmts.length).toBeGreaterThan(0);
      for (const stmt of stmts) {
        expect(stmt).not.toMatch(/\bBEGIN\b/i);
        expect(stmt).not.toMatch(/\bCOMMIT\b/i);
        expect(Buffer.byteLength(stmt, 'utf8')).toBeLessThan(DEFAULT_MAX_STATEMENT_SIZE_BYTES);
      }
    });
  });

  describe('runIntegritySuite', () => {
    let db: DatabaseSyncType;

    beforeEach(() => {
      db = new DatabaseSync(':memory:');
      db.exec(schemaSql);
      db.exec('PRAGMA foreign_keys = ON;');
    });

    function seedValidCompleteDatabase(database: DatabaseSyncType) {
      database.exec(
        "INSERT INTO zones (id, name, grp, center_lat, center_lng, status) VALUES ('bandra', 'Bandra', 'Western', 19.055, 72.836, 'active');",
      );
      database.exec(
        "INSERT INTO tags (id, name, category) VALUES ('craft_beer', 'Craft Beer', 'feature');",
      );
      database.exec(
        "INSERT INTO venues (id, zone_id, type, name, lat, lng, status) VALUES ('01ARZ3NDEKTSV4RRFFQ69G5F10', 'bandra', 'brewery', 'Bandra Brewery', 19.055, 72.836, 'active');",
      );
      database.exec(
        "INSERT INTO venue_tags (venue_id, tag_id) VALUES ('01ARZ3NDEKTSV4RRFFQ69G5F10', 'craft_beer');",
      );
      database.exec(
        "INSERT INTO venue_hours (id, venue_id, dow, open_min, close_min, status) VALUES ('h1', '01ARZ3NDEKTSV4RRFFQ69G5F10', 4, 720, 1500, 'active');",
      );
      database.exec(
        "INSERT INTO menu_items (id, venue_id, category, name, price_inr, status) VALUES ('m1', '01ARZ3NDEKTSV4RRFFQ69G5F10', 'beer', 'IPA', 395, 'active');",
      );
      database.exec(
        "INSERT INTO happy_hours (id, venue_id, dow_mask, start_min, end_min, rule_type, summary, status) VALUES ('hh1', '01ARZ3NDEKTSV4RRFFQ69G5F10', 31, 720, 1200, 'bogo', '1+1 on taps', 'active');",
      );
      database.exec(
        "INSERT INTO pipeline_runs (id, stage, status) VALUES ('run1', 'S6_BUILD', 'completed');",
      );
      database.exec("INSERT INTO meta (key, value) VALUES ('dataVersion', '1');");
      database.exec(
        "INSERT INTO meta (key, value) VALUES ('builtAt', '2026-11-23T18:00:00.000Z');",
      );
    }

    it('passes completely on a valid, fully seeded database', () => {
      seedValidCompleteDatabase(db);
      const result = runIntegritySuite({ db });

      expect(result.success).toBe(true);
      expect(result.integrityCheckPassed).toBe(true);
      expect(result.foreignKeyCheckPassed).toBe(true);
      expect(result.zeroDraftRowsPassed).toBe(true);
      expect(result.referentialIntegrityPassed).toBe(true);
      expect(result.statementSizeCheckPassed).toBe(true);
      expect(result.metaCheckPassed).toBe(true);
      expect(result.violations).toHaveLength(0);
      expect(result.stats.venuesCount).toBe(1);
      expect(result.stats.menuItemsCount).toBe(1);
      expect(result.stats.hoursCount).toBe(1);
      expect(result.stats.happyHoursCount).toBe(1);
    });

    it('detects draft rows and fails zeroDraftRows check', () => {
      seedValidCompleteDatabase(db);
      // Insert an illegal draft venue
      db.exec(
        "INSERT INTO venues (id, zone_id, type, name, lat, lng, status) VALUES ('01ARZ3NDEKTSV4RRFFQ69G5F99', 'bandra', 'bar', 'Draft Bar', 19.05, 72.83, 'draft');",
      );

      const result = runIntegritySuite({ db });
      expect(result.success).toBe(false);
      expect(result.zeroDraftRowsPassed).toBe(false);
      expect(result.stats.draftRowsCount).toBe(1);
      expect(result.violations.some((v) => v.rule === 'zero_draft_rows')).toBe(true);
    });

    it('detects orphaned menu items referencing non-existent venue', () => {
      seedValidCompleteDatabase(db);
      // Disable foreign keys temporarily to force an orphaned record
      db.exec('PRAGMA foreign_keys = OFF;');
      db.exec(
        "INSERT INTO menu_items (id, venue_id, category, name, price_inr, status) VALUES ('orphan_m', 'non_existent_venue', 'beer', 'Orphan Beer', 250, 'active');",
      );
      db.exec('PRAGMA foreign_keys = ON;');

      const result = runIntegritySuite({ db });
      expect(result.success).toBe(false);
      expect(result.foreignKeyCheckPassed).toBe(false);
      expect(result.referentialIntegrityPassed).toBe(false);
      expect(result.violations.some((v) => v.rule === 'referential_integrity_menu')).toBe(true);
    });

    it('detects orphaned venue hours referencing non-existent venue', () => {
      seedValidCompleteDatabase(db);
      db.exec('PRAGMA foreign_keys = OFF;');
      db.exec(
        "INSERT INTO venue_hours (id, venue_id, dow, open_min, close_min, status) VALUES ('orphan_h', 'non_existent_venue', 0, 720, 1440, 'active');",
      );
      db.exec('PRAGMA foreign_keys = ON;');

      const result = runIntegritySuite({ db });
      expect(result.success).toBe(false);
      expect(result.referentialIntegrityPassed).toBe(false);
      expect(result.violations.some((v) => v.rule === 'referential_integrity_hours')).toBe(true);
    });

    it('detects missing dataVersion in meta table', () => {
      seedValidCompleteDatabase(db);
      db.exec("DELETE FROM meta WHERE key IN ('dataVersion', 'data_version');");

      const result = runIntegritySuite({ db });
      expect(result.success).toBe(false);
      expect(result.metaCheckPassed).toBe(false);
      expect(result.violations.some((v) => v.rule === 'meta_data_version')).toBe(true);
    });

    it('detects missing S6 completed pipeline run', () => {
      seedValidCompleteDatabase(db);
      db.exec('DELETE FROM pipeline_runs;');

      const result = runIntegritySuite({ db });
      expect(result.success).toBe(false);
      expect(result.metaCheckPassed).toBe(false);
      expect(result.violations.some((v) => v.rule === 'meta_pipeline_run')).toBe(true);
    });

    it('gracefully handles non-existent database file path', () => {
      const nonExistentPath = 'database/does_not_exist_987654.db';
      const result = runIntegritySuite({ dbPath: nonExistentPath });
      expect(result.success).toBe(false);
      expect(result.violations.some((v) => v.rule === 'database_exists')).toBe(true);
    });
  });
});
