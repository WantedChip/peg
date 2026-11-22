/**
 * src/core/stopSplit.test.ts
 *
 * Comprehensive Vitest Unit Tests for Stop-by-Stop Budget Allocation & Spillover Engine.
 *
 * Validates:
 * - DoD 1: Leftover balance from stop 1 increases available budget at stop 2.
 * - DoD 2: Sum of allocated stop budgets + final leftover exactly equals total input budget.
 * - DoD 3: Manual slider overrides respect total budget ceiling.
 * - Stop weight calculation ($w_i$) based on median verified drink prices for preferred categories.
 * - Proportional allocation with Largest Remainder Rounding (Hamilton-Hare method).
 * - Interactive slider adjustment keeping grand total pinned.
 * - Edge cases: zero budget, negative budget, single stop, empty stops, missing prices, extreme budgets, dry days.
 */

import { describe, it, expect } from 'vitest';
import {
  allocateBudgetAcrossStops,
  calculateMedianPrice,
  calculateStopWeights,
  distributeIntegerBudget,
  distributeBudgetByWeights,
  adjustStopAllocations,
  unwrapStopInput,
  type StopInput,
  type StopSplitOptions,
} from './stopSplit';
import type { StopVenueLike } from './stopSplit';

// ---------------------------------------------------------------------------
// Test Fixtures & Synthetic Mock Venues
// ---------------------------------------------------------------------------

const MOCK_DATE = '2026-11-20T12:00:00.000Z';

/** Cheap dive bar with ₹100-₹200 verified drinks */
const mockDiveBar: StopVenueLike = {
  id: 'v_dive_corner',
  name: 'Dive Corner Bar',
  type: 'bar',
  tax_profile: 'standalone',
  menu: [
    { id: 'd1', category: 'beer', name: 'Lager Pint', price_inr: 150, verified_at: MOCK_DATE },
    { id: 'd2', category: 'rum', name: 'Dark Rum Peg', price_inr: 120, verified_at: MOCK_DATE },
    { id: 'd3', category: 'vodka', name: 'White Vodka Peg', price_inr: 180, verified_at: MOCK_DATE },
  ],
};

/** Mid-range craft brewery with ₹300-₹400 verified craft beers */
const mockBrewery: StopVenueLike = {
  id: 'v_craft_taproom',
  name: 'Craft Taproom',
  type: 'brewery',
  tax_profile: 'standalone',
  menu: [
    { id: 'b1', category: 'beer', name: 'Blonde Ale Pint', price_inr: 300, verified_at: MOCK_DATE },
    { id: 'b2', category: 'beer', name: 'IPA Pint', price_inr: 350, verified_at: MOCK_DATE },
    { id: 'b3', category: 'beer', name: 'Stout Pint', price_inr: 400, verified_at: MOCK_DATE },
    { id: 'b4', category: 'cocktail', name: 'Highball', price_inr: 450, verified_at: MOCK_DATE },
  ],
};

/** Upscale rooftop cocktail lounge with ₹600-₹800 verified cocktails */
const mockCocktailLounge: StopVenueLike = {
  id: 'v_sky_lounge',
  name: 'Sky Lounge',
  type: 'lounge',
  tax_profile: 'standalone',
  menu: [
    { id: 'c1', category: 'cocktail', name: 'Smoked Negroni', price_inr: 650, verified_at: MOCK_DATE },
    { id: 'c2', category: 'cocktail', name: 'Truffle Sour', price_inr: 750, verified_at: MOCK_DATE },
    { id: 'c3', category: 'cocktail', name: 'Old Fashioned', price_inr: 800, verified_at: MOCK_DATE },
    { id: 'c4', category: 'wine', name: 'Cabernet Glass', price_inr: 700, verified_at: MOCK_DATE },
  ],
};

/** Venue with unverified/invalid prices */
const mockUnverifiedVenue: StopVenueLike = {
  id: 'v_unverified',
  name: 'Mysterious Bar',
  type: 'bar',
  tax_profile: 'standalone',
  menu: [
    { id: 'u1', category: 'beer', name: 'Unverified Beer', price_inr: 200, verified_at: '' }, // empty verified_at
    { id: 'u2', category: 'beer', name: 'Rejected Beer', price_inr: 250, verified_at: MOCK_DATE, status: 'rejected' },
    { id: 'u3', category: 'beer', name: 'Free Beer', price_inr: 0, verified_at: MOCK_DATE }, // zero price
    { id: 'u4', category: 'beer', name: 'Unknown Price Beer', price_inr: null, verified_at: MOCK_DATE },
  ],
};

/** Venue with only food items (no drinks) */
const mockFoodOnlyVenue: StopVenueLike = {
  id: 'v_food_only',
  name: 'Food Shack',
  type: 'bar',
  tax_profile: 'standalone',
  menu: [
    { id: 'f1', category: 'food', name: 'Fries', price_inr: 200, verified_at: MOCK_DATE },
    { id: 'f2', category: 'food', name: 'Nachos', price_inr: 300, verified_at: MOCK_DATE },
  ],
};

describe('src/core/stopSplit.ts', () => {
  // -------------------------------------------------------------------------
  // 1. Math & Median Helper Tests
  // -------------------------------------------------------------------------
  describe('calculateMedianPrice', () => {
    it('returns 0 for empty or invalid input', () => {
      expect(calculateMedianPrice([])).toBe(0);
      expect(calculateMedianPrice([0, -10, NaN])).toBe(0);
    });

    it('calculates median for odd-length arrays', () => {
      expect(calculateMedianPrice([350])).toBe(350);
      expect(calculateMedianPrice([100, 300, 200])).toBe(200);
      expect(calculateMedianPrice([500, 100, 300, 400, 200])).toBe(300);
    });

    it('calculates rounded average median for even-length arrays', () => {
      expect(calculateMedianPrice([100, 200])).toBe(150);
      expect(calculateMedianPrice([100, 200, 300, 400])).toBe(250);
      expect(calculateMedianPrice([100, 250])).toBe(175);
    });
  });

  // -------------------------------------------------------------------------
  // 2. Stop Weights & Median Calculation Tests
  // -------------------------------------------------------------------------
  describe('calculateStopWeights', () => {
    it('calculates weights based on median verified drink price', () => {
      const stops = [mockDiveBar, mockBrewery, mockCocktailLounge];
      const result = calculateStopWeights(stops);

      // Dive bar: [120, 150, 180] -> median 150
      expect(result.details[0].medianPriceInr).toBe(150);
      expect(result.weights[0]).toBe(150);

      // Brewery: [300, 350, 400, 450] -> median (350+400)/2 = 375
      expect(result.details[1].medianPriceInr).toBe(375);
      expect(result.weights[1]).toBe(375);

      // Sky lounge: [650, 700, 750, 800] -> median (700+750)/2 = 725
      expect(result.details[2].medianPriceInr).toBe(725);
      expect(result.weights[2]).toBe(725);
    });

    it('filters by preferredCategories when calculating stop weights', () => {
      const stops = [mockBrewery, mockCocktailLounge];
      // Preferred category: 'beer'
      const result = calculateStopWeights(stops, { preferredCategories: ['beer'] });

      // Brewery has beers [300, 350, 400] -> median 350
      expect(result.details[0].medianPriceInr).toBe(350);
      expect(result.details[0].hasPreferredDrinks).toBe(true);
      expect(result.weights[0]).toBe(350);

      // Sky lounge has NO beers -> falls back to all verified drinks [650, 700, 750, 800] -> 725
      expect(result.details[1].hasPreferredDrinks).toBe(false);
      expect(result.details[1].medianPriceInr).toBe(725);
      expect(result.weights[1]).toBe(725);
    });

    it('assigns fallback average weight to venues without verified drink prices', () => {
      const stops = [mockDiveBar, mockUnverifiedVenue];
      const result = calculateStopWeights(stops);

      // Dive bar has median 150
      expect(result.weights[0]).toBe(150);
      // Unverified venue has 0 verified drinks, gets fallback weight 150 (average of valid medians)
      expect(result.details[1].medianPriceInr).toBe(0);
      expect(result.weights[1]).toBe(150);
    });

    it('assigns weight 1 to all venues when NO venues have verified drink prices', () => {
      const stops = [mockUnverifiedVenue, mockFoodOnlyVenue];
      const result = calculateStopWeights(stops);

      expect(result.weights).toEqual([1, 1]);
    });
  });

  // -------------------------------------------------------------------------
  // 3. Proportional Budget Distribution & Largest Remainder Method Tests
  // -------------------------------------------------------------------------
  describe('distributeIntegerBudget', () => {
    it('distributes budget exactly using Largest Remainder rounding', () => {
      // 1000 divided by weights [300, 400, 500] (sum 1200)
      // exact quotas: 250, 333.33, 416.67
      const alloc = distributeIntegerBudget(1000, [300, 400, 500]);
      expect(alloc).toEqual([250, 333, 417]);
      expect(alloc.reduce((a, b) => a + b, 0)).toBe(1000);
    });

    it('strictly preserves total budget across prime and difficult amounts', () => {
      const budgets = [1, 7, 333, 1000, 2467, 9999];
      const weights = [150, 375, 725];

      for (const b of budgets) {
        const alloc = distributeIntegerBudget(b, weights);
        const sum = alloc.reduce((x, y) => x + y, 0);
        expect(sum).toBe(b);
        expect(alloc.every((x) => x >= 0 && Number.isInteger(x))).toBe(true);
      }
    });

    it('handles zero budget safely', () => {
      const alloc = distributeIntegerBudget(0, [100, 200, 300]);
      expect(alloc).toEqual([0, 0, 0]);
    });
  });

  // -------------------------------------------------------------------------
  // 4. Manual Slider Overrides & Ceiling Enforcement (DoD 3)
  // -------------------------------------------------------------------------
  describe('Manual Slider Overrides (DoD 3)', () => {
    it('pins specific stops while distributing remaining budget proportionally', () => {
      const totalBudget = 3000;
      const weights = [100, 100, 100];
      // Stop 0 pinned to ₹1600; stops 1 and 2 should split remaining ₹1400 (₹700 each)
      const alloc = distributeBudgetByWeights(totalBudget, weights, [1600, null, null]);

      expect(alloc).toEqual([1600, 700, 700]);
      expect(alloc.reduce((a, b) => a + b, 0)).toBe(3000);
    });

    it('respects total budget ceiling when sum of manual overrides exceeds budget', () => {
      const totalBudget = 2000;
      const weights = [100, 100, 100];
      // Overrides sum to 1500 + 1500 = 3000 > 2000 ceiling!
      const alloc = distributeBudgetByWeights(totalBudget, weights, [1500, 1500, null]);

      // Must be scaled down so total equals 2000, unpinned gets 0
      expect(alloc.reduce((a, b) => a + b, 0)).toBe(2000);
      expect(alloc[0] + alloc[1]).toBe(2000);
      expect(alloc[2]).toBe(0);
      expect(alloc[0]).toBe(1000);
      expect(alloc[1]).toBe(1000);
    });

    it('scales down overrides proportionally when multiple overrides exceed ceiling', () => {
      const totalBudget = 1000;
      const weights = [100, 100, 100];
      // Overrides: 600, 900 (ratio 2:3, sum 1500)
      const alloc = distributeBudgetByWeights(totalBudget, weights, [600, 900, null]);

      expect(alloc.reduce((a, b) => a + b, 0)).toBe(1000);
      expect(alloc[0]).toBe(400); // 1000 * 600/1500 = 400
      expect(alloc[1]).toBe(600); // 1000 * 900/1500 = 600
      expect(alloc[2]).toBe(0);
    });

    it('clamps single extreme override to the total budget ceiling', () => {
      const totalBudget = 1000;
      const weights = [100, 100];
      const alloc = distributeBudgetByWeights(totalBudget, weights, [5000, null]);

      expect(alloc.reduce((a, b) => a + b, 0)).toBe(1000);
      expect(alloc).toEqual([1000, 0]);
    });

    it('supports interactive slider adjustment via adjustStopAllocations', () => {
      const totalBudget = 3000;
      const currentAlloc = [1000, 1000, 1000];

      // Drag stop 0 to 1800 -> other stops split remaining 1200 equally (600 each)
      const adjusted = adjustStopAllocations(totalBudget, currentAlloc, 0, 1800);
      expect(adjusted).toEqual([1800, 600, 600]);
      expect(adjusted.reduce((a, b) => a + b, 0)).toBe(3000);

      // Drag stop 1 to 3000 (all of it) -> stops 0 and 2 get 0
      const allIn = adjustStopAllocations(totalBudget, currentAlloc, 1, 3000);
      expect(allIn).toEqual([0, 3000, 0]);
      expect(allIn.reduce((a, b) => a + b, 0)).toBe(3000);

      // Drag with over-ceiling value (4000) -> clamped to 3000
      const clamped = adjustStopAllocations(totalBudget, currentAlloc, 2, 4000);
      expect(clamped).toEqual([0, 0, 3000]);
      expect(clamped.reduce((a, b) => a + b, 0)).toBe(3000);

      // Drag with negative value (-500) -> clamped to 0, remainder split
      const zeroed = adjustStopAllocations(totalBudget, currentAlloc, 0, -500);
      expect(zeroed[0]).toBe(0);
      expect(zeroed.reduce((a, b) => a + b, 0)).toBe(3000);
    });
  });

  // -------------------------------------------------------------------------
  // 5. Spillover & Carry-Forward Engine (DoD 1 & DoD 2)
  // -------------------------------------------------------------------------
  describe('allocateBudgetAcrossStops Spillover & Invariants (DoD 1 & DoD 2)', () => {
    it('DoD 1: Leftover balance from stop 1 increases available budget at stop 2', () => {
      // Setup a crawl where Stop 1 cannot spend all its budget
      // Stop 1: Dive bar with ₹150 beers
      // Stop 2: Brewery with ₹350 beers
      const totalBudget = 1000;
      const stops = [mockDiveBar, mockBrewery];

      const result = allocateBudgetAcrossStops(totalBudget, stops);

      expect(result.stops.length).toBe(2);

      const stop1 = result.stops[0];
      const stop2 = result.stops[1];

      // Stop 1 should have unspent leftover
      expect(stop1.spentInr).toBeLessThan(stop1.availableBudgetInr);
      expect(stop1.leftoverInr).toBeGreaterThan(0);

      // DoD 1 Verification:
      // Stop 2 spilloverInInr MUST equal Stop 1 leftoverInr
      expect(stop2.spilloverInInr).toBe(stop1.leftoverInr);

      // Stop 2 available budget MUST equal initial allocation + Stop 1 leftover
      expect(stop2.availableBudgetInr).toBe(stop2.initialAllocationInr + stop1.leftoverInr);
      expect(stop2.availableBudgetInr).toBeGreaterThan(stop2.initialAllocationInr);

      expect(result.hasSpillover).toBe(true);
    });

    it('enables Stop 2 to afford drinks that were unaffordable with initial allocation alone', () => {
      // Stop 1 has a single drink for ₹200 (tax inclusive)
      const stop1Venue: StopVenueLike = {
        id: 'v_single_stop1',
        name: 'Stop 1 Venue',
        tax_profile: 'standalone',
        menu: [{ id: 's1', category: 'beer', name: 'Standard Pint', price_inr: 200, price_includes_tax: 1, verified_at: MOCK_DATE }],
      };

      // Stop 2 has a single drink for ₹250 (tax inclusive)
      const stop2Venue: StopVenueLike = {
        id: 'v_single_stop2',
        name: 'Stop 2 Venue',
        tax_profile: 'standalone',
        menu: [{ id: 's2', category: 'beer', name: 'Craft Pint', price_inr: 250, price_includes_tax: 1, verified_at: MOCK_DATE }],
      };

      // Total budget 500. Initial allocation: Stop 1 = 350, Stop 2 = 150.
      // People: 1, maxPerItem: 1 so Stop 1 buys exactly 1 drink at ₹200.
      const stops: StopInput[] = [
        { venue: stop1Venue, manualBudgetInr: 350 },
        { venue: stop2Venue, manualBudgetInr: 150 },
      ];

      const result = allocateBudgetAcrossStops(500, stops, { people: 1 });
      const stop1 = result.stops[0];
      const stop2 = result.stops[1];

      // Stop 1 buys 1 drink for 200, leaves 150 unspent
      expect(stop1.spentInr).toBe(200);
      expect(stop1.leftoverInr).toBe(150);

      // Stop 2 initial allocation was 150 (not enough for ₹250 craft pint)
      expect(stop2.initialAllocationInr).toBe(150);

      // Spillover of 150 from Stop 1 increases Stop 2 available budget to 150 + 150 = 300
      expect(stop2.spilloverInInr).toBe(150);
      expect(stop2.availableBudgetInr).toBe(300);

      // With ₹300 available, Stop 2 can now afford the ₹250 craft pint!
      expect(stop2.spentInr).toBe(250);
      expect(stop2.leftoverInr).toBe(50);

      // Invariant holds
      expect(result.totalSpentInr + result.finalLeftoverInr).toBe(500);
    });

    it('DoD 2: Sum of allocated stop budgets + final leftover exactly equals total input budget', () => {
      const testBudgets = [250, 750, 1000, 1999, 3000, 5000, 7777, 12500];
      const stops = [mockDiveBar, mockBrewery, mockCocktailLounge];

      for (const budget of testBudgets) {
        const result = allocateBudgetAcrossStops(budget, stops);

        // 1. Initial allocations sum check
        const initialAllocSum = result.stops.reduce((sum, s) => sum + s.initialAllocationInr, 0);
        expect(initialAllocSum).toBe(budget);

        // 2. Spent + Final Leftover sum check (DoD 2)
        const totalSpent = result.stops.reduce((sum, s) => sum + s.spentInr, 0);
        expect(result.totalSpentInr).toBe(totalSpent);
        expect(totalSpent + result.finalLeftoverInr).toBe(budget);

        // 3. Per-stop balance equation: availableBudget = spent + leftover
        for (const s of result.stops) {
          expect(s.availableBudgetInr).toBe(s.spentInr + s.foodReserveInr + s.leftoverInr);
        }
      }
    });

    it('cascades spillover across 4 consecutive stops correctly', () => {
      // 4 stops: Dive bar -> Brewery -> Sky lounge -> Dive bar
      const stops = [mockDiveBar, mockBrewery, mockCocktailLounge, mockDiveBar];
      const totalBudget = 4000;

      const result = allocateBudgetAcrossStops(totalBudget, stops);

      expect(result.stops.length).toBe(4);

      // Each stop i > 0 receives spillover from stop i-1
      for (let i = 1; i < result.stops.length; i++) {
        expect(result.stops[i].spilloverInInr).toBe(result.stops[i - 1].leftoverInr);
        expect(result.stops[i].availableBudgetInr).toBe(
          result.stops[i].initialAllocationInr + result.stops[i].spilloverInInr
        );
      }

      // Final leftover is the leftover of the 4th stop
      expect(result.finalLeftoverInr).toBe(result.stops[3].leftoverInr);

      // Grand total invariant
      expect(result.totalSpentInr + result.finalLeftoverInr).toBe(totalBudget);
    });

    it('assigns all remaining leftover balance to the final stop', () => {
      const stops = [mockDiveBar, mockBrewery];
      const result = allocateBudgetAcrossStops(2000, stops);

      const finalStop = result.stops[result.stops.length - 1];
      expect(result.finalLeftoverInr).toBe(finalStop.leftoverInr);
    });
  });

  // -------------------------------------------------------------------------
  // 6. Manual Overrides in allocateBudgetAcrossStops
  // -------------------------------------------------------------------------
  describe('allocateBudgetAcrossStops with Manual Overrides', () => {
    it('accepts manual overrides via stop object property manualBudgetInr', () => {
      const stops: StopInput[] = [
        { venue: mockDiveBar, manualBudgetInr: 1200 },
        { venue: mockBrewery },
        { venue: mockCocktailLounge },
      ];

      const result = allocateBudgetAcrossStops(3000, stops);

      expect(result.stops[0].isManualOverride).toBe(true);
      expect(result.stops[0].initialAllocationInr).toBe(1200);

      // Stops 1 and 2 split the remaining 1800
      const remainingSum = result.stops[1].initialAllocationInr + result.stops[2].initialAllocationInr;
      expect(remainingSum).toBe(1800);

      expect(result.totalSpentInr + result.finalLeftoverInr).toBe(3000);
    });

    it('accepts manual overrides via options.manualAllocations array', () => {
      const stops = [mockDiveBar, mockBrewery, mockCocktailLounge];
      const options: StopSplitOptions = {
        manualAllocations: [500, 1000, null],
      };

      const result = allocateBudgetAcrossStops(3000, stops, options);

      expect(result.stops[0].initialAllocationInr).toBe(500);
      expect(result.stops[1].initialAllocationInr).toBe(1000);
      expect(result.stops[2].initialAllocationInr).toBe(1500); // 3000 - 1500 = 1500

      expect(result.totalSpentInr + result.finalLeftoverInr).toBe(3000);
    });

    it('accepts manual overrides via options.manualAllocations record keyed by venueId', () => {
      const stops = [mockDiveBar, mockBrewery, mockCocktailLounge];
      const options: StopSplitOptions = {
        manualAllocations: {
          v_dive_corner: 800,
          v_sky_lounge: 1400,
        },
      };

      const result = allocateBudgetAcrossStops(3000, stops, options);

      expect(result.stops[0].initialAllocationInr).toBe(800);
      expect(result.stops[2].initialAllocationInr).toBe(1400);
      expect(result.stops[1].initialAllocationInr).toBe(800); // 3000 - 2200 = 800

      expect(result.totalSpentInr + result.finalLeftoverInr).toBe(3000);
    });

    it('scales down overrides when options.manualAllocations exceeds total budget', () => {
      const stops = [mockDiveBar, mockBrewery];
      const options: StopSplitOptions = {
        manualAllocations: [2000, 2000], // Sum 4000 > 2500 ceiling
      };

      const result = allocateBudgetAcrossStops(2500, stops, options);

      const initialSum = result.stops.reduce((sum, s) => sum + s.initialAllocationInr, 0);
      expect(initialSum).toBe(2500);
      expect(result.totalSpentInr + result.finalLeftoverInr).toBe(2500);
    });
  });

  // -------------------------------------------------------------------------
  // 7. Edge Cases
  // -------------------------------------------------------------------------
  describe('Edge Cases', () => {
    it('handles single stop crawl gracefully', () => {
      const stops = [mockBrewery];
      const result = allocateBudgetAcrossStops(1000, stops);

      expect(result.stops.length).toBe(1);
      expect(result.stops[0].initialAllocationInr).toBe(1000);
      expect(result.stops[0].availableBudgetInr).toBe(1000);
      expect(result.stops[0].spilloverInInr).toBe(0);
      expect(result.hasSpillover).toBe(false);

      expect(result.totalSpentInr + result.finalLeftoverInr).toBe(1000);
    });

    it('handles empty stops array gracefully', () => {
      const result = allocateBudgetAcrossStops(1500, []);

      expect(result.stops).toEqual([]);
      expect(result.totalSpentInr).toBe(0);
      expect(result.finalLeftoverInr).toBe(1500);
      expect(result.hasSpillover).toBe(false);
    });

    it('handles zero budget gracefully', () => {
      const stops = [mockDiveBar, mockBrewery];
      const result = allocateBudgetAcrossStops(0, stops);

      expect(result.totalBudgetInr).toBe(0);
      expect(result.totalSpentInr).toBe(0);
      expect(result.finalLeftoverInr).toBe(0);
      expect(result.stops.every((s) => s.initialAllocationInr === 0 && s.spentInr === 0)).toBe(true);
    });

    it('sanitizes negative budgets to zero', () => {
      const stops = [mockDiveBar];
      const result = allocateBudgetAcrossStops(-500, stops);

      expect(result.totalBudgetInr).toBe(0);
      expect(result.totalSpentInr).toBe(0);
      expect(result.finalLeftoverInr).toBe(0);
    });

    it('sanitizes floating point budgets to integer rupees', () => {
      const stops = [mockDiveBar, mockBrewery];
      const result = allocateBudgetAcrossStops(1999.75, stops);

      expect(Number.isInteger(result.totalBudgetInr)).toBe(true);
      expect(result.totalSpentInr + result.finalLeftoverInr).toBe(result.totalBudgetInr);
    });

    it('handles venues with missing/unverified prices by carrying 100% of their allocation forward', () => {
      // Crawl with Unverified Venue as stop 1, then Dive Bar as stop 2
      const stops = [mockUnverifiedVenue, mockDiveBar];
      const totalBudget = 1000;

      const result = allocateBudgetAcrossStops(totalBudget, stops);

      const unverifiedStop = result.stops[0];
      const diveStop = result.stops[1];

      // Unverified venue cannot buy any drinks (no verified prices)
      expect(unverifiedStop.spentInr).toBe(0);
      // Its full allocation spills forward
      expect(unverifiedStop.leftoverInr).toBe(unverifiedStop.initialAllocationInr);
      expect(diveStop.spilloverInInr).toBe(unverifiedStop.initialAllocationInr);

      // Grand total preserved
      expect(result.totalSpentInr + result.finalLeftoverInr).toBe(totalBudget);
    });

    it('handles venues with only food items similarly', () => {
      const stops = [mockFoodOnlyVenue, mockBrewery];
      const result = allocateBudgetAcrossStops(1000, stops);

      expect(result.stops[0].spentInr).toBe(0);
      expect(result.stops[0].leftoverInr).toBe(result.stops[0].initialAllocationInr);
      expect(result.stops[1].spilloverInInr).toBe(result.stops[0].leftoverInr);
      expect(result.totalSpentInr + result.finalLeftoverInr).toBe(1000);
    });

    it('handles Dry Day correctly by carrying all funds forward to the final stop', () => {
      const stops = [mockDiveBar, mockBrewery, mockCocktailLounge];
      const result = allocateBudgetAcrossStops(3000, stops, { isDryDay: true });

      // On a dry day, alcohol cannot be purchased
      for (const s of result.stops) {
        expect(s.spentInr).toBe(0);
      }
      expect(result.totalSpentInr).toBe(0);
      expect(result.finalLeftoverInr).toBe(3000);
      expect(result.hasSpillover).toBe(true);
    });

    it('handles food reserve percentage correctly', () => {
      // 20% food reserve
      const stops = [mockBrewery];
      const result = allocateBudgetAcrossStops(1000, stops, { foodReservePct: 0.2 });

      expect(result.stops[0].foodReserveInr).toBe(200);
      expect(result.totalFoodReserveInr).toBe(200);
      expect(result.totalSpentInr + result.totalFoodReserveInr + result.finalLeftoverInr).toBe(1000);
    });

    it('handles large budgets without performance degradation or overflows', () => {
      const stops = [mockDiveBar, mockBrewery, mockCocktailLounge];
      const startTime = performance.now();
      const result = allocateBudgetAcrossStops(50000, stops);
      const durationMs = performance.now() - startTime;

      expect(result.totalSpentInr + result.finalLeftoverInr).toBe(50000);
      expect(durationMs).toBeLessThan(150); // fast execution
    });
  });

  // -------------------------------------------------------------------------
  // 8. unwrapStopInput Helper Tests
  // -------------------------------------------------------------------------
  describe('unwrapStopInput', () => {
    it('unwraps plain venue object correctly', () => {
      const { venue, venueId, venueName, manualOverrideInr } = unwrapStopInput(mockDiveBar, 0);
      expect(venue).toBe(mockDiveBar);
      expect(venueId).toBe('v_dive_corner');
      expect(venueName).toBe('Dive Corner Bar');
      expect(manualOverrideInr).toBeNull();
    });

    it('unwraps StopBudgetInput wrapper object correctly', () => {
      const wrapped: StopInput = {
        venue: mockBrewery,
        manualBudgetInr: 850,
      };
      const { venue, venueId, venueName, manualOverrideInr } = unwrapStopInput(wrapped, 1);
      expect(venue).toBe(mockBrewery);
      expect(venueId).toBe('v_craft_taproom');
      expect(venueName).toBe('Craft Taproom');
      expect(manualOverrideInr).toBe(850);
    });

    it('handles missing properties with safe defaults', () => {
      const { venueId, venueName, manualOverrideInr } = unwrapStopInput({}, 2);
      expect(venueId).toBe('stop_2');
      expect(venueName).toBe('Stop 3');
      expect(manualOverrideInr).toBeNull();
    });
  });
});
