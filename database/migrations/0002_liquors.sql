-- Peg SQLite Schema Migration 0002_liquors.sql
-- Adds Mumbai state MRP liquor catalog table for /app/mrp
-- NOTE: No transaction control statements per Cloudflare D1 requirements.

CREATE TABLE IF NOT EXISTS liquors (
  slug TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  brand_name TEXT NOT NULL,
  brand_slug TEXT NOT NULL,
  category_name TEXT NOT NULL,
  category_slug TEXT NOT NULL,
  type_label TEXT,
  price_inr INTEGER NOT NULL CHECK (price_inr >= 0),
  volume_ml INTEGER NOT NULL CHECK (volume_ml > 0),
  tasting_notes TEXT,
  base_product_slug TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_liquors_category ON liquors (category_slug);
CREATE INDEX IF NOT EXISTS idx_liquors_brand ON liquors (brand_slug);
CREATE INDEX IF NOT EXISTS idx_liquors_price ON liquors (price_inr);
CREATE INDEX IF NOT EXISTS idx_liquors_base_product ON liquors (base_product_slug);
CREATE INDEX IF NOT EXISTS idx_liquors_name ON liquors (name);
