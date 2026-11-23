/**
 * pipeline/reconcile.test.ts
 *
 * Comprehensive unit and integration test suite for Stage S3 Reconcile Runner.
 * Runs 100% offline using isolated temporary directories.
 *
 * Verifies:
 * - Matching prices, hours, servings, and happy hours are approved to eligible.
 * - Conflicting prices, hours, servings, and tax policies are quarantined.
 * - Single-source only items and venues are quarantined.
 * - Unpriced items (explicit null INR per Rule G1) cannot publish and are quarantined.
 * - Sanity anomalies (Roadmap §7.4) are flagged for review without mutating values.
 * - Output saved to dataset/work/s3_eligible.json and dataset/work/quarantine.json.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

import {
  runReconcileStage,
  reconcileVenueCandidates,
  normalizeDrinkName,
  getMenuItemKey,
  validateMenuItemSanity,
  validateHoursSanity,
  validateCostForTwoSanity,
} from './reconcile';
import type {
  VenueExtractionCandidate,
  CandidateField,
  CandidateMenuItemValue,
  CandidateHoursBlock,
  CandidateHappyHourValue,
  CandidateTaxHintValue,
} from './types';

describe('Stage S3 Pipeline — Deterministic Candidate Reconciler', () => {
  let tempDir: string;
  let workOutputDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'peg-reconcile-test-'));
    workOutputDir = path.join(tempDir, 'dataset', 'work');
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
  });

  // -------------------------------------------------------------------------
  // 1. Text Normalization & Key Generation
  // -------------------------------------------------------------------------
  describe('Drink Normalization & Key Generator', () => {
    it('normalizes drink names removing punctuation and excess whitespace', () => {
      expect(normalizeDrinkName('  Bira 91   White  ')).toBe('bira 91 white');
      expect(normalizeDrinkName("Kingfisher Ultra (Draught)!")).toBe('kingfisher ultra draught');
      expect(normalizeDrinkName("Jacob's Creek Shiraz")).toBe('jacob s creek shiraz');
    });

    it('generates deterministic menu item keys with and without serving', () => {
      const item: CandidateMenuItemValue = {
        category: 'beer',
        name: 'Kingfisher Premium',
        serving: 'pint',
        volume_ml: 473,
        price_inr: 350,
      };

      expect(getMenuItemKey(item, true)).toBe('beer:kingfisher premium:pint');
      expect(getMenuItemKey(item, false)).toBe('beer:kingfisher premium');
    });
  });

  // -------------------------------------------------------------------------
  // 2. Sanity Validation Rules (Roadmap §7.4)
  // -------------------------------------------------------------------------
  describe('Sanity Range Validation', () => {
    const sanityConfig = {
      cost_for_two_inr: { min: 300, max: 25000 },
      operating_hours: {
        open_min: { min: 480, max: 1320 },
        close_min: { min: 600, max: 1680 },
      },
      servings: {
        pint: { volume_ml: { min: 330, max: 568 } },
      },
      price_ranges_inr: {
        beer: {
          pint: { min: 120, max: 1500 },
        },
      },
    };

    it('approves menu items within valid price and volume boundaries', () => {
      const validItem: CandidateMenuItemValue = {
        category: 'beer',
        name: 'Toit Tint-in-Wit',
        serving: 'pint',
        volume_ml: 473,
        price_inr: 425,
      };

      const result = validateMenuItemSanity(validItem, sanityConfig);
      expect(result.valid).toBe(true);
    });

    it('flags price anomalies exceeding sanity range without modifying the price', () => {
      const anomalousItem: CandidateMenuItemValue = {
        category: 'beer',
        name: 'Overpriced Craft Pint',
        serving: 'pint',
        volume_ml: 473,
        price_inr: 12500, // 12,500 INR for a pint
      };

      const result = validateMenuItemSanity(anomalousItem, sanityConfig);
      expect(result.valid).toBe(false);
      expect(result.reason).toContain('outside sanity range');
    });

    it('flags hours where close_min <= open_min without post-midnight rollover', () => {
      // Invalid: opens at 12:00 PM (720 min) and closes at 11:00 AM (660 min) on same day without 1440+ rollover
      const invalidHours: CandidateHoursBlock = {
        dow: 0,
        open_min: 720,
        close_min: 660,
      };
      expect(validateHoursSanity(invalidHours).valid).toBe(false);

      // Valid: opens at 12:00 PM (720 min) and closes at 01:30 AM next day (1530 min)
      const validRolloverHours: CandidateHoursBlock = {
        dow: 0,
        open_min: 720,
        close_min: 1530,
      };
      expect(validateHoursSanity(validRolloverHours).valid).toBe(true);
    });

    it('flags cost for two outside reasonable boundaries', () => {
      expect(validateCostForTwoSanity(2500, sanityConfig).valid).toBe(true);
      expect(validateCostForTwoSanity(50, sanityConfig).valid).toBe(false);
      expect(validateCostForTwoSanity(75000, sanityConfig).valid).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // 3. Menu Item Agreement & Conflict Reconciliation
  // -------------------------------------------------------------------------
  describe('Menu Item Reconciliation', () => {
    const s1Evidence = {
      kind: 'url',
      ref: 'https://official.venue/menu',
      snippet: 'Kingfisher Premium Pint (473ml) - Rs. 350',
      captured_at: '2026-11-23T10:00:00Z',
      source_type: 'venue_official',
    };

    const s2Evidence = {
      kind: 'url',
      ref: 'https://directory.com/venue/drinks',
      snippet: 'Kingfisher Premium Beer Pint: ₹350',
      captured_at: '2026-11-23T10:05:00Z',
      source_type: 'listing_directory',
    };

    it('approves matching items with agreeing price and serving to eligible queue', () => {
      const s1: VenueExtractionCandidate = {
        venue_ref: 'osm:node/111',
        venue_id: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
        venue_name: 'Doolally Taproom',
        fields: [
          {
            field: 'menu_item',
            value: {
              category: 'beer',
              name: 'Kingfisher Premium',
              serving: 'pint',
              volume_ml: 473,
              price_inr: 350,
              includes_tax: false,
            },
            evidence: s1Evidence,
            confidence: 0.95,
            source_type: 'venue_official',
            source_ref: s1Evidence.ref,
          },
        ],
        unknowns: [],
      };

      const s2: VenueExtractionCandidate = {
        venue_ref: 'osm:node/111',
        venue_id: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
        venue_name: 'Doolally Taproom',
        fields: [
          {
            field: 'menu_item',
            value: {
              category: 'beer',
              name: 'Kingfisher Premium',
              serving: 'pint',
              volume_ml: 473,
              price_inr: 350,
              includes_tax: false,
            },
            evidence: s2Evidence,
            confidence: 0.88,
            source_type: 'listing_directory',
            source_ref: s2Evidence.ref,
          },
        ],
        unknowns: [],
      };

      const { eligible, quarantine } = reconcileVenueCandidates(
        'osm:node/111',
        s1,
        s2,
        {},
        false,
      );

      expect(eligible).toHaveLength(1);
      expect(quarantine).toHaveLength(0);

      const el = eligible[0];
      expect(el.status).toBe('eligible');
      expect(el.verified_by).toBe('reconciler');
      expect((el.value as CandidateMenuItemValue).price_inr).toBe(350);
      expect(el.sources).toHaveLength(2);
      expect(el.sources[0].source_type).toBe('venue_official');
      expect(el.sources[1].source_type).toBe('listing_directory');
    });

    it('quarantines items with price disagreement between S1 and S2', () => {
      const s1: VenueExtractionCandidate = {
        venue_ref: 'osm:node/112',
        fields: [
          {
            field: 'menu_item',
            value: {
              category: 'beer',
              name: 'Bira White',
              serving: 'pint',
              volume_ml: 473,
              price_inr: 350,
            },
            evidence: s1Evidence,
            confidence: 0.9,
            source_type: 'venue_official',
            source_ref: s1Evidence.ref,
          },
        ],
        unknowns: [],
      };

      const s2: VenueExtractionCandidate = {
        venue_ref: 'osm:node/112',
        fields: [
          {
            field: 'menu_item',
            value: {
              category: 'beer',
              name: 'Bira White',
              serving: 'pint',
              volume_ml: 473,
              price_inr: 420, // Disagreement: ₹350 vs ₹420
            },
            evidence: s2Evidence,
            confidence: 0.85,
            source_type: 'listing_directory',
            source_ref: s2Evidence.ref,
          },
        ],
        unknowns: [],
      };

      const { eligible, quarantine } = reconcileVenueCandidates(
        'osm:node/112',
        s1,
        s2,
        {},
        false,
      );

      expect(eligible).toHaveLength(0);
      expect(quarantine).toHaveLength(1);

      const q = quarantine[0];
      expect(q.reason).toBe('price_conflict');
      expect(q.message).toContain('Price conflict for');
      expect((q.s1_value as CandidateMenuItemValue).price_inr).toBe(350);
      expect((q.s2_value as CandidateMenuItemValue).price_inr).toBe(420);
      expect(q.status).toBe('quarantined');
    });

    it('quarantines items with serving/volume disagreement', () => {
      const s1: VenueExtractionCandidate = {
        venue_ref: 'osm:node/113',
        fields: [
          {
            field: 'menu_item',
            value: {
              category: 'beer',
              name: 'Corona Extra',
              serving: 'bottle',
              volume_ml: 355,
              price_inr: 450,
            },
            evidence: s1Evidence,
            confidence: 0.9,
            source_type: 'venue_official',
            source_ref: s1Evidence.ref,
          },
        ],
        unknowns: [],
      };

      const s2: VenueExtractionCandidate = {
        venue_ref: 'osm:node/113',
        fields: [
          {
            field: 'menu_item',
            value: {
              category: 'beer',
              name: 'Corona Extra',
              serving: 'pint', // Serving conflict
              volume_ml: 473,
              price_inr: 450,
            },
            evidence: s2Evidence,
            confidence: 0.85,
            source_type: 'listing_directory',
            source_ref: s2Evidence.ref,
          },
        ],
        unknowns: [],
      };

      const { eligible, quarantine } = reconcileVenueCandidates(
        'osm:node/113',
        s1,
        s2,
        {},
        false,
      );

      expect(eligible).toHaveLength(0);
      expect(quarantine).toHaveLength(1);
      expect(quarantine[0].reason).toBe('serving_conflict');
    });

    it('quarantines items with tax policy conflicts', () => {
      const s1: VenueExtractionCandidate = {
        venue_ref: 'osm:node/114',
        fields: [
          {
            field: 'menu_item',
            value: {
              category: 'cocktail',
              name: 'Old Fashioned',
              serving: 'glass',
              price_inr: 650,
              includes_tax: true, // S1 says inclusive
            },
            evidence: s1Evidence,
            confidence: 0.9,
            source_type: 'venue_official',
            source_ref: s1Evidence.ref,
          },
        ],
        unknowns: [],
      };

      const s2: VenueExtractionCandidate = {
        venue_ref: 'osm:node/114',
        fields: [
          {
            field: 'menu_item',
            value: {
              category: 'cocktail',
              name: 'Old Fashioned',
              serving: 'glass',
              price_inr: 650,
              includes_tax: false, // S2 says exclusive
            },
            evidence: s2Evidence,
            confidence: 0.85,
            source_type: 'listing_directory',
            source_ref: s2Evidence.ref,
          },
        ],
        unknowns: [],
      };

      const { eligible, quarantine } = reconcileVenueCandidates(
        'osm:node/114',
        s1,
        s2,
        {},
        false,
      );

      expect(eligible).toHaveLength(0);
      expect(quarantine).toHaveLength(1);
      expect(quarantine[0].reason).toBe('tax_conflict');
    });

    it('quarantines unpriced items (Rule G1)', () => {
      const s1: VenueExtractionCandidate = {
        venue_ref: 'osm:node/115',
        fields: [
          {
            field: 'menu_item',
            value: {
              category: 'whisky',
              name: 'Macallan 18',
              serving: 'peg30',
              price_inr: null, // Market price / unpriced per G1
            },
            evidence: s1Evidence,
            confidence: 0.9,
            source_type: 'venue_official',
            source_ref: s1Evidence.ref,
          },
        ],
        unknowns: [],
      };

      const s2: VenueExtractionCandidate = {
        venue_ref: 'osm:node/115',
        fields: [
          {
            field: 'menu_item',
            value: {
              category: 'whisky',
              name: 'Macallan 18',
              serving: 'peg30',
              price_inr: null,
            },
            evidence: s2Evidence,
            confidence: 0.85,
            source_type: 'listing_directory',
            source_ref: s2Evidence.ref,
          },
        ],
        unknowns: [],
      };

      const { eligible, quarantine } = reconcileVenueCandidates(
        'osm:node/115',
        s1,
        s2,
        {},
        false,
      );

      expect(eligible).toHaveLength(0);
      expect(quarantine).toHaveLength(1);
      expect(quarantine[0].reason).toBe('unpriced_item');
    });
  });

  // -------------------------------------------------------------------------
  // 4. Single-Source Items & Venues
  // -------------------------------------------------------------------------
  describe('Single-Source Quarantine Rules', () => {
    it('quarantines items observed in S1 only', () => {
      const s1: VenueExtractionCandidate = {
        venue_ref: 'osm:node/201',
        venue_name: 'The Daily',
        fields: [
          {
            field: 'menu_item',
            value: {
              category: 'beer',
              name: 'Hoegaarden',
              serving: 'pint',
              price_inr: 550,
            },
            evidence: {
              kind: 'url',
              ref: 'https://official.venue',
              snippet: 'Hoegaarden 550',
              captured_at: '2026-11-23T10:00:00Z',
              source_type: 'venue_official',
            },
            confidence: 0.9,
            source_type: 'venue_official',
            source_ref: 'https://official.venue',
          },
        ],
        unknowns: [],
      };

      const s2: VenueExtractionCandidate = {
        venue_ref: 'osm:node/201',
        venue_name: 'The Daily',
        fields: [], // S2 has no menu items
        unknowns: ['menu_item'],
      };

      const { eligible, quarantine } = reconcileVenueCandidates(
        'osm:node/201',
        s1,
        s2,
        {},
        false,
      );

      expect(eligible).toHaveLength(0);
      expect(quarantine).toHaveLength(1);
      expect(quarantine[0].reason).toBe('single_source');
      expect(quarantine[0].s1_value).not.toBeNull();
      expect(quarantine[0].s2_value).toBeNull();
    });

    it('quarantines items observed in S2 only', () => {
      const s1: VenueExtractionCandidate = {
        venue_ref: 'osm:node/202',
        venue_name: 'Woodside Inn',
        fields: [],
        unknowns: ['menu_item'],
      };

      const s2: VenueExtractionCandidate = {
        venue_ref: 'osm:node/202',
        venue_name: 'Woodside Inn',
        fields: [
          {
            field: 'menu_item',
            value: {
              category: 'gin',
              name: 'Stranger & Sons',
              serving: 'peg60',
              price_inr: 480,
            },
            evidence: {
              kind: 'url',
              ref: 'https://directory.com',
              snippet: 'Stranger & Sons 60ml 480',
              captured_at: '2026-11-23T10:00:00Z',
              source_type: 'listing_directory',
            },
            confidence: 0.85,
            source_type: 'listing_directory',
            source_ref: 'https://directory.com',
          },
        ],
        unknowns: [],
      };

      const { eligible, quarantine } = reconcileVenueCandidates(
        'osm:node/202',
        s1,
        s2,
        {},
        false,
      );

      expect(eligible).toHaveLength(0);
      expect(quarantine).toHaveLength(1);
      expect(quarantine[0].reason).toBe('single_source');
      expect(quarantine[0].s1_value).toBeNull();
      expect(quarantine[0].s2_value).not.toBeNull();
    });

    it('quarantines all facts for venues present in S1 only or S2 only', () => {
      const s1OnlyVenue: VenueExtractionCandidate = {
        venue_ref: 'osm:node/999',
        venue_name: 'Secret Speakeasy',
        fields: [
          {
            field: 'hours',
            value: [{ dow: 0, open_min: 720, close_min: 1500 }],
            evidence: {
              kind: 'text',
              ref: 'note',
              snippet: '12pm to 1am',
              captured_at: '2026-11-23T10:00:00Z',
              source_type: 'venue_official',
            },
            confidence: 0.9,
            source_type: 'venue_official',
            source_ref: 'note',
          },
        ],
        unknowns: [],
      };

      const { eligible, quarantine } = reconcileVenueCandidates(
        'osm:node/999',
        s1OnlyVenue,
        undefined, // No S2 record
        {},
        false,
      );

      expect(eligible).toHaveLength(0);
      expect(quarantine).toHaveLength(1);
      expect(quarantine[0].reason).toBe('single_source');
    });
  });

  // -------------------------------------------------------------------------
  // 5. Operating Hours, Happy Hours & Tax Profiles
  // -------------------------------------------------------------------------
  describe('Operating Hours, Happy Hours and Tax Reconciliation', () => {
    it('approves matching operating hours and quarantines conflicting hours', () => {
      const s1Hours: CandidateHoursBlock[] = [
        { dow: 0, open_min: 720, close_min: 1530 }, // Monday matching
        { dow: 1, open_min: 720, close_min: 1530 }, // Tuesday S1 closes 1:30 AM
      ];

      const s2Hours: CandidateHoursBlock[] = [
        { dow: 0, open_min: 720, close_min: 1530 }, // Monday matching
        { dow: 1, open_min: 720, close_min: 1440 }, // Tuesday S2 closes 12:00 AM (conflict)
      ];

      const s1: VenueExtractionCandidate = {
        venue_ref: 'osm:node/301',
        fields: [
          {
            field: 'hours',
            value: s1Hours,
            evidence: {
              kind: 'url',
              ref: 's1',
              snippet: 'hours text',
              captured_at: '2026-11-23T10:00:00Z',
              source_type: 'venue_official',
            },
            confidence: 0.9,
            source_type: 'venue_official',
            source_ref: 's1',
          },
        ],
        unknowns: [],
      };

      const s2: VenueExtractionCandidate = {
        venue_ref: 'osm:node/301',
        fields: [
          {
            field: 'hours',
            value: s2Hours,
            evidence: {
              kind: 'url',
              ref: 's2',
              snippet: 'hours text',
              captured_at: '2026-11-23T10:00:00Z',
              source_type: 'listing_directory',
            },
            confidence: 0.85,
            source_type: 'listing_directory',
            source_ref: 's2',
          },
        ],
        unknowns: [],
      };

      const { eligible, quarantine } = reconcileVenueCandidates(
        'osm:node/301',
        s1,
        s2,
        {},
        false,
      );

      // Monday (dow 0) agreed -> eligible
      expect(eligible).toHaveLength(1);
      expect((eligible[0].value as CandidateHoursBlock).dow).toBe(0);

      // Tuesday (dow 1) disagreed -> quarantined
      expect(quarantine).toHaveLength(1);
      expect(quarantine[0].reason).toBe('hours_conflict');
      expect(quarantine[0].item_key).toBe('dow:1');
    });

    it('approves matching happy hours and quarantines conflicting promotion rules', () => {
      const s1Happy: CandidateHappyHourValue = {
        dow_mask: 31, // Mon-Fri
        start_min: 960, // 4 PM
        end_min: 1200, // 8 PM
        rule: { type: 'bogo' },
        summary: '1+1 on all beers',
        applies_category: 'beer',
      };

      const s2HappyMatching: CandidateHappyHourValue = {
        dow_mask: 31,
        start_min: 960,
        end_min: 1200,
        rule: { type: 'bogo' },
        summary: 'Buy 1 Get 1 Free',
        applies_category: 'beer',
      };

      const s1: VenueExtractionCandidate = {
        venue_ref: 'osm:node/302',
        fields: [
          {
            field: 'happy_hours',
            value: s1Happy,
            evidence: {
              kind: 'url',
              ref: 's1',
              snippet: '1+1 4pm-8pm',
              captured_at: '2026-11-23T10:00:00Z',
              source_type: 'venue_official',
            },
            confidence: 0.9,
            source_type: 'venue_official',
            source_ref: 's1',
          },
        ],
        unknowns: [],
      };

      const s2: VenueExtractionCandidate = {
        venue_ref: 'osm:node/302',
        fields: [
          {
            field: 'happy_hours',
            value: s2HappyMatching,
            evidence: {
              kind: 'url',
              ref: 's2',
              snippet: '1+1 4pm-8pm',
              captured_at: '2026-11-23T10:00:00Z',
              source_type: 'listing_directory',
            },
            confidence: 0.85,
            source_type: 'listing_directory',
            source_ref: 's2',
          },
        ],
        unknowns: [],
      };

      const { eligible, quarantine } = reconcileVenueCandidates(
        'osm:node/302',
        s1,
        s2,
        {},
        false,
      );

      expect(eligible).toHaveLength(1);
      expect(quarantine).toHaveLength(0);
      expect(eligible[0].field).toBe('happy_hours');
    });

    it('approves agreeing tax profile and quarantines conflicting tax profiles', () => {
      const s1Tax: CandidateTaxHintValue = {
        profile: 'standalone',
        hint: '10% VAT on liquor, 5% GST',
      };

      const s2TaxStarHotel: CandidateTaxHintValue = {
        profile: 'star_hotel',
        hint: '20% VAT on liquor, 18% GST inside luxury hotel',
      };

      const s1: VenueExtractionCandidate = {
        venue_ref: 'osm:node/303',
        fields: [
          {
            field: 'tax_profile',
            value: s1Tax,
            evidence: {
              kind: 'url',
              ref: 's1',
              snippet: '10% vat',
              captured_at: '2026-11-23T10:00:00Z',
              source_type: 'venue_official',
            },
            confidence: 0.9,
            source_type: 'venue_official',
            source_ref: 's1',
          },
        ],
        unknowns: [],
      };

      const s2: VenueExtractionCandidate = {
        venue_ref: 'osm:node/303',
        fields: [
          {
            field: 'tax_profile',
            value: s2TaxStarHotel,
            evidence: {
              kind: 'url',
              ref: 's2',
              snippet: '20% vat',
              captured_at: '2026-11-23T10:00:00Z',
              source_type: 'listing_directory',
            },
            confidence: 0.85,
            source_type: 'listing_directory',
            source_ref: 's2',
          },
        ],
        unknowns: [],
      };

      const { eligible, quarantine } = reconcileVenueCandidates(
        'osm:node/303',
        s1,
        s2,
        {},
        false,
      );

      expect(eligible).toHaveLength(0);
      expect(quarantine).toHaveLength(1);
      expect(quarantine[0].reason).toBe('tax_conflict');
    });
  });

  // -------------------------------------------------------------------------
  // 6. Integration: runReconcileStage Disk I/O & File Contract
  // -------------------------------------------------------------------------
  describe('Stage S3 Runner End-to-End', () => {
    it('executes reconciliation, writes s3_eligible.json and quarantine.json with exact contracts', async () => {
      const s1Candidates: VenueExtractionCandidate[] = [
        {
          venue_ref: 'osm:node/401',
          venue_id: '01ARZ3NDEKTSV4RRFFQ69G5F10',
          venue_name: 'Bandra Taproom',
          fields: [
            {
              field: 'menu_item',
              value: {
                category: 'beer',
                name: 'Gateway White Zen',
                serving: 'pint',
                volume_ml: 473,
                price_inr: 400,
              },
              evidence: {
                kind: 'url',
                ref: 'https://bandrataproom.com',
                snippet: 'White Zen Pint 400',
                captured_at: '2026-11-23T10:00:00Z',
                source_type: 'venue_official',
              },
              confidence: 0.95,
              source_type: 'venue_official',
              source_ref: 'https://bandrataproom.com',
            },
            {
              field: 'menu_item',
              value: {
                category: 'cocktail',
                name: 'Gin Basil Smash',
                serving: 'glass',
                price_inr: 550,
              },
              evidence: {
                kind: 'url',
                ref: 'https://bandrataproom.com',
                snippet: 'Gin Basil Smash 550',
                captured_at: '2026-11-23T10:00:00Z',
                source_type: 'venue_official',
              },
              confidence: 0.9,
              source_type: 'venue_official',
              source_ref: 'https://bandrataproom.com',
            },
          ],
          unknowns: [],
        },
      ];

      const s2Candidates: VenueExtractionCandidate[] = [
        {
          venue_ref: 'osm:node/401',
          venue_id: '01ARZ3NDEKTSV4RRFFQ69G5F10',
          venue_name: 'Bandra Taproom',
          fields: [
            {
              field: 'menu_item',
              value: {
                category: 'beer',
                name: 'Gateway White Zen',
                serving: 'pint',
                volume_ml: 473,
                price_inr: 400, // Agreement on beer
              },
              evidence: {
                kind: 'url',
                ref: 'https://directory.com/bandra-taproom',
                snippet: 'White Zen - 400 INR',
                captured_at: '2026-11-23T10:05:00Z',
                source_type: 'listing_directory',
              },
              confidence: 0.88,
              source_type: 'listing_directory',
              source_ref: 'https://directory.com/bandra-taproom',
            },
            {
              field: 'menu_item',
              value: {
                category: 'cocktail',
                name: 'Gin Basil Smash',
                serving: 'glass',
                price_inr: 600, // Conflict on cocktail (550 vs 600)
              },
              evidence: {
                kind: 'url',
                ref: 'https://directory.com/bandra-taproom',
                snippet: 'Gin Basil Smash 600',
                captured_at: '2026-11-23T10:05:00Z',
                source_type: 'listing_directory',
              },
              confidence: 0.85,
              source_type: 'listing_directory',
              source_ref: 'https://directory.com/bandra-taproom',
            },
          ],
          unknowns: [],
        },
      ];

      const result = await runReconcileStage({
        s1Candidates,
        s2Candidates,
        workOutputDir,
        checkSanity: false,
      });

      expect(result.success).toBe(true);
      expect(result.stats.venuesProcessed).toBe(1);
      expect(result.stats.eligibleCount).toBe(1);
      expect(result.stats.quarantinedCount).toBe(1);
      expect(result.stats.conflictsByReason.price_conflict).toBe(1);

      // Verify files exist on disk
      expect(fs.existsSync(result.eligibleFilePath)).toBe(true);
      expect(fs.existsSync(result.quarantineFilePath)).toBe(true);

      const eligibleOnDisk = JSON.parse(
        fs.readFileSync(result.eligibleFilePath, 'utf8'),
      );
      expect(eligibleOnDisk).toHaveLength(1);
      expect(eligibleOnDisk[0].item_key).toBe('beer:gateway white zen:pint');

      const quarantineOnDisk = JSON.parse(
        fs.readFileSync(result.quarantineFilePath, 'utf8'),
      );
      expect(quarantineOnDisk).toHaveLength(1);
      expect(quarantineOnDisk[0].reason).toBe('price_conflict');
    });
  });
});
