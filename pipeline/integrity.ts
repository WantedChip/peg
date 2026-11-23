/**
 * pipeline/integrity.ts
 *
 * Automated SQLite Database Integrity & D1 Limit Verification Suite (Stage S6)
 *
 * Verifies:
 * 1. PRAGMA integrity_check returns 'ok'
 * 2. PRAGMA foreign_key_check returns zero violations
 * 3. Zero draft rows exist in venues, hours, menus, happy hours, or zones
 * 4. Referential integrity (all hours, menus, happy hours belong to existing venues)
 * 5. Cloudflare D1 statement size limit: all SQL statements <= 100 KB (102,400 bytes)
 * 6. Cloudflare D1 transaction control prohibition: zero BEGIN / COMMIT statements
 * 7. System metadata and pipeline run completion validation
 *
 * Adheres strictly to:
 * - Rule G1: Never Fabricate Data.
 * - Rule G5: Data Isolation (Database artifacts under database/, work in dataset/).
 * - Roadmap §7.4: Validators and integrity checks.
 * - Cloudflare D1 limit: 100 KB per statement, no transaction statements.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';
import type {
  IntegrityOptions,
  IntegrityResult,
  IntegrityViolation,
  IntegrityStats,
} from './types';
import { integrityResultSchema } from './types';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite');

export const DEFAULT_MAX_STATEMENT_SIZE_BYTES = 100 * 1024; // 102,400 bytes (100 KB)

/**
 * Escapes single quotes for SQL literal string formatting.
 */
export function escapeSqlString(value: string): string {
  return value.replace(/'/g, "''");
}

/**
 * Formats a value into a valid SQLite / D1 literal.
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
 * Splits a SQL script into individual executable statements.
 * Respects string literals (with escaped quotes) and comments.
 */
export function splitSqlStatements(sqlText: string): string[] {
  const statements: string[] = [];
  let current = '';
  let inString = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < sqlText.length; i++) {
    const char = sqlText[i];
    const next = sqlText[i + 1];

    if (inLineComment) {
      if (char === '\n' || char === '\r') {
        inLineComment = false;
      }
      continue;
    }

    if (inBlockComment) {
      if (char === '*' && next === '/') {
        inBlockComment = false;
        i++; // skip /
      }
      continue;
    }

    if (!inString) {
      if (char === '-' && next === '-') {
        inLineComment = true;
        i++; // skip second -
        continue;
      }
      if (char === '/' && next === '*') {
        inBlockComment = true;
        i++; // skip *
        continue;
      }
      if (char === "'") {
        inString = true;
        current += char;
        continue;
      }
      if (char === ';') {
        const trimmed = current.trim();
        if (trimmed.length > 0) {
          statements.push(trimmed + ';');
        }
        current = '';
        continue;
      }
    } else {
      if (char === "'") {
        if (next === "'") {
          current += "''";
          i++; // skip escaped quote
          continue;
        } else {
          inString = false;
        }
      }
    }

    current += char;
  }

  const trimmed = current.trim();
  if (trimmed.length > 0) {
    statements.push(trimmed.endsWith(';') ? trimmed : trimmed + ';');
  }

  return statements;
}

/**
 * Validates statement sizes against Cloudflare D1 limits and verifies absence
 * of transaction control statements (BEGIN / COMMIT).
 */
export function validateSqlStatementSizes(
  statements: string[],
  maxSizeBytes = DEFAULT_MAX_STATEMENT_SIZE_BYTES,
): {
  valid: boolean;
  maxStatementSizeBytes: number;
  violations: IntegrityViolation[];
} {
  const violations: IntegrityViolation[] = [];
  let maxObservedBytes = 0;

  statements.forEach((stmt, idx) => {
    const trimmed = stmt.trim();
    if (!trimmed) return;

    const byteSize = Buffer.byteLength(trimmed, 'utf8');
    if (byteSize > maxObservedBytes) {
      maxObservedBytes = byteSize;
    }

    if (byteSize > maxSizeBytes) {
      violations.push({
        rule: 'd1_statement_size_limit',
        message: `Statement at index ${idx} exceeds D1 limit: ${byteSize} bytes > ${maxSizeBytes} bytes limit`,
        details: {
          index: idx,
          byteSize,
          maxSizeBytes,
          snippet: trimmed.slice(0, 120) + (trimmed.length > 120 ? '...' : ''),
        },
      });
    }

    // Strip comments to inspect executable keywords
    const executable = trimmed
      .replace(/--.*$/gm, '')
      .replace(/\/\*[\s\S]*?\*\//g, '');

    if (/\bBEGIN(\s+TRANSACTION)?\b/i.test(executable)) {
      violations.push({
        rule: 'd1_no_transaction_control',
        message: `Statement at index ${idx} contains prohibited BEGIN TRANSACTION for D1 dump`,
        details: { index: idx, snippet: trimmed.slice(0, 100) },
      });
    }

    if (/\bCOMMIT(\s+TRANSACTION)?\b/i.test(executable)) {
      violations.push({
        rule: 'd1_no_transaction_control',
        message: `Statement at index ${idx} contains prohibited COMMIT for D1 dump`,
        details: { index: idx, snippet: trimmed.slice(0, 100) },
      });
    }
  });

  return {
    valid: violations.length === 0,
    maxStatementSizeBytes: maxObservedBytes,
    violations,
  };
}

/**
 * Exports SQLite database tables into an array of small, D1-compatible INSERT statements.
 * Enforces batched chunking so no single statement approaches the 100 KB limit.
 */
export function exportDbToSqlStatements(db: DatabaseSyncType, batchSize = 25): string[] {
  const statements: string[] = [];

  const tablesInOrder = [
    'zones',
    'tags',
    'sources',
    'pipeline_runs',
    'venues',
    'venue_tags',
    'venue_hours',
    'menu_items',
    'happy_hours',
    'dry_days',
    'meta',
  ];

  for (const table of tablesInOrder) {
    try {
      const rows = db.prepare(`SELECT * FROM ${table}`).all() as Array<Record<string, unknown>>;
      if (!rows || rows.length === 0) continue;

      const columns = Object.keys(rows[0]);
      const colList = columns.map((c) => `"${c}"`).join(', ');

      for (let i = 0; i < rows.length; i += batchSize) {
        const batch = rows.slice(i, i + batchSize);
        const valueClauses = batch.map((row) => {
          const vals = columns.map((c) => formatSqlValue(row[c])).join(', ');
          return `(${vals})`;
        });

        const sql = `INSERT OR IGNORE INTO ${table} (${colList}) VALUES\n  ${valueClauses.join(',\n  ')};`;
        statements.push(sql);
      }
    } catch {
      // Table might not exist in target database; continue
    }
  }

  return statements;
}

/**
 * Runs the comprehensive SQLite database integrity verification suite.
 */
export function runIntegritySuite(options: IntegrityOptions = {}): IntegrityResult {
  const violations: IntegrityViolation[] = [];
  const maxSizeBytes = options.maxStatementSizeBytes ?? DEFAULT_MAX_STATEMENT_SIZE_BYTES;

  let db: DatabaseSyncType;
  let shouldClose = false;

  if (options.db && typeof options.db === 'object' && typeof options.db.prepare === 'function') {
    db = options.db as DatabaseSyncType;
  } else {
    const rawPath =
      options.dbPath ?? (typeof options.db === 'string' ? options.db : 'database/peg.db');
    const resolvedPath = path.resolve(process.cwd(), rawPath);

    if (!fs.existsSync(resolvedPath)) {
      violations.push({
        rule: 'database_exists',
        message: `Database file does not exist at '${resolvedPath}'`,
      });
      return {
        success: false,
        integrityCheckPassed: false,
        foreignKeyCheckPassed: false,
        zeroDraftRowsPassed: false,
        referentialIntegrityPassed: false,
        statementSizeCheckPassed: false,
        metaCheckPassed: false,
        violations,
        stats: {
          venuesCount: 0,
          menuItemsCount: 0,
          hoursCount: 0,
          happyHoursCount: 0,
          zonesCount: 0,
          tagsCount: 0,
          venueTagsCount: 0,
          draftRowsCount: 0,
          foreignKeyViolationsCount: 0,
          maxStatementSizeBytes: 0,
          statementsCheckedCount: 0,
        },
      };
    }

    db = new DatabaseSync(resolvedPath);
    shouldClose = true;
  }

  try {
    // Enable foreign keys for checking
    db.exec('PRAGMA foreign_keys = ON;');

    // -------------------------------------------------------------------------
    // 1. PRAGMA integrity_check
    // -------------------------------------------------------------------------
    let integrityCheckPassed = false;
    try {
      const integrityRows = db
        .prepare('PRAGMA integrity_check;')
        .all() as Array<{ integrity_check: string }>;

      if (
        integrityRows.length === 1 &&
        (integrityRows[0].integrity_check === 'ok' || integrityRows[0].integrity_check === 'OK')
      ) {
        integrityCheckPassed = true;
      } else {
        violations.push({
          rule: 'pragma_integrity_check',
          message: `PRAGMA integrity_check failed: ${JSON.stringify(integrityRows)}`,
          details: integrityRows,
        });
      }
    } catch (err) {
      violations.push({
        rule: 'pragma_integrity_check',
        message: `Error executing PRAGMA integrity_check: ${err instanceof Error ? err.message : String(err)}`,
      });
    }

    // -------------------------------------------------------------------------
    // 2. PRAGMA foreign_key_check
    // -------------------------------------------------------------------------
    let foreignKeyCheckPassed = false;
    let foreignKeyViolationsCount = 0;
    try {
      const fkRows = db
        .prepare('PRAGMA foreign_key_check;')
        .all() as Array<{ table: string; rowid: number; parent: string; fkid: number }>;

      foreignKeyViolationsCount = fkRows.length;
      if (fkRows.length === 0) {
        foreignKeyCheckPassed = true;
      } else {
        violations.push({
          rule: 'pragma_foreign_key_check',
          message: `PRAGMA foreign_key_check discovered ${fkRows.length} foreign key violation(s)`,
          details: fkRows,
        });
      }
    } catch (err) {
      violations.push({
        rule: 'pragma_foreign_key_check',
        message: `Error executing PRAGMA foreign_key_check: ${err instanceof Error ? err.message : String(err)}`,
      });
    }

    // -------------------------------------------------------------------------
    // 3. Zero Draft Rows Verification
    // -------------------------------------------------------------------------
    let zeroDraftRowsPassed = true;
    let totalDraftRows = 0;
    const statusTables = ['venues', 'venue_hours', 'menu_items', 'happy_hours', 'zones', 'sources'];

    for (const table of statusTables) {
      try {
        const countRow = db
          .prepare(`SELECT COUNT(*) as count FROM ${table} WHERE status = 'draft';`)
          .get() as { count: number };

        if (countRow && countRow.count > 0) {
          zeroDraftRowsPassed = false;
          totalDraftRows += countRow.count;
          violations.push({
            rule: 'zero_draft_rows',
            message: `Table '${table}' contains ${countRow.count} draft row(s); peg.db must contain zero draft rows`,
            details: { table, draftCount: countRow.count },
          });
        }
      } catch {
        // Table might lack status column or not exist
      }
    }

    // -------------------------------------------------------------------------
    // 4. Referential Integrity Checks
    // -------------------------------------------------------------------------
    let referentialIntegrityPassed = true;

    // A. Menu items must belong to existing venues
    try {
      const orphanMenu = db
        .prepare(
          'SELECT id, venue_id FROM menu_items WHERE venue_id NOT IN (SELECT id FROM venues);',
        )
        .all() as Array<{ id: string; venue_id: string }>;

      if (orphanMenu.length > 0) {
        referentialIntegrityPassed = false;
        violations.push({
          rule: 'referential_integrity_menu',
          message: `Discovered ${orphanMenu.length} menu_items referencing non-existent venues`,
          details: orphanMenu,
        });
      }
    } catch (err) {
      referentialIntegrityPassed = false;
      violations.push({
        rule: 'referential_integrity_menu',
        message: `Error querying menu referential integrity: ${err instanceof Error ? err.message : String(err)}`,
      });
    }

    // B. Operating hours must belong to existing venues
    try {
      const orphanHours = db
        .prepare(
          'SELECT id, venue_id FROM venue_hours WHERE venue_id NOT IN (SELECT id FROM venues);',
        )
        .all() as Array<{ id: string; venue_id: string }>;

      if (orphanHours.length > 0) {
        referentialIntegrityPassed = false;
        violations.push({
          rule: 'referential_integrity_hours',
          message: `Discovered ${orphanHours.length} venue_hours referencing non-existent venues`,
          details: orphanHours,
        });
      }
    } catch (err) {
      referentialIntegrityPassed = false;
      violations.push({
        rule: 'referential_integrity_hours',
        message: `Error querying hours referential integrity: ${err instanceof Error ? err.message : String(err)}`,
      });
    }

    // C. Happy hours must belong to existing venues
    try {
      const orphanHappyHours = db
        .prepare(
          'SELECT id, venue_id FROM happy_hours WHERE venue_id NOT IN (SELECT id FROM venues);',
        )
        .all() as Array<{ id: string; venue_id: string }>;

      if (orphanHappyHours.length > 0) {
        referentialIntegrityPassed = false;
        violations.push({
          rule: 'referential_integrity_happy_hours',
          message: `Discovered ${orphanHappyHours.length} happy_hours referencing non-existent venues`,
          details: orphanHappyHours,
        });
      }
    } catch (err) {
      referentialIntegrityPassed = false;
      violations.push({
        rule: 'referential_integrity_happy_hours',
        message: `Error querying happy hours referential integrity: ${err instanceof Error ? err.message : String(err)}`,
      });
    }

    // D. Venues must belong to existing zones
    try {
      const orphanVenues = db
        .prepare('SELECT id, zone_id FROM venues WHERE zone_id NOT IN (SELECT id FROM zones);')
        .all() as Array<{ id: string; zone_id: string }>;

      if (orphanVenues.length > 0) {
        referentialIntegrityPassed = false;
        violations.push({
          rule: 'referential_integrity_venues_zone',
          message: `Discovered ${orphanVenues.length} venues referencing non-existent zones`,
          details: orphanVenues,
        });
      }
    } catch (err) {
      referentialIntegrityPassed = false;
      violations.push({
        rule: 'referential_integrity_venues_zone',
        message: `Error querying venues zone referential integrity: ${err instanceof Error ? err.message : String(err)}`,
      });
    }

    // E. Venue tags junction table referential integrity
    try {
      const orphanTags = db
        .prepare(
          'SELECT venue_id, tag_id FROM venue_tags WHERE venue_id NOT IN (SELECT id FROM venues) OR tag_id NOT IN (SELECT id FROM tags);',
        )
        .all() as Array<{ venue_id: string; tag_id: string }>;

      if (orphanTags.length > 0) {
        referentialIntegrityPassed = false;
        violations.push({
          rule: 'referential_integrity_venue_tags',
          message: `Discovered ${orphanTags.length} venue_tags referencing non-existent venues or tags`,
          details: orphanTags,
        });
      }
    } catch (err) {
      referentialIntegrityPassed = false;
      violations.push({
        rule: 'referential_integrity_venue_tags',
        message: `Error querying venue tags referential integrity: ${err instanceof Error ? err.message : String(err)}`,
      });
    }

    // -------------------------------------------------------------------------
    // 5. Cloudflare D1 Statement Size & Transaction Limits
    // -------------------------------------------------------------------------
    let statementSizeCheckPassed = true;
    let statementsToCheck: string[] = [];

    if (options.sqlStatements && options.sqlStatements.length > 0) {
      statementsToCheck = options.sqlStatements;
    } else if (options.sqlFilePath && fs.existsSync(options.sqlFilePath)) {
      const sqlContent = fs.readFileSync(options.sqlFilePath, 'utf8');
      statementsToCheck = splitSqlStatements(sqlContent);
    } else {
      const defaultSqlPath = path.resolve(process.cwd(), 'database/peg.sql');
      if (fs.existsSync(defaultSqlPath)) {
        const sqlContent = fs.readFileSync(defaultSqlPath, 'utf8');
        statementsToCheck = splitSqlStatements(sqlContent);
      } else {
        // Generate D1 statements directly from current DB
        statementsToCheck = exportDbToSqlStatements(db);
      }
    }

    const statementValidation = validateSqlStatementSizes(statementsToCheck, maxSizeBytes);
    if (!statementValidation.valid) {
      statementSizeCheckPassed = false;
      violations.push(...statementValidation.violations);
    }

    // -------------------------------------------------------------------------
    // 6. Meta Table & Pipeline Run Validation
    // -------------------------------------------------------------------------
    let metaCheckPassed = true;
    try {
      const metaRows = db
        .prepare('SELECT key, value FROM meta;')
        .all() as Array<{ key: string; value: string }>;

      const metaMap = new Map<string, string>();
      metaRows.forEach((r) => metaMap.set(r.key, r.value));

      const versionStr = metaMap.get('dataVersion') ?? metaMap.get('data_version');
      if (!versionStr || parseInt(versionStr, 10) < 1) {
        metaCheckPassed = false;
        violations.push({
          rule: 'meta_data_version',
          message: `meta table missing or invalid dataVersion (got: ${versionStr})`,
        });
      }

      const builtAt = metaMap.get('builtAt') ?? metaMap.get('built_at');
      if (!builtAt || Number.isNaN(Date.parse(builtAt))) {
        metaCheckPassed = false;
        violations.push({
          rule: 'meta_built_at',
          message: `meta table missing or invalid builtAt timestamp (got: ${builtAt})`,
        });
      }

      // Check completed S6 pipeline run
      const runRows = db
        .prepare(
          "SELECT id, stage, status FROM pipeline_runs WHERE stage IN ('S6', 'S6_BUILD') AND status = 'completed';",
        )
        .all() as Array<{ id: string; stage: string; status: string }>;

      if (runRows.length === 0) {
        metaCheckPassed = false;
        violations.push({
          rule: 'meta_pipeline_run',
          message: 'No completed S6/S6_BUILD run found in pipeline_runs table',
        });
      }
    } catch (err) {
      metaCheckPassed = false;
      violations.push({
        rule: 'meta_validation_error',
        message: `Error verifying meta table: ${err instanceof Error ? err.message : String(err)}`,
      });
    }

    // -------------------------------------------------------------------------
    // 7. Aggregate Statistics
    // -------------------------------------------------------------------------
    const getCount = (tbl: string): number => {
      try {
        const row = db.prepare(`SELECT COUNT(*) as c FROM ${tbl};`).get() as { c: number };
        return row?.c ?? 0;
      } catch {
        return 0;
      }
    };

    const stats: IntegrityStats = {
      venuesCount: getCount('venues'),
      menuItemsCount: getCount('menu_items'),
      hoursCount: getCount('venue_hours'),
      happyHoursCount: getCount('happy_hours'),
      zonesCount: getCount('zones'),
      tagsCount: getCount('tags'),
      venueTagsCount: getCount('venue_tags'),
      draftRowsCount: totalDraftRows,
      foreignKeyViolationsCount,
      maxStatementSizeBytes: statementValidation.maxStatementSizeBytes,
      statementsCheckedCount: statementsToCheck.length,
    };

    const success =
      integrityCheckPassed &&
      foreignKeyCheckPassed &&
      zeroDraftRowsPassed &&
      referentialIntegrityPassed &&
      statementSizeCheckPassed &&
      metaCheckPassed;

    const result: IntegrityResult = {
      success,
      integrityCheckPassed,
      foreignKeyCheckPassed,
      zeroDraftRowsPassed,
      referentialIntegrityPassed,
      statementSizeCheckPassed,
      metaCheckPassed,
      violations,
      stats,
    };

    integrityResultSchema.parse(result);
    return result;
  } finally {
    if (shouldClose) {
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
if (process.argv[1] && process.argv[1].endsWith('integrity.ts')) {
  const args = process.argv.slice(2);
  const dbArg = args.find((a) => a.startsWith('--db='));
  const dbPath = dbArg ? dbArg.replace('--db=', '') : 'database/peg.db';
  const sqlArg = args.find((a) => a.startsWith('--sql='));
  const sqlFilePath = sqlArg ? sqlArg.replace('--sql=', '') : undefined;
  const maxSizeArg = args.find((a) => a.startsWith('--max-size='));
  const maxStatementSizeBytes = maxSizeArg
    ? parseInt(maxSizeArg.replace('--max-size=', ''), 10)
    : undefined;

  console.log(`Running integrity verification suite against: ${dbPath}`);
  try {
    const result = runIntegritySuite({
      dbPath,
      sqlFilePath,
      maxStatementSizeBytes,
    });

    console.log('\n--- Pegasus Database Integrity Suite Results ---');
    console.log(`Overall Success:              ${result.success ? 'PASSED (OK)' : 'FAILED'}`);
    console.log(`PRAGMA integrity_check:       ${result.integrityCheckPassed ? 'OK' : 'FAILED'}`);
    console.log(`PRAGMA foreign_key_check:     ${result.foreignKeyCheckPassed ? 'OK' : 'FAILED'}`);
    console.log(`Zero Draft Rows Check:        ${result.zeroDraftRowsPassed ? 'OK' : 'FAILED'}`);
    console.log(`Referential Integrity:        ${result.referentialIntegrityPassed ? 'OK' : 'FAILED'}`);
    console.log(`D1 Statement Size Limit:      ${result.statementSizeCheckPassed ? 'OK' : 'FAILED'}`);
    console.log(`Meta & Pipeline Run Check:    ${result.metaCheckPassed ? 'OK' : 'FAILED'}`);
    console.log('\n--- Database Entity Counts ---');
    console.log(`- Zones:                      ${result.stats.zonesCount}`);
    console.log(`- Venues:                     ${result.stats.venuesCount}`);
    console.log(`- Menu Items:                 ${result.stats.menuItemsCount}`);
    console.log(`- Hours Blocks:               ${result.stats.hoursCount}`);
    console.log(`- Happy Hours:                ${result.stats.happyHoursCount}`);
    console.log(`- Tags:                       ${result.stats.tagsCount}`);
    console.log(`- Venue Tag Links:            ${result.stats.venueTagsCount}`);
    console.log(`- Max Statement Size:         ${result.stats.maxStatementSizeBytes} bytes`);
    console.log(`- Statements Evaluated:       ${result.stats.statementsCheckedCount}`);

    if (result.violations.length > 0) {
      console.error('\nViolations:');
      result.violations.forEach((v, idx) => {
        console.error(`  [${idx + 1}] (${v.rule}) ${v.message}`);
      });
      process.exit(1);
    } else {
      console.log('\nAll integrity checks passed cleanly!');
    }
  } catch (err) {
    console.error('Integrity Suite execution crashed:', err);
    process.exit(1);
  }
}
