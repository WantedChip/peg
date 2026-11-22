/**
 * src/core/shareLink.test.ts
 *
 * Unit test suite for compact URL hash state serialization and share links.
 */

import { describe, it, expect } from 'vitest';
import {
  serializePlan,
  deserializePlan,
  parsePlanHash,
  buildShareUrl,
  getPlanSummary,
  bytesToBase64Url,
  base64UrlToBytes,
  encodeStringToBase64Url,
  decodeBase64UrlToString,
  CURRENT_SCHEMA_VERSION,
  SCHEMA_VERSION_PREFIX,
  type SharedHopPlan,
  type SharedBudgetPlan,
  type SharedSplitPlan,
} from './shareLink';

describe('src/core/shareLink', () => {
  // -------------------------------------------------------------------------
  // 1. Base64URL Primitives
  // -------------------------------------------------------------------------
  describe('Base64URL encoding/decoding primitives', () => {
    it('round-trips arbitrary UTF-8 text through encodeStringToBase64Url and decodeBase64UrlToString', () => {
      const texts = [
        'Hello World!',
        'Bandra West 🍺 Craft Beer',
        'Mumbai ₹5,000 budget',
        'Special chars: +/= ~!@#$%^&*()_+{}|:<>? []\\;',
        'मराठी / हिन्दी: चखना आणि बिअर',
      ];

      for (const text of texts) {
        const encoded = encodeStringToBase64Url(text);
        expect(encoded).not.toContain('+');
        expect(encoded).not.toContain('/');
        expect(encoded).not.toContain('=');
        const decoded = decodeBase64UrlToString(encoded);
        expect(decoded).toBe(text);
      }
    });

    it('round-trips raw byte buffers accurately', () => {
      const bytes = new Uint8Array([0, 255, 128, 64, 32, 16, 8, 4, 2, 1]);
      const encoded = bytesToBase64Url(bytes);
      const decoded = base64UrlToBytes(encoded);
      expect(Array.from(decoded)).toEqual(Array.from(bytes));
    });

    it('throws when decoding an empty or invalid base64url string', () => {
      expect(() => base64UrlToBytes('')).toThrow();
    });
  });

  // -------------------------------------------------------------------------
  // 2. Hop Plan Round-Trip Serialization
  // -------------------------------------------------------------------------
  describe('Hop Plan Serialization & Deserialization', () => {
    it('round-trips a standard 3-stop walking pub crawl plan', () => {
      const hopPlan: SharedHopPlan = {
        type: 'hop',
        version: 1,
        zoneId: 'bandra-west',
        venueIds: ['v_subko', 'v_effingut', 'v_bonobo'],
        travelMode: 'walk',
        dwellMinutes: 75,
        presetId: 'bandra-craft-trail',
      };

      const serialized = serializePlan(hopPlan);
      expect(serialized).toMatch(/^v1\.[A-Za-z0-9_-]+$/);

      const deserialized = deserializePlan(serialized);
      expect(deserialized).not.toBeNull();
      expect(deserialized?.type).toBe('hop');

      const plan = deserialized as SharedHopPlan;
      expect(plan.version).toBe(1);
      expect(plan.zoneId).toBe('bandra-west');
      expect(plan.venueIds).toEqual(['v_subko', 'v_effingut', 'v_bonobo']);
      expect(plan.travelMode).toBe('walk');
      expect(plan.dwellMinutes).toBe(75);
      expect(plan.presetId).toBe('bandra-craft-trail');
    });

    it('handles minimal hop plan with default dwell and travel mode', () => {
      const minimalHop: SharedHopPlan = {
        type: 'hop',
        venueIds: ['v_toit', 'v_doolally'],
      };

      const serialized = serializePlan(minimalHop);
      const deserialized = deserializePlan(serialized) as SharedHopPlan;

      expect(deserialized).not.toBeNull();
      expect(deserialized.type).toBe('hop');
      expect(deserialized.venueIds).toEqual(['v_toit', 'v_doolally']);
      expect(deserialized.travelMode).toBe('walk'); // default
      expect(deserialized.dwellMinutes).toBe(60); // default
      expect(deserialized.zoneId).toBeNull();
      expect(deserialized.presetId).toBeNull();
    });

    it('round-trips cab travel mode correctly', () => {
      const cabHop: SharedHopPlan = {
        type: 'hop',
        venueIds: ['v_subko', 'v_effingut'],
        travelMode: 'cab',
      };

      const serialized = serializePlan(cabHop);
      const deserialized = deserializePlan(serialized) as SharedHopPlan;
      expect(deserialized.travelMode).toBe('cab');
    });
  });

  // -------------------------------------------------------------------------
  // 3. Budget Plan Round-Trip Serialization
  // -------------------------------------------------------------------------
  describe('Budget Plan Serialization & Deserialization', () => {
    it('round-trips a detailed budget plan with food reserve and categories', () => {
      const budgetPlan: SharedBudgetPlan = {
        type: 'budget',
        version: 1,
        venueId: 'v_toit_lower_parel',
        zoneId: 'lower-parel',
        totalBudgetInr: 5000,
        people: 4,
        foodReservePct: 0.15,
        serviceChargePercent: 10,
        selectedCategories: ['beer', 'cocktail', 'food'],
      };

      const serialized = serializePlan(budgetPlan);
      expect(serialized).toMatch(/^v1\.[A-Za-z0-9_-]+$/);

      const deserialized = deserializePlan(serialized) as SharedBudgetPlan;
      expect(deserialized).not.toBeNull();
      expect(deserialized.type).toBe('budget');
      expect(deserialized.venueId).toBe('v_toit_lower_parel');
      expect(deserialized.zoneId).toBe('lower-parel');
      expect(deserialized.totalBudgetInr).toBe(5000);
      expect(deserialized.people).toBe(4);
      expect(deserialized.foodReservePct).toBe(0.15);
      expect(deserialized.serviceChargePercent).toBe(10);
      expect(deserialized.selectedCategories).toEqual(['beer', 'cocktail', 'food']);
    });

    it('handles minimal budget plan with default parameters', () => {
      const minimalBudget: SharedBudgetPlan = {
        type: 'budget',
        totalBudgetInr: 2500,
      };

      const serialized = serializePlan(minimalBudget);
      const deserialized = deserializePlan(serialized) as SharedBudgetPlan;

      expect(deserialized).not.toBeNull();
      expect(deserialized.totalBudgetInr).toBe(2500);
      expect(deserialized.people).toBe(2); // default
      expect(deserialized.foodReservePct).toBe(0); // default
      expect(deserialized.serviceChargePercent).toBe(0); // default
      expect(deserialized.venueId).toBeNull();
      expect(deserialized.zoneId).toBeNull();
    });
  });

  // -------------------------------------------------------------------------
  // 4. Split Plan Round-Trip Serialization
  // -------------------------------------------------------------------------
  describe('Split Plan Serialization & Deserialization', () => {
    it('round-trips an Equal Split plan with UPI payee and hotel tax profile', () => {
      const equalSplit: SharedSplitPlan = {
        type: 'split',
        splitMode: 'equal',
        totalBillInr: 4800,
        peopleCount: 4,
        participantNames: ['Alice', 'Bob', 'Charlie', 'Dan'],
        taxProfile: 'star_hotel',
        serviceChargePercent: 5,
        payeeUpiId: 'soham@okhdfcbank',
      };

      const serialized = serializePlan(equalSplit);
      const deserialized = deserializePlan(serialized) as SharedSplitPlan;

      expect(deserialized).not.toBeNull();
      expect(deserialized.type).toBe('split');
      expect(deserialized.splitMode).toBe('equal');
      expect(deserialized.totalBillInr).toBe(4800);
      expect(deserialized.peopleCount).toBe(4);
      expect(deserialized.participantNames).toEqual(['Alice', 'Bob', 'Charlie', 'Dan']);
      expect(deserialized.taxProfile).toBe('star_hotel');
      expect(deserialized.serviceChargePercent).toBe(5);
      expect(deserialized.payeeUpiId).toBe('soham@okhdfcbank');
    });

    it('round-trips an Itemized Fair-Share Split with item assignments', () => {
      const itemizedSplit: SharedSplitPlan = {
        type: 'split',
        splitMode: 'itemized',
        totalBillInr: 3200,
        peopleCount: 3,
        participantNames: ['Vikram', 'Asha', 'Rohan'],
        taxProfile: 'standalone',
        items: [
          {
            name: 'Craft Wheat Pint',
            priceInr: 450,
            quantity: 2,
            category: 'beer',
            assignedTo: ['Vikram', 'Rohan'],
            isShared: false,
          },
          {
            name: 'Signature Cocktail',
            priceInr: 650,
            quantity: 1,
            category: 'cocktail',
            assignedTo: ['Asha'],
            isShared: false,
          },
          {
            name: 'Peri Peri Fries',
            priceInr: 350,
            quantity: 1,
            category: 'food',
            isShared: true,
          },
        ],
      };

      const serialized = serializePlan(itemizedSplit);
      const deserialized = deserializePlan(serialized) as SharedSplitPlan;

      expect(deserialized).not.toBeNull();
      expect(deserialized.items).toHaveLength(3);
      expect(deserialized.items?.[0].name).toBe('Craft Wheat Pint');
      expect(deserialized.items?.[0].assignedTo).toEqual(['Vikram', 'Rohan']);
      expect(deserialized.items?.[2].isShared).toBe(true);
    });

    it('round-trips a Pub Crawl Stop Split with venue IDs', () => {
      const stopSplit: SharedSplitPlan = {
        type: 'split',
        splitMode: 'stop',
        crawlBudgetInr: 6000,
        peopleCount: 3,
        stopVenueIds: ['v_subko', 'v_effingut', 'v_bonobo'],
      };

      const serialized = serializePlan(stopSplit);
      const deserialized = deserializePlan(serialized) as SharedSplitPlan;

      expect(deserialized).not.toBeNull();
      expect(deserialized.splitMode).toBe('stop');
      expect(deserialized.crawlBudgetInr).toBe(6000);
      expect(deserialized.stopVenueIds).toEqual(['v_subko', 'v_effingut', 'v_bonobo']);
    });
  });

  // -------------------------------------------------------------------------
  // 5. URL Extraction & Input Formats
  // -------------------------------------------------------------------------
  describe('Input formats & URL extraction', () => {
    it('parses full URL with #plan= parameter', () => {
      const hop: SharedHopPlan = { type: 'hop', venueIds: ['v1', 'v2'] };
      const serialized = serializePlan(hop);
      const fullUrl = `https://peg.mishrasoham.com/app/hop#plan=${serialized}`;

      const deserialized = deserializePlan(fullUrl);
      expect(deserialized).not.toBeNull();
      expect(deserialized?.type).toBe('hop');
    });

    it('parses hash fragment with #plan= parameter', () => {
      const hop: SharedHopPlan = { type: 'hop', venueIds: ['v1', 'v2'] };
      const serialized = serializePlan(hop);
      const hash = `#plan=${serialized}`;

      const deserialized = deserializePlan(hash);
      expect(deserialized).not.toBeNull();
      expect(deserialized?.type).toBe('hop');
    });

    it('parses plan= parameter without leading #', () => {
      const hop: SharedHopPlan = { type: 'hop', venueIds: ['v1', 'v2'] };
      const serialized = serializePlan(hop);
      const queryParam = `plan=${serialized}`;

      const deserialized = deserializePlan(queryParam);
      expect(deserialized).not.toBeNull();
      expect(deserialized?.type).toBe('hop');
    });

    it('parses bare serialized string directly', () => {
      const hop: SharedHopPlan = { type: 'hop', venueIds: ['v1', 'v2'] };
      const serialized = serializePlan(hop);

      const deserialized = deserializePlan(serialized);
      expect(deserialized).not.toBeNull();
      expect(deserialized?.type).toBe('hop');
    });

    it('parses URL with query parameters followed by hash', () => {
      const hop: SharedHopPlan = { type: 'hop', venueIds: ['v1', 'v2'] };
      const serialized = serializePlan(hop);
      const complexUrl = `https://peg.mishrasoham.com/app/hop?theme=dark#plan=${serialized}&ref=whatsapp`;

      const deserialized = deserializePlan(complexUrl);
      expect(deserialized).not.toBeNull();
      expect(deserialized?.type).toBe('hop');
    });
  });

  // -------------------------------------------------------------------------
  // 6. Schema Versioning & Backward Compatibility
  // -------------------------------------------------------------------------
  describe('Schema versioning & compatibility', () => {
    it('verifies schema version constants', () => {
      expect(CURRENT_SCHEMA_VERSION).toBe(1);
      expect(SCHEMA_VERSION_PREFIX).toBe('v1');
    });

    it('rejects unsupported future schema version header (e.g. v2.XYZ)', () => {
      const validHop: SharedHopPlan = { type: 'hop', venueIds: ['v1'] };
      const serialized = serializePlan(validHop);
      // Replace v1. with v2.
      const v2Serialized = serialized.replace(/^v1\./, 'v2.');

      const result = parsePlanHash(v2Serialized);
      expect(result.success).toBe(false);
      expect(result.plan).toBeNull();
      expect(result.error).toContain("Unsupported schema version 'v2'");

      expect(deserializePlan(v2Serialized)).toBeNull();
    });

    it('rejects newer schema version in decoded JSON payload (v: 2)', () => {
      const futurePayload = {
        t: 'hop',
        v: 99,
        s: ['v1', 'v2'],
      };
      const encoded = encodeStringToBase64Url(JSON.stringify(futurePayload));
      const serialized = `v1.${encoded}`;

      const result = parsePlanHash(serialized);
      expect(result.success).toBe(false);
      expect(result.plan).toBeNull();
      expect(result.error).toContain('Plan schema version v99 is newer than supported version v1');
    });

    it('supports backward compatibility with unadorned legacy base64url payload (without v1. prefix)', () => {
      const legacyPayload = {
        t: 'hop',
        v: 1,
        s: ['v_subko', 'v_effingut'],
        z: 'bandra-west',
      };
      const unadorned = encodeStringToBase64Url(JSON.stringify(legacyPayload));

      const result = parsePlanHash(unadorned);
      expect(result.success).toBe(true);
      expect(result.plan).not.toBeNull();
      expect(result.plan?.type).toBe('hop');
      expect((result.plan as SharedHopPlan).venueIds).toEqual(['v_subko', 'v_effingut']);
    });
  });

  // -------------------------------------------------------------------------
  // 7. Corrupted Input Resilience
  // -------------------------------------------------------------------------
  describe('Corrupted input resilience & diagnostics', () => {
    it('returns null and diagnostic for empty string', () => {
      expect(deserializePlan('')).toBeNull();
      const result = parsePlanHash('');
      expect(result.success).toBe(false);
      expect(result.error).toContain('Empty or missing plan hash');
    });

    it('returns null for bare # or #plan=', () => {
      expect(deserializePlan('#')).toBeNull();
      expect(deserializePlan('#plan=')).toBeNull();
    });

    it('returns null and diagnostic for corrupted base64 string', () => {
      const corrupted = 'v1.not-valid-base64-content!@#$%^&*()';
      expect(deserializePlan(corrupted)).toBeNull();

      const result = parsePlanHash(corrupted);
      expect(result.success).toBe(false);
      expect(result.plan).toBeNull();
    });

    it('returns null and diagnostic for valid base64 with malformed JSON', () => {
      const notJson = encodeStringToBase64Url('THIS IS NOT JSON {{{');
      const serialized = `v1.${notJson}`;

      expect(deserializePlan(serialized)).toBeNull();
      const result = parsePlanHash(serialized);
      expect(result.success).toBe(false);
      expect(result.error).toContain('Malformed JSON');
    });

    it('returns null and diagnostic for unrecognized plan type', () => {
      const invalidType = { t: 'unsupported_tool', v: 1 };
      const encoded = encodeStringToBase64Url(JSON.stringify(invalidType));
      const serialized = `v1.${encoded}`;

      expect(deserializePlan(serialized)).toBeNull();
      const result = parsePlanHash(serialized);
      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid or incomplete plan structure');
    });

    it('returns null for hop plan with missing or empty stops array', () => {
      const emptyStops = { t: 'hop', v: 1, s: [] };
      const encoded = encodeStringToBase64Url(JSON.stringify(emptyStops));
      expect(deserializePlan(`v1.${encoded}`)).toBeNull();
    });

    it('returns null for budget plan with negative or zero budget', () => {
      const zeroBudget = { t: 'budget', v: 1, b: 0 };
      const encoded = encodeStringToBase64Url(JSON.stringify(zeroBudget));
      expect(deserializePlan(`v1.${encoded}`)).toBeNull();
    });

    it('throws when serializePlan is called with invalid input', () => {
      // @ts-expect-error Testing invalid runtime input
      expect(() => serializePlan(null)).toThrow('Cannot serialize invalid plan');
      // @ts-expect-error Testing invalid runtime input
      expect(() => serializePlan({ type: 'unknown' })).toThrow('Unsupported plan type');
    });
  });

  // -------------------------------------------------------------------------
  // 8. Utility & Summary Helpers
  // -------------------------------------------------------------------------
  describe('Utility & summary helpers', () => {
    it('buildShareUrl produces valid route with origin and hash', () => {
      const hop: SharedHopPlan = { type: 'hop', venueIds: ['v1', 'v2'] };
      const url = buildShareUrl(hop, 'https://peg.mishrasoham.com');

      expect(url).toMatch(/^https:\/\/peg\.mishrasoham\.com\/app\/hop#plan=v1\.[A-Za-z0-9_-]+$/);
    });

    it('buildShareUrl handles budget and split routes', () => {
      const budget: SharedBudgetPlan = { type: 'budget', totalBudgetInr: 3000 };
      const budgetUrl = buildShareUrl(budget, 'https://peg.mishrasoham.com');
      expect(budgetUrl).toContain('/app/budget#plan=v1.');

      const split: SharedSplitPlan = { type: 'split', splitMode: 'equal', totalBillInr: 1000 };
      const splitUrl = buildShareUrl(split, 'https://peg.mishrasoham.com');
      expect(splitUrl).toContain('/app/split#plan=v1.');
    });

    it('getPlanSummary generates clean readable titles', () => {
      const hop: SharedHopPlan = {
        type: 'hop',
        venueIds: ['v1', 'v2', 'v3'],
        travelMode: 'walk',
      };
      expect(getPlanSummary(hop)).toBe('3-Stop Walking Pub Crawl');

      const cabHop: SharedHopPlan = {
        type: 'hop',
        venueIds: ['v1', 'v2'],
        travelMode: 'cab',
      };
      expect(getPlanSummary(cabHop)).toBe('2-Stop Cab Pub Crawl');

      const budget: SharedBudgetPlan = {
        type: 'budget',
        totalBudgetInr: 4500,
        people: 3,
      };
      expect(getPlanSummary(budget)).toContain('₹4,500');
      expect(getPlanSummary(budget)).toContain('3 people');

      const split: SharedSplitPlan = {
        type: 'split',
        splitMode: 'itemized',
        totalBillInr: 2500,
      };
      expect(getPlanSummary(split)).toContain('Fair-Share Itemized');
      expect(getPlanSummary(split)).toContain('₹2,500');
    });
  });
});
