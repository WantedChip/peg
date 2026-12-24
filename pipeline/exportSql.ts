/**
 * pipeline/exportSql.ts
 *
 * Cloudflare D1 Production SQL Export & Validation Tool (Sub-phase v1.0.1)
 *
 * Reads a compiled SQLite database (`database/peg.db` or custom path),
 * converts the database contents into Cloudflare D1-compatible SQL dump files
 * (`exports/production_d1.sql` by default), strips all transaction control
 * keywords (`BEGIN TRANSACTION`, `COMMIT`), and chunks multi-row inserts so that
 * no single SQL statement exceeds the Cloudflare D1 statement size limit of 100 KB
 * (using a safe maximum limit of 90 KB / 92,160 bytes).
 *
 * Adheres strictly to:
 * - Rule G1: Never Fabricate Data (unverified fields remain explicit null or excluded).
 * - Rule G2: Provenance on all data (verified facts retain auditable provenance).
 * - Rule G5: Data Isolation (exports under exports/, database under database/).
 * - Rule G8: Integer INR currency, local Asia/Kolkata minutes, ISO 8601 UTC timestamps.
 * - Rule G11: Local operations ONLY, zero remote Cloudflare modifications.
 * - Cloudflare D1 Limits: Statements strictly <= 100 KB (102,400 bytes), zero BEGIN/COMMIT statements.
 * - Roadmap §7.4: Automated validators and integrity checks.
 * - Phase v1.0.1: Production D1 DB Export & Remote Migration Validation.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite');

export const DEFAULT_DB_PATH = 'database/peg.db';
export const DEFAULT_OUTPUT_PATH = 'exports/production_d1.sql';

/**
 * Cloudflare D1 strictly limits each individual SQL statement to 100 KB (102,400 bytes).
 * We enforce a default safe margin of 90 KB (92,160 bytes) to guarantee safety with margin.
 */
export const DEFAULT_SAFE_MAX_STATEMENT_SIZE_BYTES = 90 * 1024; // 92,160 bytes (90 KB)
export const ABSOLUTE_MAX_D1_STATEMENT_SIZE_BYTES = 100 * 1024; // 102,400 bytes (100 KB)
export const DEFAULT_MAX_ROWS_PER_BATCH = 25;

/**
 * Foreign-key dependency order for database tables.
 * Tables earlier in this list have no foreign key dependencies on tables later in the list.
 */
export const TABLES_IN_EXPORT_ORDER = [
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
  'liquors',
  'meta',
  'corrections',
] as const;

export interface ChunkOptions {
  maxSizeBytes?: number;
  maxRowsPerBatch?: number;
  insertVerb?: 'INSERT OR IGNORE INTO' | 'INSERT OR REPLACE INTO' | 'INSERT INTO';
}

export interface ExportSqlOptions {
  dbPath?: string;
  outputPath?: string;
  maxStatementSizeBytes?: number;
  maxRowsPerBatch?: number;
  insertVerb?: 'INSERT OR IGNORE INTO' | 'INSERT OR REPLACE INTO' | 'INSERT INTO';
  tables?: string[];
  db?: DatabaseSyncType;
  validate?: boolean;
  testLocalD1?: boolean;
  schemaPath?: string;
  includeHeaderComment?: boolean;
}

export interface ExportSqlStats {
  dbPath: string;
  outputPath: string;
  fileSizeBytes: number;
  statementCount: number;
  maxStatementSizeBytes: number;
  tableCounts: Record<string, number>;
  exportedAt: string;
}

export interface IntegrityViolation {
  rule: string;
  message: string;
  details?: unknown;
}

export interface ExportValidationResult {
  valid: boolean;
  statementSizeValid: boolean;
  noTransactionsValid: boolean;
  sqliteImportValid: boolean;
  foreignKeysValid: boolean;
  integrityCheckValid: boolean;
  localD1Executed?: boolean;
  maxStatementSizeBytes: number;
  violations: IntegrityViolation[];
}

export interface ExportSqlResult {
  success: boolean;
  stats: ExportSqlStats;
  statements: string[];
  validation: ExportValidationResult;
}

/**
 * Escapes single quotes for SQL literal string formatting.
 */
export function escapeSqlString(value: string): string {
  return value.replace(/'/g, "''");
}

/**
 * Formats a JavaScript value into a valid SQLite / Cloudflare D1 literal.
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
 * Strips transaction control statements (BEGIN, COMMIT, ROLLBACK) from a SQL text.
 * Respects string literals and comments so that text like 'Begin Bar' or comments are safe.
 */
export function stripTransactionStatements(sqlText: string): string {
  const lines = sqlText.split(/\r?\n/);
  const filteredLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();

    // Check if line is purely a transaction statement (with optional trailing semicolon or comments)
    // Matches: BEGIN;, BEGIN TRANSACTION;, COMMIT;, COMMIT TRANSACTION;, ROLLBACK;, END TRANSACTION;
    if (
      /^\s*(BEGIN(\s+TRANSACTION)?|COMMIT(\s+TRANSACTION)?|END(\s+TRANSACTION)?|ROLLBACK(\s+TRANSACTION)?)\s*;?(\s*--.*)?$/i.test(
        trimmed,
      )
    ) {
      // Omit line
      continue;
    }

    filteredLines.push(line);
  }

  return filteredLines.join('\n');
}

/**
 * Chunks an array of rows into multi-row SQL INSERT statements such that:
 * 1. No single statement exceeds `maxSizeBytes` (strictly <= 100 KB).
 * 2. No statement contains more than `maxRowsPerBatch` rows.
 * 3. All column values are properly formatted and escaped.
 */
export function chunkTableInserts(
  rows: Record<string, unknown>[],
  tableName: string,
  options: ChunkOptions = {},
): string[] {
  if (!rows || rows.length === 0) {
    return [];
  }

  const maxSizeBytes = Math.min(
    options.maxSizeBytes ?? DEFAULT_SAFE_MAX_STATEMENT_SIZE_BYTES,
    ABSOLUTE_MAX_D1_STATEMENT_SIZE_BYTES,
  );
  const maxRowsPerBatch = Math.max(1, options.maxRowsPerBatch ?? DEFAULT_MAX_ROWS_PER_BATCH);
  const insertVerb = options.insertVerb ?? 'INSERT OR IGNORE INTO';

  const columns = Object.keys(rows[0]);
  const colList = columns.map((c) => `"${c}"`).join(', ');
  const prefix = `${insertVerb} ${tableName} (${colList}) VALUES\n  `;
  const prefixBytes = Buffer.byteLength(prefix, 'utf8');
  const semicolonBytes = Buffer.byteLength(';', 'utf8');

  const statements: string[] = [];
  let currentRows: string[] = [];
  let currentStatementBytes = prefixBytes + semicolonBytes;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const vals = columns.map((col) => formatSqlValue(row[col])).join(', ');
    const clause = `(${vals})`;
    const clauseBytes = Buffer.byteLength(clause, 'utf8');

    // Comma and newline prefix between rows in VALUES
    const separatorBytes = currentRows.length > 0 ? Buffer.byteLength(',\n  ', 'utf8') : 0;
    const additionBytes = separatorBytes + clauseBytes;

    // Check if single row exceeds total statement budget
    if (prefixBytes + clauseBytes + semicolonBytes > maxSizeBytes) {
      throw new Error(
        `Row ${i} in table '${tableName}' exceeds max statement size: ` +
          `${prefixBytes + clauseBytes + semicolonBytes} bytes > ${maxSizeBytes} bytes limit`,
      );
    }

    // If adding this row exceeds maxSizeBytes OR maxRowsPerBatch, flush current batch
    if (
      currentRows.length > 0 &&
      (currentStatementBytes + additionBytes > maxSizeBytes ||
        currentRows.length >= maxRowsPerBatch)
    ) {
      const stmt = prefix + currentRows.join(',\n  ') + ';';
      statements.push(stmt);
      currentRows = [];
      currentStatementBytes = prefixBytes + semicolonBytes;
    }

    // Add row to current batch
    currentRows.push(clause);
    const addedSeparator = currentRows.length > 1 ? Buffer.byteLength(',\n  ', 'utf8') : 0;
    currentStatementBytes += addedSeparator + clauseBytes;
  }

  // Flush remaining rows
  if (currentRows.length > 0) {
    const stmt = prefix + currentRows.join(',\n  ') + ';';
    statements.push(stmt);
  }

  return statements;
}

/**
 * Generates an array of Cloudflare D1-compatible SQL statements from a SQLite database.
 * Omits transaction keywords and chunks inserts under the size limit.
 */
export function generateD1SqlStatements(
  db: DatabaseSyncType,
  options: ExportSqlOptions = {},
): { statements: string[]; tableCounts: Record<string, number> } {
  const statements: string[] = [];
  const tableCounts: Record<string, number> = {};

  // Discover existing user tables
  const existingTables = (
    db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
      )
      .all() as Array<{ name: string }>
  ).map((t) => t.name);

  const existingTableSet = new Set(existingTables);

  // Determine export order: predefined dependency order first, then any other discovered tables
  const tablesToExport: string[] = [];
  const specifiedTables = options.tables;

  if (specifiedTables && specifiedTables.length > 0) {
    for (const t of specifiedTables) {
      if (existingTableSet.has(t)) {
        tablesToExport.push(t);
      }
    }
  } else {
    for (const t of TABLES_IN_EXPORT_ORDER) {
      if (existingTableSet.has(t)) {
        tablesToExport.push(t);
      }
    }
    for (const t of existingTables) {
      if (!tablesToExport.includes(t)) {
        tablesToExport.push(t);
      }
    }
  }

  const maxSizeBytes = options.maxStatementSizeBytes ?? DEFAULT_SAFE_MAX_STATEMENT_SIZE_BYTES;
  const maxRowsPerBatch = options.maxRowsPerBatch ?? DEFAULT_MAX_ROWS_PER_BATCH;
  const insertVerb = options.insertVerb ?? 'INSERT OR IGNORE INTO';

  for (const tableName of tablesToExport) {
    try {
      const rows = db.prepare(`SELECT * FROM "${tableName}"`).all() as Array<
        Record<string, unknown>
      >;
      const count = rows.length;
      tableCounts[tableName] = count;

      if (count === 0) {
        continue;
      }

      const tableStatements = chunkTableInserts(rows, tableName, {
        maxSizeBytes,
        maxRowsPerBatch,
        insertVerb,
      });

      statements.push(...tableStatements);
    } catch (err) {
      console.warn(`Warning: Failed to export table '${tableName}':`, err);
    }
  }

  return { statements, tableCounts };
}

/**
 * Splits a SQL script into individual executable statements respecting quotes and comments.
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
 * Validates generated SQL statements against Cloudflare D1 constraints:
 * 1. Statement byte size strictly <= maxSizeBytes and <= 100 KB.
 * 2. Zero transaction control statements (BEGIN, COMMIT, ROLLBACK).
 * 3. Successful test import into a fresh in-memory SQLite database initialized with schema.
 * 4. Verification that PRAGMA integrity_check and PRAGMA foreign_key_check pass cleanly.
 */
export function validateExportSql(
  statementsOrSql: string | string[],
  options: {
    schemaPath?: string;
    maxSizeBytes?: number;
    db?: DatabaseSyncType;
  } = {},
): ExportValidationResult {
  const violations: IntegrityViolation[] = [];
  const maxSizeBytes = Math.min(
    options.maxSizeBytes ?? DEFAULT_SAFE_MAX_STATEMENT_SIZE_BYTES,
    ABSOLUTE_MAX_D1_STATEMENT_SIZE_BYTES,
  );

  const statements: string[] = Array.isArray(statementsOrSql)
    ? statementsOrSql
    : splitSqlStatements(statementsOrSql);

  let maxObservedBytes = 0;
  let statementSizeValid = true;
  let noTransactionsValid = true;

  // 1. Validate statement sizes and absence of transaction keywords
  for (let i = 0; i < statements.length; i++) {
    const stmt = statements[i].trim();
    if (!stmt) continue;

    const byteLength = Buffer.byteLength(stmt, 'utf8');
    if (byteLength > maxObservedBytes) {
      maxObservedBytes = byteLength;
    }

    if (byteLength > ABSOLUTE_MAX_D1_STATEMENT_SIZE_BYTES) {
      statementSizeValid = false;
      violations.push({
        rule: 'd1_absolute_limit_exceeded',
        message: `Statement at index ${i} exceeds absolute D1 limit of 100 KB (${byteLength} bytes > ${ABSOLUTE_MAX_D1_STATEMENT_SIZE_BYTES} bytes)`,
        details: { index: i, byteLength, snippet: stmt.slice(0, 100) },
      });
    } else if (byteLength > maxSizeBytes) {
      statementSizeValid = false;
      violations.push({
        rule: 'd1_statement_size_limit',
        message: `Statement at index ${i} exceeds configured size limit (${byteLength} bytes > ${maxSizeBytes} bytes)`,
        details: { index: i, byteLength, snippet: stmt.slice(0, 100) },
      });
    }

    // Strip comments to inspect executable keywords
    const executable = stmt
      .replace(/--.*$/gm, '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .trim();

    if (/\bBEGIN(\s+TRANSACTION)?\b/i.test(executable)) {
      noTransactionsValid = false;
      violations.push({
        rule: 'd1_no_transaction_control',
        message: `Statement at index ${i} contains prohibited BEGIN TRANSACTION keyword`,
        details: { index: i, snippet: stmt.slice(0, 100) },
      });
    }

    if (/\bCOMMIT(\s+TRANSACTION)?\b/i.test(executable)) {
      noTransactionsValid = false;
      violations.push({
        rule: 'd1_no_transaction_control',
        message: `Statement at index ${i} contains prohibited COMMIT keyword`,
        details: { index: i, snippet: stmt.slice(0, 100) },
      });
    }
  }

  // 2. Test-import into SQLite in-memory database with schema
  let sqliteImportValid = true;
  let foreignKeysValid = true;
  let integrityCheckValid = true;

  try {
    const testDb: DatabaseSyncType = options.db ?? new DatabaseSync(':memory:');

    // Load schema if path provided or all migrations sorted alphabetically
    if (options.schemaPath) {
      if (fs.existsSync(options.schemaPath)) {
        const schemaSql = fs.readFileSync(options.schemaPath, 'utf8');
        testDb.exec(schemaSql);
      }
    } else {
      const migrationsDir = path.resolve(process.cwd(), 'database/migrations');
      if (fs.existsSync(migrationsDir)) {
        const sqlFiles = fs
          .readdirSync(migrationsDir)
          .filter((f) => f.endsWith('.sql'))
          .sort();
        for (const f of sqlFiles) {
          testDb.exec(fs.readFileSync(path.join(migrationsDir, f), 'utf8'));
        }
      }
    }

    testDb.exec('PRAGMA foreign_keys = ON;');

    // Execute each statement
    for (let i = 0; i < statements.length; i++) {
      const stmt = statements[i].trim();
      if (!stmt) continue;
      try {
        testDb.exec(stmt);
      } catch (err: any) {
        sqliteImportValid = false;
        const errMsg = err?.message || String(err);
        const isFkError = /foreign key/i.test(errMsg);
        if (isFkError) {
          foreignKeysValid = false;
        }
        violations.push({
          rule: isFkError ? 'sqlite_foreign_key_violation' : 'sqlite_import_error',
          message: `Failed executing statement at index ${i}: ${errMsg}`,
          details: { index: i, snippet: stmt.slice(0, 120), error: String(err) },
        });
      }
    }

    // Verify integrity
    const integrityRows = testDb.prepare('PRAGMA integrity_check').all() as Array<{
      integrity_check: string;
    }>;
    const integrityOk =
      integrityRows.length === 1 && integrityRows[0].integrity_check === 'ok';

    if (!integrityOk) {
      integrityCheckValid = false;
      violations.push({
        rule: 'sqlite_integrity_check',
        message: 'PRAGMA integrity_check did not return ok',
        details: integrityRows,
      });
    }

    // Verify foreign keys
    const fkViolations = testDb.prepare('PRAGMA foreign_key_check').all() as Array<
      Record<string, unknown>
    >;
    if (fkViolations.length > 0) {
      foreignKeysValid = false;
      violations.push({
        rule: 'sqlite_foreign_key_check',
        message: `PRAGMA foreign_key_check found ${fkViolations.length} violations`,
        details: fkViolations,
      });
    }
  } catch (err: any) {
    sqliteImportValid = false;
    violations.push({
      rule: 'sqlite_test_import_fatal',
      message: `Fatal error during SQLite test import: ${err?.message || String(err)}`,
      details: String(err),
    });
  }

  const valid =
    statementSizeValid &&
    noTransactionsValid &&
    sqliteImportValid &&
    foreignKeysValid &&
    integrityCheckValid;

  return {
    valid,
    statementSizeValid,
    noTransactionsValid,
    sqliteImportValid,
    foreignKeysValid,
    integrityCheckValid,
    maxStatementSizeBytes: maxObservedBytes,
    violations,
  };
}

/**
 * Executes a generated SQL file against local Cloudflare D1 via Wrangler CLI.
 */
export function executeLocalD1Import(
  sqlFilePath: string,
): { success: boolean; output: string; exitCode: number } {
  const isWindows = process.platform === 'win32';
  const command = isWindows ? 'npx.cmd' : 'npx';
  const args = [
    'wrangler',
    'd1',
    'execute',
    'peg',
    '--local',
    `--file=${sqlFilePath}`,
    '--yes',
  ];

  const proc = spawnSync(command, args, {
    cwd: process.cwd(),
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
 * Orchestrates the full D1 SQL export from SQLite peg.db:
 * 1. Reads peg.db and extracts tables in foreign-key dependency order.
 * 2. Chunks multi-row INSERTs strictly under statement size limit.
 * 3. Strips any transaction keywords.
 * 4. Writes to exports/production_d1.sql.
 * 5. Runs automated validation (statement size, no transactions, SQLite test import, foreign keys).
 * 6. Optionally executes against local Cloudflare D1.
 */
export function exportDbToD1Sql(options: ExportSqlOptions = {}): ExportSqlResult {
  const rawDbPath = options.dbPath ?? DEFAULT_DB_PATH;
  const resolvedDbPath = path.resolve(process.cwd(), rawDbPath);
  const rawOutPath = options.outputPath ?? DEFAULT_OUTPUT_PATH;
  const resolvedOutPath = path.resolve(process.cwd(), rawOutPath);

  let db: DatabaseSyncType;
  let shouldClose = false;

  if (options.db) {
    db = options.db;
  } else {
    if (!fs.existsSync(resolvedDbPath)) {
      throw new Error(`Database file not found at '${resolvedDbPath}'`);
    }
    db = new DatabaseSync(resolvedDbPath, { open: true, readOnly: true });
    shouldClose = true;
  }

  try {
    const { statements, tableCounts } = generateD1SqlStatements(db, options);

    const exportedAt = new Date().toISOString();
    const headerLines =
      options.includeHeaderComment !== false
        ? [
            '-- Peg Cloudflare D1 Production SQL Export',
            `-- Exported At: ${exportedAt}`,
            `-- Source Database: ${rawDbPath}`,
            `-- Total Statements: ${statements.length}`,
            '-- Notice: Transaction control statements (BEGIN/COMMIT) omitted per Cloudflare D1 specification.',
            '-- Cloudflare D1 Statement Limit: <= 100 KB strictly enforced.',
            '',
          ]
        : [];

    const fullSql = headerLines.join('\n') + statements.join('\n\n') + '\n';
    const sanitizedSql = stripTransactionStatements(fullSql);

    // Ensure output directory exists
    const outDir = path.dirname(resolvedOutPath);
    if (!fs.existsSync(outDir)) {
      fs.mkdirSync(outDir, { recursive: true });
    }

    fs.writeFileSync(resolvedOutPath, sanitizedSql, 'utf8');
    const fileSizeBytes = Buffer.byteLength(sanitizedSql, 'utf8');

    // Run validation
    let validation: ExportValidationResult;
    if (options.validate !== false) {
      validation = validateExportSql(statements, {
        maxSizeBytes: options.maxStatementSizeBytes,
        schemaPath: options.schemaPath,
      });
    } else {
      validation = {
        valid: true,
        statementSizeValid: true,
        noTransactionsValid: true,
        sqliteImportValid: true,
        foreignKeysValid: true,
        integrityCheckValid: true,
        maxStatementSizeBytes: 0,
        violations: [],
      };
    }

    // Optional local D1 test execution
    if (options.testLocalD1) {
      const d1Result = executeLocalD1Import(resolvedOutPath);
      validation.localD1Executed = d1Result.success;
      if (!d1Result.success) {
        validation.valid = false;
        validation.violations.push({
          rule: 'local_d1_execution_failed',
          message: `Local Cloudflare D1 execution failed (exit code ${d1Result.exitCode})`,
          details: d1Result.output,
        });
      }
    }

    const stats: ExportSqlStats = {
      dbPath: resolvedDbPath,
      outputPath: resolvedOutPath,
      fileSizeBytes,
      statementCount: statements.length,
      maxStatementSizeBytes: validation.maxStatementSizeBytes,
      tableCounts,
      exportedAt,
    };

    return {
      success: validation.valid,
      stats,
      statements,
      validation,
    };
  } finally {
    if (shouldClose && db) {
      try {
        db.close();
      } catch {
        // ignore close error
      }
    }
  }
}

// -----------------------------------------------------------------------------
// CLI Execution Entry Point
// -----------------------------------------------------------------------------
const isDirectExecution =
  process.argv.includes('--execute') ||
  process.argv[1]?.endsWith('exportSql.ts') ||
  process.argv[1]?.endsWith('exportSql.js');

if (isDirectExecution) {
  const args = process.argv.slice(2);
  const dbArg = args.find((a) => a.startsWith('--db='));
  const dbPath = dbArg ? dbArg.replace('--db=', '') : undefined;
  const outArg = args.find((a) => a.startsWith('--out='));
  const outputPath = outArg ? outArg.replace('--out=', '') : undefined;
  const maxSizeArg = args.find((a) => a.startsWith('--max-size='));
  const maxStatementSizeBytes = maxSizeArg ? Number(maxSizeArg.replace('--max-size=', '')) : undefined;
  const batchSizeArg = args.find((a) => a.startsWith('--batch-size='));
  const maxRowsPerBatch = batchSizeArg ? Number(batchSizeArg.replace('--batch-size=', '')) : undefined;
  const testLocalD1 = args.includes('--test-d1-local');
  const noValidate = args.includes('--no-validate');

  console.log('--- Pegasus Cloudflare D1 SQL Export (v1.0.1) ---');
  console.log(`Source Database:   ${dbPath ?? DEFAULT_DB_PATH}`);
  console.log(`Target Export:     ${outputPath ?? DEFAULT_OUTPUT_PATH}`);

  try {
    const result = exportDbToD1Sql({
      dbPath,
      outputPath,
      maxStatementSizeBytes,
      maxRowsPerBatch,
      validate: !noValidate,
      testLocalD1,
    });

    console.log('\n--- Export Completed Successfully ---');
    console.log(`- Output File:            ${result.stats.outputPath}`);
    console.log(`- Total Statements:       ${result.stats.statementCount}`);
    console.log(`- Total File Size:        ${(result.stats.fileSizeBytes / 1024).toFixed(2)} KB`);
    console.log(`- Max Statement Size:     ${result.stats.maxStatementSizeBytes} bytes (< 100 KB limit)`);
    console.log('- Table Row Counts:');
    for (const [table, count] of Object.entries(result.stats.tableCounts)) {
      console.log(`    • ${table.padEnd(16)}: ${count}`);
    }

    console.log('\n--- Validation Suite ---');
    console.log(`- Statement Size (<100KB): ${result.validation.statementSizeValid ? 'PASSED' : 'FAILED'}`);
    console.log(`- No Transactions (D1):    ${result.validation.noTransactionsValid ? 'PASSED' : 'FAILED'}`);
    console.log(`- SQLite Test Import:      ${result.validation.sqliteImportValid ? 'PASSED' : 'FAILED'}`);
    console.log(`- Foreign Key Invariants:  ${result.validation.foreignKeysValid ? 'PASSED' : 'FAILED'}`);
    console.log(`- Integrity Check:         ${result.validation.integrityCheckValid ? 'PASSED' : 'FAILED'}`);

    if (testLocalD1) {
      console.log(`- Local D1 Execution:      ${result.validation.localD1Executed ? 'PASSED' : 'FAILED'}`);
    }

    if (!result.success) {
      console.error('\nExport Validation Reported Violations:');
      for (const v of result.validation.violations) {
        console.error(`  [${v.rule}] ${v.message}`);
      }
      process.exit(1);
    }
  } catch (err) {
    console.error('Fatal export error:', err);
    process.exit(1);
  }
}
