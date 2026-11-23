import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';
import { runBuildDbStage, derivePriceBand, isVenueVerified } from './buildDb';
import { runIntegritySuite } from './integrity';
import type {
  DraftVenue,
  ReconciledEligibleItem,
  CandidateMenuItemValue,
  CandidateHoursBlock,
  CandidateHappyHourValue,
  CandidateTaxHintValue,
} from './types';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite');

describe('pipeline/buildDb.ts (Stage S6)', () => {
  const tempDbPath = path.resolve(process.cwd(), 'database/test_peg_s6.db');
  const tempSqlPath = path.resolve(process.cwd(), 'database/test_peg_s6.sql');

  afterEach(() => {
    if (fs.existsSync(tempDbPath)) {
      try {
        fs.unlinkSync(tempDbPath);
      } catch {
        // Ignore unlink error
      }
    }
    if (fs.existsSync(tempSqlPath)) {
      try {
        fs.unlinkSync(tempSqlPath);
      } catch {
        // Ignore unlink error
      }
    }
  });

  const mockVenues: DraftVenue[] = [
    {
      id: '01ARZ3NDEKTSV4RRFFQ69G5F10',
      zone_id: 'bandra',
      type: 'pub',
      name: 'Doolally Taproom Bandra',
      lat: 19.055,
      lng: 72.836,
      address: 'Shop 5, Bandra West, Mumbai',
      osm_type: 'node',
      osm_id: 111111,
      website: 'https://doolally.in',
      instagram: 'doolally',
      price_band: null,
      cost_for_two_inr: null,
      tax_profile: 'unknown',
      status: 'draft', // Starts as draft, has eligible facts -> should be promoted
      tags: [
        { id: 'craft_beer', label: 'Craft Beer', kind: 'feature' },
        { id: 'pet_friendly', label: 'Pet Friendly', kind: 'vibe' },
      ],
      hours: [],
      happy_hours: [],
      menu: [],
    },
    {
      id: '01ARZ3NDEKTSV4RRFFQ69G5F20',
      zone_id: 'bandra',
      type: 'bar',
      name: 'Unverified Mystery Bar',
      lat: 19.056,
      lng: 72.837,
      address: 'Bandra West, Mumbai',
      osm_type: 'node',
      osm_id: 222222,
      website: null,
      instagram: null,
      price_band: null,
      cost_for_two_inr: null,
      tax_profile: 'unknown',
      status: 'draft', // Draft with NO eligible facts -> must be excluded!
      tags: [],
      hours: [],
      happy_hours: [],
      menu: [],
    },
    {
      id: '01ARZ3NDEKTSV4RRFFQ69G5F30',
      zone_id: 'lower-parel',
      type: 'brewery',
      name: 'Toit Lower Parel',
      lat: 18.995,
      lng: 72.83,
      address: 'Mathuradas Mill Compound, Lower Parel',
      osm_type: 'way',
      osm_id: 333333,
      website: 'https://toit.in',
      instagram: 'toitbrewpub',
      price_band: 2,
      cost_for_two_inr: 1800,
      tax_profile: 'standalone',
      status: 'active', // Explicitly active
      tags: [{ id: 'microbrewery', label: 'Microbrewery', kind: 'feature' }],
      hours: [],
      happy_hours: [],
      menu: [],
    },
  ];

  const mockEligibleItems: ReconciledEligibleItem[] = [
    {
      id: '01ARZ3NDEKTSV4RRFFQ69G5M01',
      venue_ref: 'osm:node/111111',
      venue_id: '01ARZ3NDEKTSV4RRFFQ69G5F10',
      venue_name: 'Doolally Taproom Bandra',
      field: 'menu_item',
      item_key: 'beer:belgian wit:pint',
      value: {
        category: 'beer',
        name: 'Belgian Wit',
        brand: 'Doolally',
        serving: 'pint',
        volume_ml: 473,
        price_inr: 395,
        includes_tax: true,
        is_signature: true,
      } as CandidateMenuItemValue,
      sources: [
        {
          kind: 'url',
          ref: 'https://doolally.in/menu',
          snippet: 'Belgian Wit Pint 473ml Rs. 395 incl tax',
          captured_at: '2026-11-23T12:00:00Z',
          source_type: 'venue_official',
        },
      ],
      confidence: 1.0,
      status: 'eligible',
      verified_at: '2026-11-23T15:00:00Z',
      verified_by: 'reconciler',
      reconciled_at: '2026-11-23T15:00:00Z',
    },
    {
      id: '01ARZ3NDEKTSV4RRFFQ69G5H01',
      venue_ref: 'osm:node/111111',
      venue_id: '01ARZ3NDEKTSV4RRFFQ69G5F10',
      venue_name: 'Doolally Taproom Bandra',
      field: 'hours',
      item_key: 'dow:4',
      value: {
        dow: 4, // Friday
        open_min: 720, // 12:00 PM
        close_min: 1530, // 01:30 AM next day
      } as CandidateHoursBlock,
      sources: [
        {
          kind: 'url',
          ref: 'https://doolally.in/contact',
          snippet: 'Fri 12:00 PM - 01:30 AM',
          captured_at: '2026-11-23T12:00:00Z',
          source_type: 'venue_official',
        },
      ],
      confidence: 1.0,
      status: 'eligible',
      verified_at: '2026-11-23T15:00:00Z',
      verified_by: 'reconciler',
      reconciled_at: '2026-11-23T15:00:00Z',
    },
    {
      id: '01ARZ3NDEKTSV4RRFFQ69G5P01',
      venue_ref: 'osm:node/111111',
      venue_id: '01ARZ3NDEKTSV4RRFFQ69G5F10',
      venue_name: 'Doolally Taproom Bandra',
      field: 'happy_hours',
      item_key: 'hh:31:720-1140',
      value: {
        dow_mask: 31, // Mon-Fri
        start_min: 720,
        end_min: 1140, // 7:00 PM
        rule: { type: 'percent_off', percent: 20 },
        summary: '20% off all taps Mon-Fri 12pm-7pm',
        applies_category: 'beer',
      } as CandidateHappyHourValue,
      sources: [
        {
          kind: 'url',
          ref: 'https://doolally.in/offers',
          snippet: 'Happy hours Mon-Fri 12-7 20% off taps',
          captured_at: '2026-11-23T12:00:00Z',
          source_type: 'venue_official',
        },
      ],
      confidence: 1.0,
      status: 'eligible',
      verified_at: '2026-11-23T15:00:00Z',
      verified_by: 'reconciler',
      reconciled_at: '2026-11-23T15:00:00Z',
    },
    {
      id: '01ARZ3NDEKTSV4RRFFQ69G5C01',
      venue_ref: 'osm:node/111111',
      venue_id: '01ARZ3NDEKTSV4RRFFQ69G5F10',
      venue_name: 'Doolally Taproom Bandra',
      field: 'cost_for_two',
      value: 1500,
      sources: [
        {
          kind: 'url',
          ref: 'https://directory.com/doolally',
          snippet: 'Cost for two: ₹1500',
          captured_at: '2026-11-23T12:00:00Z',
          source_type: 'listing_directory',
        },
      ],
      confidence: 0.9,
      status: 'eligible',
      verified_at: '2026-11-23T15:00:00Z',
      verified_by: 'reconciler',
      reconciled_at: '2026-11-23T15:00:00Z',
    },
    {
      id: '01ARZ3NDEKTSV4RRFFQ69G5T01',
      venue_ref: 'osm:node/111111',
      venue_id: '01ARZ3NDEKTSV4RRFFQ69G5F10',
      venue_name: 'Doolally Taproom Bandra',
      field: 'tax_profile',
      value: {
        profile: 'standalone',
        hint: '10% VAT on alcohol, 5% GST on food',
      } as CandidateTaxHintValue,
      sources: [
        {
          kind: 'url',
          ref: 'https://doolally.in/menu',
          snippet: 'Taxes: 10% VAT on liquor, 5% GST',
          captured_at: '2026-11-23T12:00:00Z',
          source_type: 'venue_official',
        },
      ],
      confidence: 1.0,
      status: 'eligible',
      verified_at: '2026-11-23T15:00:00Z',
      verified_by: 'reconciler',
      reconciled_at: '2026-11-23T15:00:00Z',
    },
  ];

  describe('derivePriceBand', () => {
    it('correctly maps cost for two to price bands 1 through 4', () => {
      expect(derivePriceBand(800)).toBe('1');
      expect(derivePriceBand(1000)).toBe('1');
      expect(derivePriceBand(1500)).toBe('2');
      expect(derivePriceBand(2000)).toBe('2');
      expect(derivePriceBand(2500)).toBe('3');
      expect(derivePriceBand(3500)).toBe('3');
      expect(derivePriceBand(4000)).toBe('4');
      expect(derivePriceBand(null)).toBeNull();
      expect(derivePriceBand(0)).toBeNull();
    });
  });

  describe('isVenueVerified', () => {
    it('treats explicitly active, published, or verified venues as verified', () => {
      expect(isVenueVerified({ status: 'active' } as DraftVenue, [])).toBe(true);
      expect(isVenueVerified({ status: 'published' } as DraftVenue, [])).toBe(true);
      expect(isVenueVerified({ status: 'verified' as any } as DraftVenue, [])).toBe(true);
    });

    it('promotes draft venue if it has verified eligible facts', () => {
      expect(isVenueVerified({ status: 'draft' } as DraftVenue, [mockEligibleItems[0]])).toBe(true);
    });

    it('rejects draft venue if it has zero eligible facts', () => {
      expect(isVenueVerified({ status: 'draft' } as DraftVenue, [])).toBe(false);
    });
  });

  describe('runBuildDbStage execution', () => {
    it('creates fresh database in-memory and compiles verified data', () => {
      const result = runBuildDbStage({
        inMemory: true,
        venues: mockVenues,
        eligibleItems: mockEligibleItems,
      });

      expect(result.success).toBe(true);
      expect(result.stats.venuesInserted).toBe(2); // Doolally (promoted) and Toit (active)
      expect(result.stats.venuesDraftSkipped).toBe(1); // Mystery Bar skipped
      expect(result.stats.menuItemsInserted).toBe(1);
      expect(result.stats.hoursInserted).toBe(1);
      expect(result.stats.happyHoursInserted).toBe(1);
      expect(result.stats.tagsInserted).toBeGreaterThanOrEqual(2);
      expect(result.stats.zonesInserted).toBeGreaterThan(0);
      expect(result.stats.dataVersion).toBe(1);
      expect(result.stats.maxStatementSizeBytes).toBeLessThan(102400);

      // Verify integrity check ran and passed
      expect(result.integrity).toBeDefined();
      expect(result.integrity?.success).toBe(true);
      expect(result.integrity?.zeroDraftRowsPassed).toBe(true);
      expect(result.integrity?.foreignKeyCheckPassed).toBe(true);
    });

    it('writes SQLite database file and companion D1 SQL export to disk', () => {
      const result = runBuildDbStage({
        dbPath: tempDbPath,
        sqlDumpPath: tempSqlPath,
        venues: mockVenues,
        eligibleItems: mockEligibleItems,
      });

      expect(result.success).toBe(true);
      expect(fs.existsSync(tempDbPath)).toBe(true);
      expect(fs.existsSync(tempSqlPath)).toBe(true);

      // Verify file is readable with DatabaseSync
      const readDb = new DatabaseSync(tempDbPath);
      const venues = readDb
        .prepare('SELECT id, name, status, cost_for_two_inr, price_band, tax_profile FROM venues;')
        .all() as Array<{
        id: string;
        name: string;
        status: string;
        cost_for_two_inr: number;
        price_band: string;
        tax_profile: string;
      }>;

      expect(venues).toHaveLength(2);

      const doolally = venues.find((v) => v.id === '01ARZ3NDEKTSV4RRFFQ69G5F10');
      expect(doolally).toBeDefined();
      expect(doolally?.status).toBe('active'); // Must be active, never draft
      expect(doolally?.cost_for_two_inr).toBe(1500); // Updated from eligible fact
      expect(doolally?.price_band).toBe('2'); // Derived from 1500
      expect(doolally?.tax_profile).toBe('standalone'); // Updated from eligible fact

      // Ensure zero draft rows across all tables
      const draftVenues = readDb
        .prepare("SELECT COUNT(*) as c FROM venues WHERE status = 'draft';")
        .get() as { c: number };
      expect(draftVenues.c).toBe(0);

      const draftMenu = readDb
        .prepare("SELECT COUNT(*) as c FROM menu_items WHERE status = 'draft';")
        .get() as { c: number };
      expect(draftMenu.c).toBe(0);

      // Verify meta table
      const metaRows = readDb.prepare('SELECT key, value FROM meta;').all() as Array<{
        key: string;
        value: string;
      }>;
      const metaMap = new Map<string, string>();
      metaRows.forEach((r) => metaMap.set(r.key, r.value));

      expect(metaMap.get('dataVersion')).toBe('1');
      expect(metaMap.get('builtAt')).toBeDefined();
      expect(metaMap.get('venueCount')).toBe('2');
      expect(metaMap.get('menuItemCount')).toBe('1');

      // Verify completed S6 pipeline run
      const runRow = readDb
        .prepare("SELECT id, stage, status FROM pipeline_runs WHERE stage = 'S6_BUILD';")
        .get() as { id: string; stage: string; status: string };
      expect(runRow).toBeDefined();
      expect(runRow.status).toBe('completed');

      readDb.close();

      // Verify SQL dump content adheres to D1 rules
      const sqlContent = fs.readFileSync(tempSqlPath, 'utf8');
      expect(sqlContent).not.toMatch(/\bBEGIN(\s+TRANSACTION)?\b/i);
      expect(sqlContent).not.toMatch(/\bCOMMIT\b/i);
      expect(Buffer.byteLength(sqlContent, 'utf8')).toBeGreaterThan(0);
    });

    it('respects targetZones option to filter compiled scope', () => {
      const result = runBuildDbStage({
        inMemory: true,
        venues: mockVenues,
        eligibleItems: mockEligibleItems,
        targetZones: ['bandra'], // Excludes lower-parel
      });

      expect(result.success).toBe(true);
      expect(result.stats.venuesInserted).toBe(1); // Only Doolally (Bandra)
    });

    it('increments dataVersion on sequential builds', () => {
      // First build
      runBuildDbStage({
        dbPath: tempDbPath,
        venues: mockVenues,
        eligibleItems: mockEligibleItems,
        runIntegrityCheck: false,
      });

      // Second build on existing DB
      const result2 = runBuildDbStage({
        dbPath: tempDbPath,
        venues: mockVenues,
        eligibleItems: mockEligibleItems,
      });

      expect(result2.success).toBe(true);
      expect(result2.stats.dataVersion).toBe(2); // Sequential build bumps dataVersion to 2
    });

    it('re-verifies that zero draft rows exist in generated peg.db', () => {
      const result = runBuildDbStage({
        inMemory: true,
        venues: mockVenues,
        eligibleItems: mockEligibleItems,
      });

      expect(result.integrity?.zeroDraftRowsPassed).toBe(true);
      expect(result.integrity?.stats.draftRowsCount).toBe(0);
    });

    it('rejects unpriced menu items (price_inr is null or negative) per Rule G1', () => {
      const unpricedEligible: ReconciledEligibleItem = {
        id: '01ARZ3NDEKTSV4RRFFQ69G5M99',
        venue_ref: 'osm:node/111111',
        venue_id: '01ARZ3NDEKTSV4RRFFQ69G5F10',
        field: 'menu_item',
        value: {
          category: 'whisky',
          name: 'Rare Malt (Market Price)',
          price_inr: null,
          includes_tax: null,
        } as unknown as CandidateMenuItemValue,
        sources: [
          {
            kind: 'url',
            ref: 'https://doolally.in/menu',
            snippet: 'Rare Malt - Market Price',
            captured_at: '2026-11-23T12:00:00Z',
          },
        ],
        confidence: 1.0,
        status: 'eligible',
        verified_at: '2026-11-23T15:00:00Z',
        verified_by: 'reconciler',
        reconciled_at: '2026-11-23T15:00:00Z',
      };

      const result = runBuildDbStage({
        inMemory: true,
        venues: [mockVenues[0]],
        eligibleItems: [unpricedEligible],
      });

      expect(result.success).toBe(true);
      expect(result.stats.menuItemsInserted).toBe(0); // Unpriced item must not be inserted
    });

    it('gracefully skips candidate venues with non-existent zone_id', () => {
      const invalidZoneVenue: DraftVenue = {
        ...mockVenues[0],
        id: '01ARZ3NDEKTSV4RRFFQ69G5F98',
        zone_id: 'non_existent_zone_xyz',
      };

      const result = runBuildDbStage({
        inMemory: true,
        venues: [invalidZoneVenue],
        eligibleItems: mockEligibleItems,
      });

      expect(result.success).toBe(true);
      expect(result.stats.venuesInserted).toBe(0); // Safely skipped, not inserted
    });

    it('throws descriptive error if migration file is missing', () => {
      expect(() => {
        runBuildDbStage({
          inMemory: true,
          migrationFilePath: 'non_existent_migration.sql',
        });
      }).toThrow('Schema migration file not found');
    });
  });
});
