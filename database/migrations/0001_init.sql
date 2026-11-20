-- Peg SQLite Schema Migration 0001_init.sql
-- Master schema initialization for Cloudflare D1 / SQLite 3
-- NOTE: No transaction control statements (BEGIN TRANSACTION / COMMIT) per Cloudflare D1 requirements.

-- 1. zones: Mumbai Metropolitan Region nightlife zones
CREATE TABLE IF NOT EXISTS zones (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  grp TEXT NOT NULL,
  center_lat REAL NOT NULL,
  center_lng REAL NOT NULL,
  polygon_geojson TEXT,
  status TEXT NOT NULL DEFAULT 'active'
);

-- 2. pipeline_runs: Data pipeline ingestion and verification executions
CREATE TABLE IF NOT EXISTS pipeline_runs (
  id TEXT PRIMARY KEY NOT NULL,
  stage TEXT NOT NULL,
  target_zone TEXT,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT,
  status TEXT NOT NULL DEFAULT 'running',
  records_extracted INTEGER DEFAULT 0,
  records_verified INTEGER DEFAULT 0,
  records_quarantined INTEGER DEFAULT 0,
  stats_json TEXT,
  error_message TEXT
);

-- 3. sources: External data provider and provenance registry
CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  url TEXT,
  reliability_score REAL DEFAULT 1.0,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 4. tags: Categorical discovery and filtering tags
CREATE TABLE IF NOT EXISTS tags (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL UNIQUE,
  category TEXT
);

-- 5. venues: Bars, pubs, taprooms, and restaurants across MMR
CREATE TABLE IF NOT EXISTS venues (
  id TEXT PRIMARY KEY NOT NULL,
  zone_id TEXT NOT NULL REFERENCES zones(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  type TEXT NOT NULL,
  name TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  address TEXT,
  osm_type TEXT,
  osm_id INTEGER,
  website TEXT,
  instagram TEXT,
  price_band TEXT,
  cost_for_two_inr INTEGER,
  tax_profile TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 6. venue_tags: Many-to-many relationship mapping venues to tags
CREATE TABLE IF NOT EXISTS venue_tags (
  venue_id TEXT NOT NULL REFERENCES venues(id) ON UPDATE CASCADE ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tags(id) ON UPDATE CASCADE ON DELETE CASCADE,
  PRIMARY KEY (venue_id, tag_id)
);

-- 7. venue_hours: Operating hours per day of week (minutes from 00:00 Asia/Kolkata)
CREATE TABLE IF NOT EXISTS venue_hours (
  id TEXT PRIMARY KEY NOT NULL,
  venue_id TEXT NOT NULL REFERENCES venues(id) ON UPDATE CASCADE ON DELETE CASCADE,
  dow INTEGER NOT NULL CHECK (dow >= 0 AND dow <= 6),
  open_min INTEGER NOT NULL CHECK (open_min >= 0 AND open_min < 1440),
  close_min INTEGER NOT NULL,
  source_type TEXT,
  source_ref TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  verified_at TEXT
);

-- 8. menu_items: Itemized drink and food offerings with price and tax metadata
CREATE TABLE IF NOT EXISTS menu_items (
  id TEXT PRIMARY KEY NOT NULL,
  venue_id TEXT NOT NULL REFERENCES venues(id) ON UPDATE CASCADE ON DELETE CASCADE,
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  brand TEXT,
  serving TEXT,
  volume_ml INTEGER,
  price_inr INTEGER NOT NULL CHECK (price_inr >= 0),
  price_includes_tax INTEGER NOT NULL DEFAULT 0 CHECK (price_includes_tax IN (0, 1)),
  is_signature INTEGER NOT NULL DEFAULT 0 CHECK (is_signature IN (0, 1)),
  source_type TEXT,
  source_ref TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  confidence REAL DEFAULT 1.0,
  verified_at TEXT,
  verified_by TEXT,
  run_id TEXT REFERENCES pipeline_runs(id) ON UPDATE CASCADE ON DELETE SET NULL
);

-- 9. happy_hours: Special pricing rules and recurring discount windows
CREATE TABLE IF NOT EXISTS happy_hours (
  id TEXT PRIMARY KEY NOT NULL,
  venue_id TEXT NOT NULL REFERENCES venues(id) ON UPDATE CASCADE ON DELETE CASCADE,
  dow_mask INTEGER NOT NULL,
  start_min INTEGER NOT NULL CHECK (start_min >= 0 AND start_min < 1440),
  end_min INTEGER NOT NULL,
  rule_type TEXT NOT NULL,
  applies_category TEXT,
  rule_json TEXT,
  summary TEXT,
  source_type TEXT,
  source_ref TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  verified_at TEXT
);

-- 10. corrections: Turnstile-submitted community crowd corrections
CREATE TABLE IF NOT EXISTS corrections (
  id TEXT PRIMARY KEY NOT NULL,
  venue_id TEXT REFERENCES venues(id) ON UPDATE CASCADE ON DELETE SET NULL,
  field TEXT NOT NULL,
  proposed_json TEXT NOT NULL,
  note TEXT,
  contact TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  ip_hash TEXT
);

-- 11. dry_days: Government-mandated dry days in Maharashtra
CREATE TABLE IF NOT EXISTS dry_days (
  date TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'all',
  note TEXT NOT NULL,
  source_url TEXT,
  PRIMARY KEY (date, scope)
);

-- 12. meta: Key-value system configuration and metadata
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);

-- Indexes for query optimization and foreign key performance
CREATE INDEX IF NOT EXISTS idx_venues_zone ON venues (zone_id, status);
CREATE INDEX IF NOT EXISTS idx_venues_status ON venues (status);
CREATE INDEX IF NOT EXISTS idx_venue_hours_venue ON venue_hours (venue_id, dow);
CREATE INDEX IF NOT EXISTS idx_menu_venue ON menu_items (venue_id, status);
CREATE INDEX IF NOT EXISTS idx_menu_category ON menu_items (category);
CREATE INDEX IF NOT EXISTS idx_happy_hours_venue ON happy_hours (venue_id, status);
CREATE INDEX IF NOT EXISTS idx_venue_tags_tag ON venue_tags (tag_id);
CREATE INDEX IF NOT EXISTS idx_corrections_venue ON corrections (venue_id, status);
CREATE INDEX IF NOT EXISTS idx_pipeline_runs_stage ON pipeline_runs (stage, status);
