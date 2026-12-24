/**
 * pipeline/exportSql.test.ts
 *
 * Comprehensive Test Suite for Cloudflare D1 SQL Export Tool (v1.0.1)
 *
 * Validates:
 * 1. SQL literal formatting and escaping rules.
 * 2. Clean stripping of transaction control statements (BEGIN, COMMIT, ROLLBACK).
 * 3. Dynamic byte-budgeted and row-budgeted statement chunking under 100 KB.
 * 4. Export table sequencing adhering to foreign key dependencies.
 * 5. Comprehensive validation suite (statement sizes, transaction checks, SQLite import, foreign keys).
 * 6. End-to-end database export from database/peg.db into production D1 SQL dumps.
 * 7. Real D1 / SQLite test import and integrity verification.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';
import {
  escapeSqlString,
  formatSqlValue,
  stripTransactionStatements,
  chunkTableInserts,
  generateD1SqlStatements,
  splitSqlStatements,
  validateExportSql,
  exportDbToD1Sql,
  DEFAULT_DB_PATH,
  DEFAULT_OUTPUT_PATH,
  DEFAULT_SAFE_MAX_STATEMENT_SIZE_BYTES,
  ABSOLUTE_MAX_D1_STATEMENT_SIZE_BYTES,
  TABLES_IN_EXPORT_ORDER,
} from './exportSql';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite');

describe('pipeline/exportSql.ts (Sub-phase v1.0.1)', () => {
  const schemaPath = path.resolve(process.cwd(), 'database/migrations/0001_init.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');

  // ---------------------------------------------------------------------------
  // 1. Literal Formatting & Escaping
  // ---------------------------------------------------------------------------
  describe('Literal Formatting & Escaping', () => {
    it('escapes single quotes correctly', () => {
      expect(escapeSqlString("O'Malley's Irish Pub")).toBe("O''Malley''s Irish Pub");
      expect(escapeSqlString('Normal Bar')).toBe('Normal Bar');
      expect(escapeSqlString("'''")).toBe("''''''");
    });

    it('formats SQL values according to SQLite / D1 types', () => {
      expect(formatSqlValue(null)).toBe('NULL');
      expect(formatSqlValue(undefined)).toBe('NULL');
      expect(formatSqlValue(true)).toBe('1');
      expect(formatSqlValue(false)).toBe('0');
      expect(formatSqlValue(1234)).toBe('1234');
      expect(formatSqlValue(19.055)).toBe('19.055');
      expect(formatSqlValue(Number.NaN)).toBe('NULL');
      expect(formatSqlValue(Number.POSITIVE_INFINITY)).toBe('NULL');
      expect(formatSqlValue("Joe's Brewpub")).toBe("'Joe''s Brewpub'");
      expect(formatSqlValue({ key: 'val', num: 1 })).toBe('\'{"key":"val","num":1}\'');
    });
  });

  // ---------------------------------------------------------------------------
  // 2. Transaction Control Statement Stripping
  // ---------------------------------------------------------------------------
  describe('Transaction Control Stripping', () => {
    it('strips BEGIN, BEGIN TRANSACTION, COMMIT, and ROLLBACK lines', () => {
      const input = [
        'BEGIN TRANSACTION;',
        'INSERT INTO zones (id, name) VALUES (\'bandra\', \'Bandra\');',
        'COMMIT;',
        'BEGIN;',
        'INSERT INTO tags (id, name) VALUES (\'beer\', \'Beer\');',
        'END TRANSACTION;',
        'ROLLBACK;',
      ].join('\n');

      const result = stripTransactionStatements(input);

      expect(result).not.toMatch(/^\s*BEGIN/im);
      expect(result).not.toMatch(/^\s*COMMIT/im);
      expect(result).not.toMatch(/^\s*ROLLBACK/im);
      expect(result).not.toMatch(/^\s*END TRANSACTION/im);
      expect(result).toContain("INSERT INTO zones (id, name) VALUES ('bandra', 'Bandra');");
      expect(result).toContain("INSERT INTO tags (id, name) VALUES ('beer', 'Beer');");
    });

    it('preserves non-transaction SQL lines containing words like begin or commit in values', () => {
      const input = [
        "INSERT INTO venues (id, name) VALUES ('v1', 'Begin Again Lounge');",
        "INSERT INTO meta (key, value) VALUES ('notes', 'No commitment required');",
      ].join('\n');

      const result = stripTransactionStatements(input);

      expect(result).toContain("INSERT INTO venues (id, name) VALUES ('v1', 'Begin Again Lounge');");
      expect(result).toContain("INSERT INTO meta (key, value) VALUES ('notes', 'No commitment required');");
    });

    it('handles lines with inline comments on transaction statements', () => {
      const input = [
        'BEGIN TRANSACTION; -- Start batch',
        'INSERT INTO a VALUES (1);',
        'COMMIT; -- Finished batch',
      ].join('\n');

      const result = stripTransactionStatements(input);
      expect(result.trim()).toBe('INSERT INTO a VALUES (1);');
    });
  });

  // ---------------------------------------------------------------------------
  // 3. Dynamic Chunking Logic
  // ---------------------------------------------------------------------------
  describe('Dynamic Multi-Row Chunking (chunkTableInserts)', () => {
    const sampleRows = [
      { id: 'z1', name: 'Zone 1', lat: 19.01, lng: 72.81 },
      { id: 'z2', name: 'Zone 2', lat: 19.02, lng: 72.82 },
      { id: 'z3', name: 'Zone 3', lat: 19.03, lng: 72.83 },
      { id: 'z4', name: 'Zone 4', lat: 19.04, lng: 72.84 },
      { id: 'z5', name: 'Zone 5', lat: 19.05, lng: 72.85 },
    ];

    it('returns empty array when rows is empty', () => {
      expect(chunkTableInserts([], 'zones')).toEqual([]);
    });

    it('chunks strictly by row batch limit when statements are small', () => {
      const stmts = chunkTableInserts(sampleRows, 'zones', { maxRowsPerBatch: 2 });
      // 5 rows / 2 per batch = 3 statements (2, 2, 1)
      expect(stmts).toHaveLength(3);
      expect(stmts[0]).toContain("('z1', 'Zone 1', 19.01, 72.81),\n  ('z2', 'Zone 2', 19.02, 72.82);");
      expect(stmts[1]).toContain("('z3', 'Zone 3', 19.03, 72.83),\n  ('z4', 'Zone 4', 19.04, 72.84);");
      expect(stmts[2]).toContain("('z5', 'Zone 5', 19.05, 72.85);");
    });

    it('dynamically splits when statement size exceeds maxSizeBytes budget', () => {
      // Create rows where each row has a ~200 byte payload
      const rowsWithPayload = Array.from({ length: 10 }, (_, i) => ({
        id: `row_${i}`,
        payload: 'A'.repeat(200),
      }));

      // Set max statement size to 500 bytes: each statement can hold ~2 rows
      const stmts = chunkTableInserts(rowsWithPayload, 'test_table', {
        maxSizeBytes: 500,
        maxRowsPerBatch: 10,
      });

      expect(stmts.length).toBeGreaterThan(1);
      for (const stmt of stmts) {
        expect(Buffer.byteLength(stmt, 'utf8')).toBeLessThanOrEqual(500);
      }
    });

    it('throws error if a single row exceeds total statement budget', () => {
      const hugeRow = [{ id: '1', data: 'X'.repeat(2000) }];
      expect(() => {
        chunkTableInserts(hugeRow, 'huge', { maxSizeBytes: 500 });
      }).toThrow(/exceeds max statement size/);
    });

    it('supports custom insert verb (INSERT OR REPLACE INTO)', () => {
      const stmts = chunkTableInserts(sampleRows.slice(0, 2), 'zones', {
        insertVerb: 'INSERT OR REPLACE INTO',
      });
      expect(stmts).toHaveLength(1);
      expect(stmts[0]).toMatch(/^INSERT OR REPLACE INTO zones/);
    });
  });

  // ---------------------------------------------------------------------------
  // 4. Statement Generation & Sequencing
  // ---------------------------------------------------------------------------
  describe('Statement Generation & Sequencing (generateD1SqlStatements)', () => {
    let db: DatabaseSyncType;

    beforeEach(() => {
      db = new DatabaseSync(':memory:');
      db.exec(schemaSql);
      db.exec('PRAGMA foreign_keys = ON;');
    });

    it('sequences tables according to foreign key dependencies', () => {
      // Seed zones, venues, and venue_hours
      db.exec(
        "INSERT INTO zones (id, name, grp, center_lat, center_lng, status) VALUES ('bandra', 'Bandra', 'Western', 19.05, 72.83, 'active');",
      );
      db.exec(
        "INSERT INTO venues (id, zone_id, type, name, lat, lng, status) VALUES ('v1', 'bandra', 'bar', 'Test Bar', 19.05, 72.83, 'active');",
      );
      db.exec(
        "INSERT INTO venue_hours (id, venue_id, dow, open_min, close_min, status) VALUES ('h1', 'v1', 0, 720, 1440, 'active');",
      );

      const { statements, tableCounts } = generateD1SqlStatements(db);

      expect(statements.length).toBeGreaterThanOrEqual(3);
      expect(tableCounts.zones).toBe(1);
      expect(tableCounts.venues).toBe(1);
      expect(tableCounts.venue_hours).toBe(1);

      // Verify sequence: zones appears before venues, venues before venue_hours
      const zonesIdx = statements.findIndex((s) => s.includes('INTO zones'));
      const venuesIdx = statements.findIndex((s) => s.includes('INTO venues'));
      const hoursIdx = statements.findIndex((s) => s.includes('INTO venue_hours'));

      expect(zonesIdx).toBeLessThan(venuesIdx);
      expect(venuesIdx).toBeLessThan(hoursIdx);
    });

    it('skips empty tables cleanly', () => {
      db.exec(
        "INSERT INTO tags (id, name, category) VALUES ('beer', 'Beer', 'drink');",
      );
      const { statements, tableCounts } = generateD1SqlStatements(db);

      expect(statements).toHaveLength(1);
      expect(tableCounts.tags).toBe(1);
      expect(tableCounts.venues).toBe(0);
      expect(statements[0]).toContain('INTO tags');
    });

    it('never generates BEGIN or COMMIT statements', () => {
      db.exec(
        "INSERT INTO zones (id, name, grp, center_lat, center_lng, status) VALUES ('colaba', 'Colaba', 'South', 18.91, 72.82, 'active');",
      );
      const { statements } = generateD1SqlStatements(db);

      for (const stmt of statements) {
        expect(stmt).not.toMatch(/\bBEGIN(\s+TRANSACTION)?\b/i);
        expect(stmt).not.toMatch(/\bCOMMIT(\s+TRANSACTION)?\b/i);
      }
    });
  });

  // ---------------------------------------------------------------------------
  // 5. Validation Suite
  // ---------------------------------------------------------------------------
  describe('Export Validation Suite (validateExportSql)', () => {
    it('passes for valid D1 statements within budget', () => {
      const statements = [
        "INSERT INTO zones (\"id\", \"name\", \"grp\", \"center_lat\", \"center_lng\", \"status\") VALUES ('bandra', 'Bandra', 'Western', 19.05, 72.83, 'active');",
        "INSERT INTO tags (\"id\", \"name\", \"category\") VALUES ('cocktail', 'Cocktail', 'drink');",
      ];

      const res = validateExportSql(statements, { schemaPath });
      expect(res.valid).toBe(true);
      expect(res.statementSizeValid).toBe(true);
      expect(res.noTransactionsValid).toBe(true);
      expect(res.sqliteImportValid).toBe(true);
      expect(res.foreignKeysValid).toBe(true);
      expect(res.integrityCheckValid).toBe(true);
      expect(res.violations).toHaveLength(0);
    });

    it('detects statements exceeding 100 KB limit', () => {
      const hugeValue = 'a'.repeat(105 * 1024);
      const statements = [
        `INSERT INTO meta ("key", "value") VALUES ('large', '${hugeValue}');`,
      ];

      const res = validateExportSql(statements, { schemaPath });
      expect(res.valid).toBe(false);
      expect(res.statementSizeValid).toBe(false);
      expect(res.violations.some((v) => v.rule === 'd1_absolute_limit_exceeded')).toBe(true);
    });

    it('detects prohibited BEGIN and COMMIT statements', () => {
      const statements = [
        'BEGIN TRANSACTION;',
        "INSERT INTO tags (\"id\", \"name\", \"category\") VALUES ('craft', 'Craft', 'offer');",
        'COMMIT;',
      ];

      const res = validateExportSql(statements, { schemaPath });
      expect(res.valid).toBe(false);
      expect(res.noTransactionsValid).toBe(false);
      expect(res.violations.filter((v) => v.rule === 'd1_no_transaction_control')).toHaveLength(2);
    });

    it('detects foreign key constraint violations', () => {
      // Inserting venue pointing to non-existent zone_id
      const statements = [
        "INSERT INTO venues (\"id\", \"zone_id\", \"type\", \"name\", \"lat\", \"lng\", \"status\") VALUES ('v1', 'non_existent_zone', 'bar', 'Ghost Bar', 19.0, 72.8, 'active');",
      ];

      const res = validateExportSql(statements, { schemaPath });
      expect(res.valid).toBe(false);
      expect(res.foreignKeysValid).toBe(false);
      expect(res.violations.some((v) => v.rule === 'sqlite_foreign_key_violation' || v.rule === 'sqlite_foreign_key_check')).toBe(true);
    });
  });

  // ---------------------------------------------------------------------------
  // 6. End-to-End Database Export (exportDbToD1Sql)
  // ---------------------------------------------------------------------------
  describe('End-to-End Export (exportDbToD1Sql)', () => {
    const testOutDir = path.resolve(process.cwd(), 'dataset/runs/test_export');
    const testOutFile = path.join(testOutDir, 'test_production_d1.sql');

    afterEach(() => {
      try {
        if (fs.existsSync(testOutFile)) {
          fs.unlinkSync(testOutFile);
        }
        if (fs.existsSync(testOutDir)) {
          fs.rmdirSync(testOutDir);
        }
      } catch {
        // cleanup error ignored
      }
    });

    it('exports production peg.db cleanly without errors', () => {
      if (!fs.existsSync(path.resolve(process.cwd(), DEFAULT_DB_PATH))) {
        // peg.db must exist for production test
        return;
      }

      const result = exportDbToD1Sql({
        dbPath: DEFAULT_DB_PATH,
        outputPath: testOutFile,
        maxStatementSizeBytes: DEFAULT_SAFE_MAX_STATEMENT_SIZE_BYTES,
        validate: true,
      });

      expect(result.success).toBe(true);
      expect(result.stats.statementCount).toBeGreaterThan(0);
      expect(result.stats.fileSizeBytes).toBeGreaterThan(0);
      expect(result.stats.maxStatementSizeBytes).toBeLessThan(ABSOLUTE_MAX_D1_STATEMENT_SIZE_BYTES);
      expect(result.stats.maxStatementSizeBytes).toBeLessThan(DEFAULT_SAFE_MAX_STATEMENT_SIZE_BYTES);

      // Verify file written to disk
      expect(fs.existsSync(testOutFile)).toBe(true);
      const fileContent = fs.readFileSync(testOutFile, 'utf8');

      // Verify header comments and absence of transaction keywords
      expect(fileContent).toContain('Peg Cloudflare D1 Production SQL Export');
      expect(fileContent).not.toMatch(/^\s*BEGIN/im);
      expect(fileContent).not.toMatch(/^\s*COMMIT/im);

      // Verify table counts (651 discovered venues, 2,506 processed liquors, zero mock venues)
      expect(result.stats.tableCounts.zones).toBe(16);
      expect(result.stats.tableCounts.venues).toBe(651);
      expect(result.stats.tableCounts.liquors).toBe(2506);
      expect(result.stats.tableCounts.menu_items).toBe(0);
      expect(result.stats.tableCounts.venue_hours).toBe(569);
      expect(result.stats.tableCounts.happy_hours).toBe(0);

      // Verify validation components
      expect(result.validation.statementSizeValid).toBe(true);
      expect(result.validation.noTransactionsValid).toBe(true);
      expect(result.validation.sqliteImportValid).toBe(true);
      expect(result.validation.foreignKeysValid).toBe(true);
      expect(result.validation.integrityCheckValid).toBe(true);
    });

    it('handles custom in-memory database instance', () => {
      const customDb = new DatabaseSync(':memory:');
      customDb.exec(schemaSql);
      customDb.exec(
        "INSERT INTO zones (id, name, grp, center_lat, center_lng, status) VALUES ('powai', 'Powai', 'Central', 19.12, 72.90, 'active');",
      );

      const result = exportDbToD1Sql({
        db: customDb,
        outputPath: testOutFile,
        validate: true,
      });

      expect(result.success).toBe(true);
      expect(result.stats.tableCounts.zones).toBe(1);
      expect(result.statements.length).toBe(1);
      expect(result.statements[0]).toContain("('powai', 'Powai', 'Central', 19.12, 72.9, NULL, 'active')");
    });

    it('throws when database file does not exist', () => {
      expect(() => {
        exportDbToD1Sql({
          dbPath: 'database/non_existent_file_xyz.db',
          outputPath: testOutFile,
        });
      }).toThrow(/Database file not found/);
    });

    it(
      'executes generated SQL against local Cloudflare D1 without warnings',
      { timeout: 60_000 },
      () => {
      const isWindows = process.platform === 'win32';
      const npxCmd = isWindows ? 'npx.cmd' : 'npx';
      const migrateProc = spawnSync(
        npxCmd,
        ['wrangler', 'd1', 'migrations', 'apply', 'peg', '--local', '-y'],
        {
          cwd: process.cwd(),
          shell: true,
          encoding: 'utf-8',
          env: process.env,
        },
      );
      expect(migrateProc.status).toBe(0);

      const customDb = new DatabaseSync(':memory:');
      customDb.exec(schemaSql);
      customDb.exec(
        "INSERT INTO zones (id, name, grp, center_lat, center_lng, status) VALUES ('bandra', 'Bandra', 'Western Suburbs', 19.055, 72.836, 'active');",
      );
      customDb.exec(
        "INSERT INTO meta (key, value) VALUES ('dataVersion', '1');",
      );

      const result = exportDbToD1Sql({
        db: customDb,
        outputPath: testOutFile,
        validate: true,
        testLocalD1: true,
      });

      expect(result.success).toBe(true);
      expect(result.validation.localD1Executed).toBe(true);
      expect(result.validation.violations).toHaveLength(0);
    });
  });

  // ---------------------------------------------------------------------------
  // 7. splitSqlStatements Helper
  // ---------------------------------------------------------------------------
  describe('splitSqlStatements', () => {
    it('splits statements on semicolons while respecting quotes and comments', () => {
      const sql = `
        -- Comment line
        INSERT INTO a VALUES ('hello; world'); /* Block comment; */
        INSERT INTO b VALUES ('another');
      `;
      const stmts = splitSqlStatements(sql);
      expect(stmts).toHaveLength(2);
      expect(stmts[0]).toContain("INSERT INTO a VALUES ('hello; world');");
      expect(stmts[1]).toContain("INSERT INTO b VALUES ('another');");
    });
  });
});
