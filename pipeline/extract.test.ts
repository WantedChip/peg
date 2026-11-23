/**
 * pipeline/extract.test.ts
 *
 * Comprehensive unit and integration test suite for Stage S1 Extraction Runner (Agent A).
 * Runs 100% offline using isolated temporary directories and mock fetchers.
 *
 * Verifies:
 * - Roadmap §7.3 strict JSON extraction contract
 * - Rule G1: Never Fabricate Data (unpriced items have price_inr: null)
 * - Rule G2: Provenance on all data (exact evidence snippets, source_type, source_ref, captured_at)
 * - Rule G8: Currency is integer INR, no rounding, no conversion
 * - Output saved to dataset/work/s1_candidates.json and raw captures in dataset/raw/venue_official/
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

import {
  runExtractStage,
  resolvePrimarySourceRef,
  PRIMARY_SOURCE_TYPE,
} from './extract';
import {
  detectCategory,
  detectServingAndVolume,
  extractPriceInr,
  extractTaxInclusion,
  extractMenuItemFromLine,
  extractOperatingHoursFromText,
  extractHappyHoursFromText,
  extractTaxHintsFromText,
  parseTimeToMinutes,
} from './utils/extractor';
import {
  venueExtractionCandidateSchema,
  candidateFieldSchema,
} from './types';
import type { DraftVenue, VenueExtractionCandidate } from './types';

describe('Stage S1 Pipeline — Extraction Runner & Parsers', () => {
  let tempDir: string;
  let rawCacheDir: string;
  let workOutputDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'peg-extract-test-'));
    rawCacheDir = path.join(tempDir, 'dataset', 'raw', 'venue_official');
    workOutputDir = path.join(tempDir, 'dataset', 'work');
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
    vi.restoreAllMocks();
  });

  // -------------------------------------------------------------------------
  // 1. Category, Serving, and Volume Detection
  // -------------------------------------------------------------------------
  describe('Category & Serving Parsing Utilities', () => {
    it('detects drink categories accurately across various keywords', () => {
      expect(detectCategory('Toit Basmati Blonde Pint')).toBe('beer');
      expect(detectCategory('Kingfisher Premium Lager 330ml')).toBe('beer');
      expect(detectCategory('Doolally Apple Cider')).toBe('beer');
      expect(detectCategory('Glenfiddich 12 Years Single Malt')).toBe('whisky');
      expect(detectCategory('Jameson Irish Whiskey')).toBe('whisky');
      expect(detectCategory('Old Monk Rum 60ml')).toBe('rum');
      expect(detectCategory('Absolut Vodka 30ml')).toBe('vodka');
      expect(detectCategory('Stranger & Sons Gin')).toBe('gin');
      expect(detectCategory('Jose Cuervo Silver Tequila')).toBe('tequila');
      expect(detectCategory('Sula Dindori Reserve Shiraz')).toBe('wine');
      expect(detectCategory('Smoked Old Fashioned')).toBe('cocktail');
      expect(detectCategory('Classic Whiskey Sour')).toBe('cocktail');
      expect(detectCategory('Virgin Mojito')).toBe('mocktail'); // Virgin overrides mojito
      expect(detectCategory('Fresh Lemon Iced Tea')).toBe('mocktail');
      expect(detectCategory('Butter Garlic Prawns')).toBe('food');
      expect(detectCategory('Margherita Pizza')).toBe('food');
    });

    it('detects serving units and standard volumes in ml', () => {
      // Pint
      const pint = detectServingAndVolume('Toit Blonde Pint 473ml', 'beer');
      expect(pint.serving).toBe('pint');
      expect(pint.volume_ml).toBe(473);

      // Peg 30ml
      const peg30 = detectServingAndVolume('Glenfiddich (Peg 30ml)', 'whisky');
      expect(peg30.serving).toBe('peg30');
      expect(peg30.volume_ml).toBe(30);

      // Peg 60ml
      const peg60 = detectServingAndVolume('Old Monk Rum 60ml (Large Peg)', 'rum');
      expect(peg60.serving).toBe('peg60');
      expect(peg60.volume_ml).toBe(60);

      // Pitcher / Jug
      const pitcher = detectServingAndVolume('Kingfisher Ultra Pitcher (1500ml)', 'beer');
      expect(pitcher.serving).toBe('jug');
      expect(pitcher.volume_ml).toBe(1500);

      // Beer Tower
      const tower = detectServingAndVolume('Draught Beer Tower (3000ml)', 'beer');
      expect(tower.serving).toBe('tower');
      expect(tower.volume_ml).toBe(3000);

      // Wine Glass
      const glass = detectServingAndVolume('Sula Sauvignon Blanc (Glass 150ml)', 'wine');
      expect(glass.serving).toBe('glass');
      expect(glass.volume_ml).toBe(150);

      // Wine Bottle
      const bottle = detectServingAndVolume('Sula Cabernet Shiraz Bottle 750ml', 'wine');
      expect(bottle.serving).toBe('bottle');
      expect(bottle.volume_ml).toBe(750);
    });
  });

  // -------------------------------------------------------------------------
  // 2. Exact Digit-for-Digit Price Extraction (Rules G1 & G8)
  // -------------------------------------------------------------------------
  describe('Price & Tax Inclusion Extraction (Rule G1 & G8)', () => {
    it('extracts integer INR digit-for-digit without rounding or conversion', () => {
      expect(extractPriceInr('Toit Basmati Blonde (Pint 473ml) - Rs. 350')).toBe(350);
      expect(extractPriceInr('Kingfisher Lager: ₹220')).toBe(220);
      expect(extractPriceInr('Stranger & Sons Gin - INR 420')).toBe(420);
      expect(extractPriceInr('Old Monk 30ml - 140')).toBe(140);
      expect(extractPriceInr('Signature Cocktail: ₹550.00')).toBe(550);
      // Odd integer price must not be rounded
      expect(extractPriceInr('Special Promo Pint - ₹349')).toBe(349);
    });

    it('returns null for missing, seasonal, or unpriced items per Rule G1', () => {
      expect(extractPriceInr('Seasonal Craft Mango Ale - Market Price')).toBe(null);
      expect(extractPriceInr('Imported Special Vintage - On Request')).toBe(null);
      expect(extractPriceInr('Fresh Catch of the Day - Call for Price')).toBe(null);
      expect(extractPriceInr('House Speciality Taproom Brew')).toBe(null);
    });

    it('detects tax inclusion policies accurately', () => {
      expect(extractTaxInclusion('Kingfisher Pint - ₹250 (Inclusive of all taxes)')).toBe(true);
      expect(extractTaxInclusion('Draft Beer - ₹300 (Taxes extra)')).toBe(false);
      expect(extractTaxInclusion('Cocktail - ₹450 (Govt taxes as applicable)')).toBe(false);
      expect(extractTaxInclusion('Craft Beer Pint - ₹350')).toBe(null);
    });
  });

  // -------------------------------------------------------------------------
  // 3. Operating Hours & Happy Hours Extraction
  // -------------------------------------------------------------------------
  describe('Operating Hours & Happy Hours Parsing', () => {
    it('parses time into minutes from 00:00 including post-midnight shifts', () => {
      expect(parseTimeToMinutes('12', '00', 'pm', false)).toBe(720); // 12:00 PM = 720
      expect(parseTimeToMinutes('4', '00', 'pm', false)).toBe(960); // 4:00 PM = 960
      expect(parseTimeToMinutes('12', '00', 'am', true)).toBe(1440); // 12:00 AM = 1440
      expect(parseTimeToMinutes('1', '30', 'am', true)).toBe(1530); // 01:30 AM closing = 1440 + 90 = 1530
    });

    it('extracts operating hours covering all 7 days with post-midnight close', () => {
      const text = `
        About Toit Mumbai
        Hours: Monday to Sunday: 12:00 PM to 01:30 AM
        Contact: 022 1234 5678
      `;
      const ctx = {
        sourceRef: 'https://toit.in/mumbai',
        sourceType: PRIMARY_SOURCE_TYPE,
        capturedAt: '2026-11-23T12:00:00.000Z',
      };

      const hoursField = extractOperatingHoursFromText(text, ctx);
      expect(hoursField).not.toBe(null);
      expect(hoursField!.field).toBe('hours');
      expect(hoursField!.value).toHaveLength(7);
      expect(hoursField!.value[0]).toEqual({
        dow: 0,
        open_min: 720,
        close_min: 1530,
      });
      expect(hoursField!.evidence.snippet).toContain('12:00 PM to 01:30 AM');
      expect(hoursField!.evidence.captured_at).toBe('2026-11-23T12:00:00.000Z');
      expect(hoursField!.source_type).toBe(PRIMARY_SOURCE_TYPE);
    });

    it('extracts happy hours promotion with BOGO rule and day bitmask', () => {
      const text = `
        Events & Promotions
        Happy Hours: 4 PM - 8 PM (Mon - Fri) - 1+1 on Craft Beers!
        Terms apply.
      `;
      const ctx = {
        sourceRef: 'https://toit.in/offers',
        sourceType: PRIMARY_SOURCE_TYPE,
        capturedAt: '2026-11-23T12:00:00.000Z',
      };

      const hhField = extractHappyHoursFromText(text, ctx);
      expect(hhField).not.toBe(null);
      expect(hhField!.field).toBe('happy_hours');
      expect(hhField!.value.start_min).toBe(960); // 4 PM
      expect(hhField!.value.end_min).toBe(1200); // 8 PM
      expect(hhField!.value.dow_mask).toBe(31); // Mon-Fri (1+2+4+8+16)
      expect(hhField!.value.rule).toEqual({ type: 'bogo' });
      expect(hhField!.value.applies_category).toBe('beer');
      expect(hhField!.evidence.snippet).toContain('1+1 on Craft Beers');
    });

    it('extracts tax hints distinguishing standalone bars from star hotels', () => {
      const standaloneText = 'Govt taxes extra: 10% VAT on alcohol, 5% GST on food. 10% Service Charge optional.';
      const starHotelText = 'Luxury Star Hotel Policy: 20% VAT on alcoholic beverages, 18% GST on food.';
      const ctx = {
        sourceRef: 'https://example.com/menu',
        sourceType: PRIMARY_SOURCE_TYPE,
        capturedAt: '2026-11-23T12:00:00.000Z',
      };

      const standaloneHint = extractTaxHintsFromText(standaloneText, ctx);
      expect(standaloneHint).not.toBe(null);
      expect(standaloneHint!.value.profile).toBe('standalone');
      expect(standaloneHint!.value.vat_pct).toBe(10);
      expect(standaloneHint!.value.gst_pct).toBe(5);
      expect(standaloneHint!.value.service_charge_pct).toBe(10);

      const starHotelHint = extractTaxHintsFromText(starHotelText, ctx);
      expect(starHotelHint).not.toBe(null);
      expect(starHotelHint!.value.profile).toBe('star_hotel');
      expect(starHotelHint!.value.vat_pct).toBe(20);
      expect(starHotelHint!.value.gst_pct).toBe(18);
    });
  });

  // -------------------------------------------------------------------------
  // 4. Menu Line Item Extraction
  // -------------------------------------------------------------------------
  describe('Menu Line Item Extraction', () => {
    it('extracts candidate menu item with exact provenance and snippet', () => {
      const line = 'Toit Basmati Blonde (Pint 473ml) - Rs. 350 (Taxes extra)';
      const ctx = {
        sourceRef: 'https://toit.in/menu',
        sourceType: PRIMARY_SOURCE_TYPE,
        capturedAt: '2026-11-23T12:00:00.000Z',
        defaultConfidence: 0.95,
      };

      const itemField = extractMenuItemFromLine(line, ctx);
      expect(itemField).not.toBe(null);

      // Verify schema adherence
      expect(() => candidateFieldSchema.parse(itemField)).not.toThrow();

      expect(itemField!.field).toBe('menu_item');
      expect(itemField!.value.name).toBe('Toit Basmati Blonde');
      expect(itemField!.value.category).toBe('beer');
      expect(itemField!.value.serving).toBe('pint');
      expect(itemField!.value.volume_ml).toBe(473);
      expect(itemField!.value.price_inr).toBe(350);
      expect(itemField!.value.includes_tax).toBe(false);

      // Provenance
      expect(itemField!.source_type).toBe(PRIMARY_SOURCE_TYPE);
      expect(itemField!.source_ref).toBe('https://toit.in/menu');
      expect(itemField!.evidence.snippet).toBe(line);
      expect(itemField!.evidence.captured_at).toBe('2026-11-23T12:00:00.000Z');
      expect(itemField!.confidence).toBe(0.95);
    });

    it('extracts unpriced menu item with null price per Rule G1', () => {
      const line = 'Seasonal Smoked Marzen (Pint 473ml) - Market Price';
      const ctx = {
        sourceRef: 'https://toit.in/menu',
        sourceType: PRIMARY_SOURCE_TYPE,
        capturedAt: '2026-11-23T12:00:00.000Z',
      };

      const itemField = extractMenuItemFromLine(line, ctx);
      expect(itemField).not.toBe(null);
      expect(itemField!.value.price_inr).toBe(null);
      expect(itemField!.value.name).toBe('Seasonal Smoked Marzen');
    });
  });

  // -------------------------------------------------------------------------
  // 5. Full Stage S1 Orchestration (runExtractStage)
  // -------------------------------------------------------------------------
  describe('Full Stage S1 Execution (runExtractStage)', () => {
    const mockVenues: DraftVenue[] = [
      {
        id: '01ARZ3NDEKTSV4RRFFQ69G5FA1',
        zone_id: 'bandra',
        type: 'pub',
        name: 'Toit Brewpub',
        lat: 19.055,
        lng: 72.836,
        address: 'Hill Road, Bandra West, Mumbai',
        osm_type: 'node',
        osm_id: 101,
        website: 'https://toit.example.com',
        instagram: 'toitmumbai',
        price_band: null,
        cost_for_two_inr: null,
        tax_profile: 'unknown',
        status: 'draft',
        tags: [],
        hours: [],
        happy_hours: [],
        menu: [],
      },
      {
        id: '01ARZ3NDEKTSV4RRFFQ69G5FA2',
        zone_id: 'lower-parel',
        type: 'bar',
        name: 'The Daily All Day',
        lat: 18.995,
        lng: 72.83,
        address: 'Senapati Bapat Marg, Lower Parel',
        osm_type: 'way',
        osm_id: 102,
        website: null,
        instagram: 'thedailymumbai',
        price_band: null,
        cost_for_two_inr: null,
        tax_profile: 'unknown',
        status: 'draft',
        tags: [],
        hours: [],
        happy_hours: [],
        menu: [],
      },
    ];

    const mockToitMenu = `
      Toit Brewpub Mumbai
      Hours: Monday to Sunday: 12:00 PM to 01:30 AM
      Happy Hours: 4 PM - 8 PM (Mon - Fri) - 1+1 on Craft Beers!

      Menu:
      Toit Basmati Blonde (Pint 473ml) - Rs. 350 (Taxes extra)
      Tint-In-Wit Belgian Wheat (Pint 473ml) - Rs. 360 (Taxes extra)
      Old Monk Rum (Peg 30ml) - Rs. 140
      Glenfiddich 12 Yrs (Peg 30ml) - Rs. 480
      Smoked Bacon Mac & Cheese - Rs. 440

      Taxes: 10% VAT on alcohol, 5% GST on food. 10% Service Charge optional.
    `;

    const mockDailyMenu = `
      The Daily All Day
      Hours: Daily: 12:00 PM - 01:00 AM

      Cocktails & Drinks:
      Smoked Old Fashioned - ₹550
      Stranger & Sons Gin (Peg 30ml) - ₹320
      Kingfisher Ultra Pint (330ml) - ₹250
      Classic Margherita Pizza - ₹480

      Govt taxes applicable.
    `;

    it('resolves primary source URL prioritizing official website over instagram', () => {
      expect(resolvePrimarySourceRef(mockVenues[0])).toBe('https://toit.example.com');
      expect(resolvePrimarySourceRef(mockVenues[1])).toBe('https://instagram.com/thedailymumbai');
    });

    it('executes Stage S1, caches raw captures, and saves valid s1_candidates.json', async () => {
      let fetchCallCount = 0;
      const mockFetch = vi.fn().mockImplementation((url: string) => {
        fetchCallCount++;
        if (url.includes('toit')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            headers: new Headers({ 'content-type': 'text/plain' }),
            text: async () => mockToitMenu,
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'text/plain' }),
          text: async () => mockDailyMenu,
        });
      });

      const result = await runExtractStage({
        venues: mockVenues,
        rawCacheDir,
        workOutputDir,
        fetcher: mockFetch as any,
      });

      expect(result.success).toBe(true);
      expect(result.candidates).toHaveLength(2);
      expect(result.stats.venuesProcessed).toBe(2);
      expect(result.stats.stage).toBe('S1');
      expect(result.stats.menuItemsCount).toBeGreaterThan(0);
      expect(result.stats.hoursCount).toBe(2); // Both venues had hours
      expect(result.stats.happyHoursCount).toBe(1); // Toit had happy hours

      // Verify candidates output file
      const outputFile = path.join(workOutputDir, 's1_candidates.json');
      expect(fs.existsSync(outputFile)).toBe(true);
      const savedCandidates = JSON.parse(
        fs.readFileSync(outputFile, 'utf8'),
      ) as VenueExtractionCandidate[];
      expect(savedCandidates).toHaveLength(2);

      // Validate every candidate with Zod schema
      for (const cand of savedCandidates) {
        expect(() => venueExtractionCandidateSchema.parse(cand)).not.toThrow();
        expect(cand.fields.length).toBeGreaterThan(0);

        for (const f of cand.fields) {
          expect(f.source_type).toBe(PRIMARY_SOURCE_TYPE);
          expect(f.source_ref).toBeTruthy();
          expect(f.evidence.snippet).toBeTruthy();
          expect(f.evidence.captured_at).toBeTruthy();
          expect(f.confidence).toBeGreaterThan(0);
        }
      }

      // Check raw cache files on disk under dataset/raw/venue_official/<date>/
      const currentDate = new Date().toISOString().slice(0, 10);
      const toitRaw = path.join(rawCacheDir, currentDate, `${mockVenues[0].id}.json`);
      const dailyRaw = path.join(rawCacheDir, currentDate, `${mockVenues[1].id}.json`);
      expect(fs.existsSync(toitRaw)).toBe(true);
      expect(fs.existsSync(dailyRaw)).toBe(true);

      // ---------------------------------------------------------------------
      // Re-run test: Raw Cache Hit (zero new network calls)
      // ---------------------------------------------------------------------
      const initialFetches = fetchCallCount;
      const secondResult = await runExtractStage({
        venues: mockVenues,
        rawCacheDir,
        workOutputDir,
        fetcher: mockFetch as any,
        forceRefresh: false,
      });

      expect(fetchCallCount).toBe(initialFetches); // No new network queries!
      expect(secondResult.candidates).toHaveLength(2);
      expect(secondResult.candidates[0].fields.length).toBe(
        result.candidates[0].fields.length,
      );
    });

    it('records missing fields into unknowns array per Roadmap §7.3', async () => {
      const minimalContent = `
        Dive Bar
        Kingfisher Lager Pint - ₹180
      `;

      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'text/plain' }),
        text: async () => minimalContent,
      });

      const singleVenue = [mockVenues[0]];
      const result = await runExtractStage({
        venues: singleVenue,
        rawCacheDir,
        workOutputDir,
        fetcher: mockFetch as any,
        forceRefresh: true,
      });

      const candidate = result.candidates[0];
      expect(candidate.unknowns).toContain('hours');
      expect(candidate.unknowns).toContain('happy_hours');
      expect(candidate.unknowns).toContain('tax_profile');
      expect(candidate.fields.some((f) => f.field === 'menu_item')).toBe(true);
    });
  });
});
