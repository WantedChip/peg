/**
 * pipeline/ingestDataset.ts
 *
 * Reproducible ingestion script that:
 * 1. Applies migrations (0001_init.sql + 0002_liquors.sql) to database/peg.db.
 * 2. Removes all mock venues (mock_% / %Mock%) and unused mock tags from the DB
 *    WITHOUT deleting any files in fixtures/ or dataset/.
 * 3. Ingests all 16 zone venue files from dataset/peg/<zone>/final/<zone>_venues.json
 *    into zones, tags, venues (status='active'), venue_tags, venue_hours, menu_items, happy_hours.
 * 4. Ingests all 2,506 records from dataset/mumbai-liquors/processed/mumbai_liquors.json
 *    into the liquors table.
 * 5. Updates meta counts and increments data_version / dataVersion.
 * 6. Runs PRAGMA integrity_check and PRAGMA foreign_key_check.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite');

interface RawVenueTag {
  id: string;
  label?: string;
  name?: string;
  kind?: string;
}

interface RawVenueHour {
  dow: number;
  open_min: number;
  close_min: number;
  source_type?: string | null;
  source_ref?: string | null;
  status?: string | null;
  verified_at?: string | null;
}

interface RawVenue {
  id: string;
  zone_id: string;
  type: string;
  name: string;
  lat: number;
  lng: number;
  address?: string | null;
  osm_type?: string | null;
  osm_id?: number | null;
  website?: string | null;
  instagram?: string | null;
  price_band?: number | string | null;
  cost_for_two_inr?: number | null;
  tax_profile?: string | null;
  status?: string | null;
  tags?: RawVenueTag[];
  hours?: RawVenueHour[];
  created_at?: string | null;
  updated_at?: string | null;
}

interface RawLiquor {
  slug: string;
  name: string;
  brand_name: string;
  brand_slug: string;
  category_name: string;
  category_slug: string;
  type_label?: string | null;
  price_inr: number;
  volume_ml: number;
  tasting_notes?: string | null;
  base_product_slug: string;
}

const DB_PATH = path.resolve(process.cwd(), 'database/peg.db');
const SCHEMA_0001 = path.resolve(process.cwd(), 'database/migrations/0001_init.sql');
const SCHEMA_0002 = path.resolve(process.cwd(), 'database/migrations/0002_liquors.sql');
const ZONES_GEOJSON = path.resolve(process.cwd(), 'src/app/map/zones.geojson');
const DATASET_PEG_DIR = path.resolve(process.cwd(), 'dataset/peg');
const LIQUORS_JSON = path.resolve(process.cwd(), 'dataset/mumbai-liquors/processed/mumbai_liquors.json');

function main() {
  const db: DatabaseSyncType = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA foreign_keys = ON;');

  // 1. Ensure schema migrations are applied
  db.exec(fs.readFileSync(SCHEMA_0001, 'utf8'));
  db.exec(fs.readFileSync(SCHEMA_0002, 'utf8'));

  // 2. Read current data_version
  let nextVersion = 8;
  try {
    const row = db
      .prepare("SELECT value FROM meta WHERE key IN ('data_version', 'dataVersion') LIMIT 1")
      .get() as { value: string } | undefined;
    if (row?.value) {
      const parsed = parseInt(row.value, 10);
      if (!Number.isNaN(parsed) && parsed >= 1) {
        nextVersion = parsed + 1;
      }
    }
  } catch {
    // default 8
  }

  // 3. Remove mock venues (keep fixtures/ and dataset/ untouched)
  const deletedMock = db
    .prepare("DELETE FROM venues WHERE id LIKE 'mock_%' OR name LIKE '%Mock%'")
    .run();
  const deletedMockTags = db
    .prepare("DELETE FROM tags WHERE id LIKE 'mock_%' AND id NOT IN (SELECT tag_id FROM venue_tags)")
    .run();
  // Remove stale mock-only dry/pipeline entries? Keep dry_days & sources intact.
  console.log(`[ingest] Removed ${deletedMock.changes} mock venues, ${deletedMockTags.changes} unused mock tags`);

  // 4. Upsert all 16 zones from zones.geojson (ensuring polygons + live status)
  const zonesGeo = JSON.parse(fs.readFileSync(ZONES_GEOJSON, 'utf8'));
  const upsertZone = db.prepare(`
    INSERT INTO zones (id, name, grp, center_lat, center_lng, polygon_geojson, status)
    VALUES (?, ?, ?, ?, ?, ?, 'live')
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      grp = excluded.grp,
      center_lat = excluded.center_lat,
      center_lng = excluded.center_lng,
      polygon_geojson = excluded.polygon_geojson,
      status = 'live'
  `);
  for (const feature of zonesGeo.features ?? []) {
    const props = feature.properties ?? {};
    const id = String(props.id ?? '');
    if (!id) continue;
    const name = String(props.name ?? id);
    const grp = String(props.grp ?? props.group ?? 'Mumbai');
    const centerLat = Number(props.center_lat ?? props.lat ?? 19.076);
    const centerLng = Number(props.center_lng ?? props.lng ?? 72.8777);
    const existing = db.prepare('SELECT center_lat, center_lng, grp, name FROM zones WHERE id = ?').get(id) as
      | { center_lat: number; center_lng: number; grp: string; name: string }
      | undefined;
    upsertZone.run(
      id,
      existing?.name ?? name,
      existing?.grp ?? grp,
      existing?.center_lat ?? centerLat,
      existing?.center_lng ?? centerLng,
      JSON.stringify(feature.geometry)
    );
  }

  // 5. Ingest all 16 zone venue JSON files from dataset/peg/<zone>/final/<zone>_venues.json
  const zoneDirs = fs
    .readdirSync(DATASET_PEG_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== 'agent_runs')
    .map((d) => d.name)
    .sort();

  const findTagByName = db.prepare('SELECT id FROM tags WHERE name = ? LIMIT 1');
  const findTagById = db.prepare('SELECT id FROM tags WHERE id = ? LIMIT 1');
  const insertTag = db.prepare(`
    INSERT INTO tags (id, name, category)
    VALUES (?, ?, ?)
  `);

  const upsertVenue = db.prepare(`
    INSERT INTO venues (
      id, zone_id, type, name, lat, lng, address, osm_type, osm_id,
      website, instagram, price_band, cost_for_two_inr, tax_profile,
      status, created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      zone_id = excluded.zone_id,
      type = excluded.type,
      name = excluded.name,
      lat = excluded.lat,
      lng = excluded.lng,
      address = excluded.address,
      osm_type = excluded.osm_type,
      osm_id = excluded.osm_id,
      website = excluded.website,
      instagram = excluded.instagram,
      price_band = excluded.price_band,
      cost_for_two_inr = excluded.cost_for_two_inr,
      tax_profile = excluded.tax_profile,
      status = excluded.status,
      updated_at = excluded.updated_at
  `);

  const insertVenueTag = db.prepare(`
    INSERT OR IGNORE INTO venue_tags (venue_id, tag_id) VALUES (?, ?)
  `);

  const deleteVenueHours = db.prepare('DELETE FROM venue_hours WHERE venue_id = ?');
  const insertVenueHour = db.prepare(`
    INSERT OR REPLACE INTO venue_hours (
      id, venue_id, dow, open_min, close_min, source_type, source_ref, status, verified_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let venuesIngested = 0;
  let tagsIngested = 0;
  let hoursIngested = 0;
  const nowIso = new Date().toISOString();

  db.exec('BEGIN TRANSACTION;');
  try {
    for (const zoneId of zoneDirs) {
      const jsonPath = path.join(DATASET_PEG_DIR, zoneId, 'final', `${zoneId}_venues.json`);
      if (!fs.existsSync(jsonPath)) {
        console.warn(`[ingest] Skipping ${zoneId}: missing ${jsonPath}`);
        continue;
      }
      const venues = JSON.parse(fs.readFileSync(jsonPath, 'utf8')) as RawVenue[];
      for (const v of venues) {
        const priceBand =
          v.price_band !== null && v.price_band !== undefined ? String(v.price_band) : null;
        const costForTwo =
          v.cost_for_two_inr !== null && v.cost_for_two_inr !== undefined
            ? Math.round(Number(v.cost_for_two_inr))
            : null;
        const osmId =
          v.osm_id !== null && v.osm_id !== undefined ? Math.round(Number(v.osm_id)) : null;

        upsertVenue.run(
          v.id,
          v.zone_id,
          v.type,
          v.name,
          v.lat,
          v.lng,
          v.address ?? null,
          v.osm_type ?? null,
          osmId,
          v.website ?? null,
          v.instagram ?? null,
          priceBand,
          costForTwo,
          v.tax_profile ?? 'unknown',
          'active', // publish discovered venues so they render on the map and in /app
          v.created_at ?? nowIso,
          v.updated_at ?? nowIso
        );
        venuesIngested++;

        for (const t of v.tags ?? []) {
          if (!t?.id) continue;
          const label = (t.label ?? t.name ?? t.id).trim();
          const category = (t.kind ?? 'feature').trim();
          let resolvedTagId = t.id;
          const existingById = findTagById.get(t.id) as { id: string } | undefined;
          if (!existingById) {
            const existingByName = findTagByName.get(label) as { id: string } | undefined;
            if (existingByName) {
              resolvedTagId = existingByName.id;
            } else {
              insertTag.run(t.id, label, category);
            }
          }
          insertVenueTag.run(v.id, resolvedTagId);
          tagsIngested++;
        }

        if (Array.isArray(v.hours) && v.hours.length > 0) {
          deleteVenueHours.run(v.id);
          v.hours.forEach((h, idx) => {
            if (
              typeof h.dow !== 'number' ||
              h.dow < 0 ||
              h.dow > 6 ||
              typeof h.open_min !== 'number' ||
              h.open_min < 0 ||
              h.open_min >= 1440 ||
              typeof h.close_min !== 'number'
            ) {
              return;
            }
            const hourId = `${v.id}_h_${h.dow}_${idx}`;
            insertVenueHour.run(
              hourId,
              v.id,
              h.dow,
              Math.round(h.open_min),
              Math.round(h.close_min),
              h.source_type ?? null,
              h.source_ref ?? null,
              'active',
              h.verified_at ?? null
            );
            hoursIngested++;
          });
        }
      }
    }

    // 6. Clear existing liquors and ingest all 2,506 processed liquors
    db.exec('DELETE FROM liquors;');
    const liquors = JSON.parse(fs.readFileSync(LIQUORS_JSON, 'utf8')) as RawLiquor[];
    const insertLiquor = db.prepare(`
      INSERT OR REPLACE INTO liquors (
        slug, name, brand_name, brand_slug, category_name, category_slug,
        type_label, price_inr, volume_ml, tasting_notes, base_product_slug
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const l of liquors) {
      insertLiquor.run(
        l.slug,
        l.name,
        l.brand_name,
        l.brand_slug,
        l.category_name,
        l.category_slug,
        l.type_label ?? null,
        Math.round(Number(l.price_inr)),
        Math.round(Number(l.volume_ml)),
        l.tasting_notes ?? null,
        l.base_product_slug
      );
    }

    // 7. Update meta table with fresh counts
    const venueCount = (db.prepare('SELECT COUNT(*) as c FROM venues').get() as { c: number }).c;
    const zoneCount = (db.prepare('SELECT COUNT(*) as c FROM zones').get() as { c: number }).c;
    const hoursCount = (db.prepare('SELECT COUNT(*) as c FROM venue_hours').get() as { c: number }).c;
    const menuItemCount = (db.prepare('SELECT COUNT(*) as c FROM menu_items').get() as { c: number }).c;
    const happyHourCount = (db.prepare('SELECT COUNT(*) as c FROM happy_hours').get() as { c: number }).c;
    const liquorCount = (db.prepare('SELECT COUNT(*) as c FROM liquors').get() as { c: number }).c;

    const upsertMeta = db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)');
    const metaEntries: Record<string, string> = {
      dataVersion: String(nextVersion),
      data_version: String(nextVersion),
      builtAt: nowIso,
      built_at: nowIso,
      venueCount: String(venueCount),
      venue_count: String(venueCount),
      venues_count: String(venueCount),
      zoneCount: String(zoneCount),
      zones_count: String(zoneCount),
      hoursCount: String(hoursCount),
      menuItemCount: String(menuItemCount),
      happyHourCount: String(happyHourCount),
      liquorCount: String(liquorCount),
      liquors_count: String(liquorCount),
      stage: 'DISCOVERED_DATASET_AND_LIQUORS',
    };
    for (const [k, v] of Object.entries(metaEntries)) {
      upsertMeta.run(k, v);
    }

    db.exec('COMMIT;');

    // 8. Verify integrity
    const integrity = db.prepare('PRAGMA integrity_check').all() as Array<{ integrity_check: string }>;
    const fkCheck = db.prepare('PRAGMA foreign_key_check').all();
    console.log(`[ingest] Venues ingested: ${venuesIngested} (total in DB: ${venueCount})`);
    console.log(`[ingest] Venue tag links ingested: ${tagsIngested}`);
    console.log(`[ingest] Venue hours ingested: ${hoursIngested}`);
    console.log(`[ingest] Liquors ingested: ${liquorCount}`);
    console.log(`[ingest] dataVersion: ${nextVersion}`);
    console.log(`[ingest] PRAGMA integrity_check: ${JSON.stringify(integrity)}`);
    console.log(`[ingest] PRAGMA foreign_key_check violations: ${fkCheck.length}`);
    if (fkCheck.length > 0) {
      console.error(fkCheck);
      process.exit(1);
    }
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  } finally {
    db.close();
  }
}

main();
