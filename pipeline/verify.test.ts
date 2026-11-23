/**
 * pipeline/verify.test.ts
 *
 * Comprehensive unit and integration test suite for Stage S2 Blind Secondary Verification (Agent B).
 * Runs 100% offline using isolated temporary directories and mock fetchers.
 *
 * Verifies:
 * - CRITICAL: Operates completely blind to Stage S1 (never reads s1_candidates.json or accepts S1 inputs)
 * - Roadmap §7.3 strict JSON extraction contract
 * - Rule G1: Never Fabricate Data (unverified fields remain explicit null)
 * - Rule G2: Provenance on all data (exact evidence snippets, source_type, source_ref, captured_at)
 * - Rule G8: Currency is integer INR, no rounding, no conversion
 * - Outputs saved to dataset/work/s2_candidates.json and raw captures in dataset/raw/directories/
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

import {
  runVerifyStage,
  resolveSecondarySourceRef,
  SECONDARY_SOURCE_TYPE,
  extractSecondaryFieldsFromContent,
} from './verify';
import {
  venueExtractionCandidateSchema,
  candidateFieldSchema,
} from './types';
import type { DraftVenue, VenueExtractionCandidate } from './types';

describe('Stage S2 Pipeline — Blind Secondary Verification Runner', () => {
  let tempDir: string;
  let rawCacheDir: string;
  let workOutputDir: string;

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

  const mockDirectoryToitContent = `
    Toit Mumbai - Zomato / Swiggy Dineout Listing
    Known for: Microbrewery, Wood-fired pizzas, Great ambiance
    Cost for two: ₹2,000 for two people (approx.) with alcohol
    Timings: Monday - Sunday: 12:00 PM - 01:30 AM
    Promotions: 1+1 on Craft Beers Mon-Fri 4 PM - 8 PM

    Popular Dishes & Drinks:
    Toit Basmati Blonde Pint - ₹350
    Tin-Tin Wit Pint - ₹360
    Glenfiddich 12 Years 30ml - ₹480
    BBQ Chicken Wings - ₹380

    Govt taxes extra: 10% VAT on alcohol, 5% GST on food.
  `;

  const mockDirectoryDailyContent = `
    The Daily All Day - Discovery Directory Listing
    Cost for two: ₹2,500 for two people (approx.)
    Hours: Daily: 12:00 PM - 01:00 AM

    Bar Menu Highlights:
    Smoked Old Fashioned Cocktail - ₹550
    Stranger & Sons Gin 30ml - ₹320
    Kingfisher Ultra Pint - ₹250
    Truffle Fries - ₹350

    Taxes extra as applicable.
  `;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'peg-verify-test-'));
    rawCacheDir = path.join(tempDir, 'dataset', 'raw', 'directories');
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
  // 1. Blind Verification Independence (Crucial DoD)
  // -------------------------------------------------------------------------
  describe('Blind Verification Independence (DoD: S2 blind to S1)', () => {
    it('executes Stage S2 successfully when s1_candidates.json does NOT exist', async () => {
      const s1Path = path.join(workOutputDir, 's1_candidates.json');
      expect(fs.existsSync(s1Path)).toBe(false);

      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'text/plain' }),
        text: async () => mockDirectoryToitContent,
      });

      const result = await runVerifyStage({
        venues: [mockVenues[0]],
        rawCacheDir,
        workOutputDir,
        fetcher: mockFetch as any,
      });

      expect(result.success).toBe(true);
      expect(result.candidates).toHaveLength(1);
      // Confirmed s1_candidates.json was never created or consulted by S2
      expect(fs.existsSync(s1Path)).toBe(false);
      // S2 output file exists
      const s2Path = path.join(workOutputDir, 's2_candidates.json');
      expect(fs.existsSync(s2Path)).toBe(true);
    });

    it('operates completely independently when s1_candidates.json has conflicting data', async () => {
      // Pre-seed a dummy s1_candidates.json with completely conflicting prices
      fs.mkdirSync(workOutputDir, { recursive: true });
      const s1Path = path.join(workOutputDir, 's1_candidates.json');
      fs.writeFileSync(
        s1Path,
        JSON.stringify([
          {
            venue_ref: 'osm:node/101',
            venue_id: mockVenues[0].id,
            fields: [
              {
                field: 'menu_item',
                value: {
                  category: 'beer',
                  name: 'Toit Basmati Blonde',
                  price_inr: 999, // Conflicting dummy price in S1
                },
                evidence: {
                  kind: 'url',
                  ref: 'https://fake-s1.example.com',
                  snippet: 'Fake S1 snippet',
                  captured_at: '2026-11-20T00:00:00.000Z',
                },
                confidence: 0.99,
                source_type: 'venue_official',
                source_ref: 'https://fake-s1.example.com',
              },
            ],
            unknowns: [],
          },
        ]),
        'utf8',
      );

      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'text/plain' }),
        text: async () => mockDirectoryToitContent,
      });

      const result = await runVerifyStage({
        venues: [mockVenues[0]],
        rawCacheDir,
        workOutputDir,
        fetcher: mockFetch as any,
      });

      expect(result.success).toBe(true);
      const s2Candidate = result.candidates[0];

      // S2 must extract true secondary price (₹350), NOT the S1 value (999)
      const beerItem = s2Candidate.fields.find(
        (f) => f.field === 'menu_item' && (f.value as any).category === 'beer',
      );
      expect(beerItem).toBeDefined();
      expect((beerItem!.value as any).price_inr).toBe(350); // Blind verification truth!
      expect(beerItem!.source_type).toBe(SECONDARY_SOURCE_TYPE);

      // S1 file remains untouched
      const s1Raw = fs.readFileSync(s1Path, 'utf8');
      expect(s1Raw).toContain('999');
    });
  });

  // -------------------------------------------------------------------------
  // 2. Secondary Field Extraction & Provenance
  // -------------------------------------------------------------------------
  describe('Secondary Field Extraction & Provenance', () => {
    it('extracts cost for two, hours, happy hours, and menu items with exact provenance', () => {
      const sourceRef = resolveSecondarySourceRef(mockVenues[0]);
      const capturedAt = '2026-11-23T14:00:00.000Z';

      const { fields, unknowns } = extractSecondaryFieldsFromContent(
        mockDirectoryToitContent,
        mockVenues[0],
        sourceRef,
        capturedAt,
      );

      expect(fields.length).toBeGreaterThan(0);
      expect(unknowns).toHaveLength(0); // All fields were found in rich listing

      // 1. Cost for two
      const costField = fields.find((f) => f.field === 'cost_for_two');
      expect(costField).toBeDefined();
      expect(costField!.value).toBe(2000);
      expect(costField!.source_type).toBe(SECONDARY_SOURCE_TYPE);
      expect(costField!.evidence.snippet).toContain('Cost for two: ₹2,000');

      // 2. Operating hours
      const hoursField = fields.find((f) => f.field === 'hours');
      expect(hoursField).toBeDefined();
      expect(hoursField!.value).toHaveLength(7);
      expect(hoursField!.source_type).toBe(SECONDARY_SOURCE_TYPE);
      expect(hoursField!.evidence.captured_at).toBe(capturedAt);

      // 3. Happy hours
      const hhField = fields.find((f) => f.field === 'happy_hours');
      expect(hhField).toBeDefined();
      expect((hhField!.value as any).rule).toEqual({ type: 'bogo' });
      expect((hhField!.value as any).dow_mask).toBe(31);

      // 4. Menu items
      const menuFields = fields.filter((f) => f.field === 'menu_item');
      expect(menuFields.length).toBeGreaterThanOrEqual(4);

      // Check all fields validate with candidateFieldSchema
      for (const f of fields) {
        expect(() => candidateFieldSchema.parse(f)).not.toThrow();
        expect(f.source_type).toBe(SECONDARY_SOURCE_TYPE);
        expect(f.source_ref).toBe(sourceRef);
        expect(f.evidence.captured_at).toBe(capturedAt);
        expect(f.evidence.snippet).toBeTruthy();
        expect(f.confidence).toBeGreaterThan(0);
      }
    });

    it('resolves secondary directory URLs formatted cleanly without special chars', () => {
      expect(resolveSecondarySourceRef(mockVenues[0])).toBe(
        'https://directory.peg.internal/mumbai/bandra/toit-brewpub',
      );
      expect(resolveSecondarySourceRef(mockVenues[1])).toBe(
        'https://directory.peg.internal/mumbai/lower-parel/the-daily-all-day',
      );
    });
  });

  // -------------------------------------------------------------------------
  // 3. Full Stage S2 Orchestration (runVerifyStage)
  // -------------------------------------------------------------------------
  describe('Full Stage S2 Execution (runVerifyStage)', () => {
    it('executes Stage S2, saves raw directory captures, and produces valid s2_candidates.json', async () => {
      let fetchCallCount = 0;
      const mockFetch = vi.fn().mockImplementation((url: string) => {
        fetchCallCount++;
        if (url.includes('toit')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            headers: new Headers({ 'content-type': 'text/plain' }),
            text: async () => mockDirectoryToitContent,
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'text/plain' }),
          text: async () => mockDirectoryDailyContent,
        });
      });

      const result = await runVerifyStage({
        venues: mockVenues,
        rawCacheDir,
        workOutputDir,
        fetcher: mockFetch as any,
      });

      expect(result.success).toBe(true);
      expect(result.candidates).toHaveLength(2);
      expect(result.stats.stage).toBe('S2');
      expect(result.stats.venuesProcessed).toBe(2);
      expect(result.stats.fieldsExtracted).toBeGreaterThan(0);
      expect(result.stats.costForTwoCount).toBe(2);

      // Verify output file on disk
      const outputFile = path.join(workOutputDir, 's2_candidates.json');
      expect(fs.existsSync(outputFile)).toBe(true);
      const savedCandidates = JSON.parse(
        fs.readFileSync(outputFile, 'utf8'),
      ) as VenueExtractionCandidate[];
      expect(savedCandidates).toHaveLength(2);

      // Validate candidates schema
      for (const cand of savedCandidates) {
        expect(() => venueExtractionCandidateSchema.parse(cand)).not.toThrow();
        expect(cand.fields.length).toBeGreaterThan(0);

        for (const f of cand.fields) {
          expect(f.source_type).toBe(SECONDARY_SOURCE_TYPE);
          expect(f.source_ref).toBeTruthy();
          expect(f.evidence.snippet).toBeTruthy();
          expect(f.evidence.captured_at).toBeTruthy();
        }
      }

      // Verify raw cache files created under dataset/raw/directories/<date>/
      const currentDate = new Date().toISOString().slice(0, 10);
      const toitRaw = path.join(rawCacheDir, currentDate, `${mockVenues[0].id}.json`);
      const dailyRaw = path.join(rawCacheDir, currentDate, `${mockVenues[1].id}.json`);
      expect(fs.existsSync(toitRaw)).toBe(true);
      expect(fs.existsSync(dailyRaw)).toBe(true);

      // ---------------------------------------------------------------------
      // Re-run test: Raw Cache Hit (zero new network queries)
      // ---------------------------------------------------------------------
      const initialFetches = fetchCallCount;
      const secondResult = await runVerifyStage({
        venues: mockVenues,
        rawCacheDir,
        workOutputDir,
        fetcher: mockFetch as any,
        forceRefresh: false,
      });

      expect(fetchCallCount).toBe(initialFetches); // No new network fetches
      expect(secondResult.candidates).toHaveLength(2);
      expect(secondResult.candidates[0].fields.length).toBe(
        result.candidates[0].fields.length,
      );
    });

    it('records unsupported fields into unknowns array per Roadmap §7.3', async () => {
      const minimalDirectoryContent = `
        Dive Bar
        Kingfisher Lager Pint - ₹180
      `;

      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'text/plain' }),
        text: async () => minimalDirectoryContent,
      });

      const singleVenue = [mockVenues[0]];
      const result = await runVerifyStage({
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
