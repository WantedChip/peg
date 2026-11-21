/**
 * src/core/budget.test.ts
 *
 * Comprehensive unit tests for Bounded Knapsack Drink Optimization Engine (v0.5.1).
 *
 * Verifies Definition of Done:
 * - [x] Knapsack never exceeds the allocated rupee budget.
 * - [x] Maximum item repetition respects the group variety cap.
 * - [x] Venues without verified prices are strictly excluded.
 * - [x] Algorithm runs under 5ms even for large budgets.
 */

import { describe, expect, it } from 'vitest';
import {
  BASE_DRINK_UTILITY,
  SIGNATURE_DRINK_BONUS,
  VARIETY_BONUS_PER_EXTRA_ITEM,
  HAPPY_HOUR_RANKING_BONUS,
  DISTANCE_PENALTY_PER_KM,
  DEFAULT_PEOPLE_COUNT,
  DEFAULT_FOOD_RESERVE_PCT,
  DEFAULT_RUPEE_STEP,
  DRINK_CATEGORIES,
  isDrinkCategory,
  isPriceVerified,
  isVenueEligibleForBudget,
  getVerifiedDrinkItems,
  calculateItemCap,
  computeGcd,
  computeRupeeStep,
  calculateVarietyBonus,
  calculateItemUtility,
  optimizeDrinkBasket,
  createVenueBudgetPlan,
  rankVenuesForBudget,
  planBudget,
  generatePlanJustification,
  type CandidateDrinkItem,
  type BudgetPlanOptions,
  type DrinkBasketOptimizationResult,
} from './budget';
import type { Category, MenuItem, Venue } from './types';
import venuesFixture from '../../fixtures/venues.json';

describe('Bounded Knapsack Drink Optimization Engine (v0.5.1)', () => {
  // -------------------------------------------------------------------------
  // 1. Constants & Category Classifications
  // -------------------------------------------------------------------------
  describe('Constants & Category Classifications', () => {
    it('defines standard domain scoring constants', () => {
      expect(BASE_DRINK_UTILITY).toBe(1.0);
      expect(SIGNATURE_DRINK_BONUS).toBe(0.2);
      expect(VARIETY_BONUS_PER_EXTRA_ITEM).toBe(0.2);
      expect(HAPPY_HOUR_RANKING_BONUS).toBe(1.0);
      expect(DISTANCE_PENALTY_PER_KM).toBe(0.1);
      expect(DEFAULT_PEOPLE_COUNT).toBe(2);
      expect(DEFAULT_FOOD_RESERVE_PCT).toBe(0.0);
      expect(DEFAULT_RUPEE_STEP).toBe(10);
    });

    it('identifies recognized drink categories and rejects non-drinks', () => {
      const drinks = [
        'beer',
        'whisky',
        'vodka',
        'rum',
        'gin',
        'tequila',
        'wine',
        'cocktail',
        'mocktail',
      ];
      for (const d of drinks) {
        expect(isDrinkCategory(d)).toBe(true);
        expect(DRINK_CATEGORIES.has(d as Category)).toBe(true);
      }

      expect(isDrinkCategory('food')).toBe(false);
      expect(isDrinkCategory('other')).toBe(false);
      expect(isDrinkCategory('merchandise')).toBe(false);
      expect(isDrinkCategory('')).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // 2. Strict Price & Venue Verification (DoD Constraint 3)
  // -------------------------------------------------------------------------
  describe('Strict Verification Checks (G1 & DoD 3)', () => {
    it('accepts valid, verified menu items with positive integer prices', () => {
      const validItem = {
        id: 'item_1',
        name: 'Craft Beer',
        category: 'beer',
        price_inr: 350,
        verified_at: '2026-11-20T12:00:00.000Z',
      };
      expect(isPriceVerified(validItem)).toBe(true);

      // Also accepts camelCase
      const validCamel = {
        id: 'item_2',
        name: 'Cocktail',
        cat: 'cocktail',
        priceInr: 450,
        verifiedAt: '2026-11-20T12:00:00.000Z',
      };
      expect(isPriceVerified(validCamel)).toBe(true);
    });

    it('rejects unverified prices, missing timestamps, and negative/zero/fractional prices', () => {
      // Missing price
      expect(isPriceVerified({ name: 'Beer', verified_at: '2026-11-20T12:00:00.000Z' })).toBe(false);
      // Zero or negative price
      expect(isPriceVerified({ price_inr: 0, verified_at: '2026-11-20T12:00:00.000Z' })).toBe(false);
      expect(isPriceVerified({ price_inr: -200, verified_at: '2026-11-20T12:00:00.000Z' })).toBe(false);
      // Non-integer price
      expect(isPriceVerified({ price_inr: 250.5, verified_at: '2026-11-20T12:00:00.000Z' })).toBe(false);
      // Missing verified_at
      expect(isPriceVerified({ price_inr: 300 })).toBe(false);
      expect(isPriceVerified({ price_inr: 300, verified_at: null })).toBe(false);
      expect(isPriceVerified({ price_inr: 300, verified_at: '' })).toBe(false);
      expect(isPriceVerified({ price_inr: 300, verified_at: 'not-a-date' })).toBe(false);
      // Rejected status
      expect(isPriceVerified({ price_inr: 300, verified_at: '2026-11-20T12:00:00.000Z', status: 'rejected' })).toBe(false);
      // Null or non-object
      expect(isPriceVerified(null)).toBe(false);
      expect(isPriceVerified(undefined)).toBe(false);
      expect(isPriceVerified('item')).toBe(false);
    });

    it('strictly excludes venues without verified drink prices from planning', () => {
      // Null / empty venue
      expect(isVenueEligibleForBudget(null)).toBe(false);
      expect(isVenueEligibleForBudget({})).toBe(false);
      expect(isVenueEligibleForBudget({ menu: [] })).toBe(false);

      // Venue with only food
      const foodOnlyVenue = {
        id: 'v_food',
        name: 'Diner',
        menu: [
          { name: 'Burger', category: 'food', price_inr: 300, verified_at: '2026-11-20T12:00:00.000Z' },
          { name: 'Fries', category: 'food', price_inr: 150, verified_at: '2026-11-20T12:00:00.000Z' },
        ],
      };
      expect(isVenueEligibleForBudget(foodOnlyVenue)).toBe(false);

      // Venue with drinks but unverified prices
      const unverifiedDrinksVenue = {
        id: 'v_unverified',
        name: 'Unverified Bar',
        menu: [
          { name: 'Beer', category: 'beer', price_inr: 250, verified_at: null },
          { name: 'Cocktail', category: 'cocktail', price_inr: 0, verified_at: '2026-11-20T12:00:00.000Z' },
        ],
      };
      expect(isVenueEligibleForBudget(unverifiedDrinksVenue)).toBe(false);

      // Venue with rejected drinks
      const rejectedDrinksVenue = {
        id: 'v_rejected',
        name: 'Rejected Bar',
        menu: [
          { name: 'Beer', category: 'beer', price_inr: 250, verified_at: '2026-11-20T12:00:00.000Z', status: 'rejected' },
        ],
      };
      expect(isVenueEligibleForBudget(rejectedDrinksVenue)).toBe(false);

      // Venue with at least one verified drink
      const validVenue = {
        id: 'v_valid',
        name: 'Valid Pub',
        menu: [
          { name: 'Fries', category: 'food', price_inr: 150, verified_at: '2026-11-20T12:00:00.000Z' },
          { name: 'Craft Pint', category: 'beer', price_inr: 350, verified_at: '2026-11-20T12:00:00.000Z' },
        ],
      };
      expect(isVenueEligibleForBudget(validVenue)).toBe(true);
    });

    it('extracts candidate items and calculates effective prices with Maharashtra tax', () => {
      const venue = {
        id: 'v_tax_test',
        tax_profile: 'standalone',
        menu: [
          {
            id: 'm1',
            name: 'Craft Blonde Pint',
            category: 'beer',
            price_inr: 350,
            price_includes_tax: 0, // Exclusive of 10% VAT
            is_signature: true,
            verified_at: '2026-11-20T12:00:00.000Z',
          },
          {
            id: 'm2',
            name: 'Stout Pint',
            category: 'beer',
            price_inr: 300,
            price_includes_tax: 1, // Inclusive of tax
            is_signature: false,
            verified_at: '2026-11-20T12:00:00.000Z',
          },
          {
            id: 'm3',
            name: 'Nachos',
            category: 'food', // Food is filtered out
            price_inr: 250,
            verified_at: '2026-11-20T12:00:00.000Z',
          },
        ],
      };

      const candidates = getVerifiedDrinkItems(venue);
      expect(candidates).toHaveLength(2);

      // m1: 350 + 10% VAT (35) = 385 INR, utility = 1.2 (signature)
      expect(candidates[0].id).toBe('m1');
      expect(candidates[0].effectivePriceInr).toBe(385);
      expect(candidates[0].isSignature).toBe(true);
      expect(candidates[0].unitUtility).toBe(1.2);

      // m2: 300 tax-inclusive = 300 INR, utility = 1.0 (non-signature)
      expect(candidates[1].id).toBe('m2');
      expect(candidates[1].effectivePriceInr).toBe(300);
      expect(candidates[1].isSignature).toBe(false);
      expect(candidates[1].unitUtility).toBe(1.0);
    });
  });

  // -------------------------------------------------------------------------
  // 3. Mathematical Helpers & Rupee Steps
  // -------------------------------------------------------------------------
  describe('Mathematical & Rupee Step Calculations', () => {
    it('computes greatest common divisor (GCD) accurately', () => {
      expect(computeGcd(300, 450)).toBe(150);
      expect(computeGcd(250, 350)).toBe(50);
      expect(computeGcd(299, 300)).toBe(1);
      expect(computeGcd(50, 0)).toBe(50);
      expect(computeGcd(0, 50)).toBe(50);
      expect(computeGcd(-100, 250)).toBe(50);
    });

    it('computes rupee step sizes across price sets', () => {
      expect(computeRupeeStep([300, 450, 600])).toBe(150);
      expect(computeRupeeStep([250, 380, 550])).toBe(10);
      expect(computeRupeeStep([350, 385])).toBe(35);
      expect(computeRupeeStep([299, 300])).toBe(1);
      expect(computeRupeeStep([])).toBe(DEFAULT_RUPEE_STEP);
    });

    it('calculates variety caps according to ceil(people * 2)', () => {
      expect(calculateItemCap(1)).toBe(2);
      expect(calculateItemCap(2)).toBe(4);
      expect(calculateItemCap(3)).toBe(6);
      expect(calculateItemCap(4)).toBe(8);
      expect(calculateItemCap(5)).toBe(10);
      // Handles 0 or negative group size gracefully
      expect(calculateItemCap(0)).toBe(4); // defaults to 2 people
      expect(calculateItemCap(-3)).toBe(4);
      // Supports explicit maxPerItem override
      expect(calculateItemCap(2, 3)).toBe(3);
    });

    it('calculates variety bonus for diverse baskets', () => {
      expect(calculateVarietyBonus(0)).toBe(0);
      expect(calculateVarietyBonus(1)).toBe(0);
      expect(calculateVarietyBonus(2)).toBe(0.2);
      expect(calculateVarietyBonus(3)).toBe(0.4);
      expect(calculateVarietyBonus(4)).toBe(0.6);
    });

    it('calculates item utilities with signature bonus', () => {
      expect(calculateItemUtility(false)).toBe(1.0);
      expect(calculateItemUtility(true)).toBe(1.2);
    });
  });

  // -------------------------------------------------------------------------
  // 4. Bounded Knapsack Core Engine (DoD 1 & DoD 2)
  // -------------------------------------------------------------------------
  describe('Bounded Knapsack Optimization Engine', () => {
    const sampleCandidates: CandidateDrinkItem[] = [
      {
        item: {} as MenuItem,
        id: 'c1',
        name: 'Craft Blonde Ale',
        category: 'beer',
        serving: 'pint',
        basePriceInr: 300,
        effectivePriceInr: 330, // 300 + 10%
        taxAmountInr: 30,
        taxType: 'vat',
        serviceChargeAmountInr: 0,
        isSignature: true, // 1.2 utility
        priceIncludesTax: false,
        isEstimated: false,
        unitUtility: 1.2,
      },
      {
        item: {} as MenuItem,
        id: 'c2',
        name: 'Lager Pint',
        category: 'beer',
        serving: 'pint',
        basePriceInr: 250,
        effectivePriceInr: 275, // 250 + 10%
        taxAmountInr: 25,
        taxType: 'vat',
        serviceChargeAmountInr: 0,
        isSignature: false, // 1.0 utility
        priceIncludesTax: false,
        isEstimated: false,
        unitUtility: 1.0,
      },
      {
        item: {} as MenuItem,
        id: 'c3',
        name: 'Signature Highball Cocktail',
        category: 'cocktail',
        serving: 'glass',
        basePriceInr: 450,
        effectivePriceInr: 495, // 450 + 10%
        taxAmountInr: 45,
        taxType: 'vat',
        serviceChargeAmountInr: 0,
        isSignature: true, // 1.2 utility
        priceIncludesTax: false,
        isEstimated: false,
        unitUtility: 1.2,
      },
    ];

    it('DoD 1: Knapsack never exceeds the allocated rupee budget', () => {
      const budgetTiers = [500, 1000, 1500, 2000, 3000, 5000, 10000];

      for (const budget of budgetTiers) {
        const result = optimizeDrinkBasket({
          items: sampleCandidates,
          allocatedDrinkBudgetInr: budget,
          itemCap: 4, // 2 people
        });

        // The knapsack total effective spent MUST NEVER exceed the budget
        expect(result.totalSpentInr).toBeLessThanOrEqual(budget);
        expect(result.leftoverInr).toBe(budget - result.totalSpentInr);
        expect(result.leftoverInr).toBeGreaterThanOrEqual(0);

        // Sum of item effective costs matches totalSpentInr
        const sumItemEffective = result.items.reduce(
          (sum, it) => sum + it.lineEffectiveTotalInr,
          0
        );
        expect(sumItemEffective).toBe(result.totalSpentInr);
      }
    });

    it('DoD 2: Maximum item repetition respects the group variety cap', () => {
      // Test 1 person (cap = 2)
      const cap1 = calculateItemCap(1);
      expect(cap1).toBe(2);

      const result1 = optimizeDrinkBasket({
        items: sampleCandidates,
        allocatedDrinkBudgetInr: 5000, // plenty of budget
        itemCap: cap1,
      });

      for (const it of result1.items) {
        expect(it.quantity).toBeLessThanOrEqual(2);
      }

      // Test 2 people (cap = 4)
      const cap2 = calculateItemCap(2);
      expect(cap2).toBe(4);

      const result2 = optimizeDrinkBasket({
        items: sampleCandidates,
        allocatedDrinkBudgetInr: 10000,
        itemCap: cap2,
      });

      for (const it of result2.items) {
        expect(it.quantity).toBeLessThanOrEqual(4);
      }

      // Test 4 people (cap = 8)
      const cap4 = calculateItemCap(4);
      expect(cap4).toBe(8);

      const result4 = optimizeDrinkBasket({
        items: sampleCandidates,
        allocatedDrinkBudgetInr: 20000,
        itemCap: cap4,
      });

      for (const it of result4.items) {
        expect(it.quantity).toBeLessThanOrEqual(8);
      }
    });

    it('prioritizes signature items for higher utility', () => {
      // Create two items with identical prices (₹300), one signature and one regular
      const testItems: CandidateDrinkItem[] = [
        {
          item: {} as MenuItem,
          id: 'reg',
          name: 'Regular Beer',
          category: 'beer',
          serving: 'pint',
          basePriceInr: 300,
          effectivePriceInr: 300,
          taxAmountInr: 0,
          taxType: 'vat',
          serviceChargeAmountInr: 0,
          isSignature: false,
          priceIncludesTax: true,
          isEstimated: false,
          unitUtility: 1.0,
        },
        {
          item: {} as MenuItem,
          id: 'sig',
          name: 'Signature Beer',
          category: 'beer',
          serving: 'pint',
          basePriceInr: 300,
          effectivePriceInr: 300,
          taxAmountInr: 0,
          taxType: 'vat',
          serviceChargeAmountInr: 0,
          isSignature: true,
          priceIncludesTax: true,
          isEstimated: false,
          unitUtility: 1.2,
        },
      ];

      // Budget for 1 drink: ₹300
      const result = optimizeDrinkBasket({
        items: testItems,
        allocatedDrinkBudgetInr: 300,
        itemCap: 2,
      });

      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe('sig');
      expect(result.items[0].unitUtility).toBe(1.2);
      expect(result.totalUtility).toBe(1.2);
    });

    it('breaks ties on equal utility by picking lower cost to leave more leftover rupees', () => {
      // Two items with the same utility (1.0), but different costs (₹300 vs ₹350)
      const testItems: CandidateDrinkItem[] = [
        {
          item: {} as MenuItem,
          id: 'cheaper',
          name: 'Cheaper Beer',
          category: 'beer',
          serving: 'pint',
          basePriceInr: 300,
          effectivePriceInr: 300,
          taxAmountInr: 0,
          taxType: 'vat',
          serviceChargeAmountInr: 0,
          isSignature: false,
          priceIncludesTax: true,
          isEstimated: false,
          unitUtility: 1.0,
        },
        {
          item: {} as MenuItem,
          id: 'pricier',
          name: 'Pricier Beer',
          category: 'beer',
          serving: 'pint',
          basePriceInr: 350,
          effectivePriceInr: 350,
          taxAmountInr: 0,
          taxType: 'vat',
          serviceChargeAmountInr: 0,
          isSignature: false,
          priceIncludesTax: true,
          isEstimated: false,
          unitUtility: 1.0,
        },
      ];

      const result = optimizeDrinkBasket({
        items: testItems,
        allocatedDrinkBudgetInr: 380,
        itemCap: 1,
      });

      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe('cheaper');
      expect(result.leftoverInr).toBe(80); // 380 - 300 = 80 (rather than 380 - 350 = 30)
    });

    it('handles zero budget and insufficient budget gracefully', () => {
      // Zero budget
      const zeroResult = optimizeDrinkBasket({
        items: sampleCandidates,
        allocatedDrinkBudgetInr: 0,
        itemCap: 4,
      });
      expect(zeroResult.items).toHaveLength(0);
      expect(zeroResult.totalSpentInr).toBe(0);
      expect(zeroResult.leftoverInr).toBe(0);
      expect(zeroResult.totalUtility).toBe(0);

      // Insufficient budget (₹100 is less than cheapest ₹275 item)
      const underResult = optimizeDrinkBasket({
        items: sampleCandidates,
        allocatedDrinkBudgetInr: 100,
        itemCap: 4,
      });
      expect(underResult.items).toHaveLength(0);
      expect(underResult.totalSpentInr).toBe(0);
      expect(underResult.leftoverInr).toBe(100);
      expect(underResult.totalUtility).toBe(0);
    });
  });

  // -------------------------------------------------------------------------
  // 5. Food Reserve Deduction & Justification (Step 2 & Step 6)
  // -------------------------------------------------------------------------
  describe('Food Reserve Deduction & Plan Structure', () => {
    const venue = {
      id: 'v_reserve_test',
      name: 'Bandra Taproom',
      type: 'brewery',
      tax_profile: 'standalone',
      menu: [
        {
          id: 'm1',
          name: 'Craft Ale Pint',
          category: 'beer',
          price_inr: 350,
          price_includes_tax: 0, // 385 effective
          is_signature: true,
          verified_at: '2026-11-20T12:00:00.000Z',
        },
        {
          id: 'm2',
          name: 'Stout Pint',
          category: 'beer',
          price_inr: 300,
          price_includes_tax: 0, // 330 effective
          is_signature: false,
          verified_at: '2026-11-20T12:00:00.000Z',
        },
      ],
    };

    it('deducts food reserve percentage before knapsack execution', () => {
      const options: BudgetPlanOptions = {
        totalBudgetInr: 2000,
        people: 2,
        foodReservePct: 0.20, // 20% = ₹400
      };

      const plan = createVenueBudgetPlan(venue, options);
      expect(plan).not.toBeNull();
      if (!plan) return;

      expect(plan.totalBudgetInr).toBe(2000);
      expect(plan.foodReservePct).toBe(0.20);
      expect(plan.foodReserveInr).toBe(400);
      expect(plan.allocatedDrinkBudgetInr).toBe(1600);

      // Total spent on drinks must be <= allocatedDrinkBudgetInr (1600)
      expect(plan.totalSpentInr).toBeLessThanOrEqual(1600);
      expect(plan.leftoverInr).toBe(1600 - plan.totalSpentInr);
      expect(plan.totalLeftoverInr).toBe(2000 - plan.totalSpentInr - 400);

      // Verify itemized calculations
      expect(plan.items.length).toBeGreaterThan(0);
      for (const item of plan.items) {
        expect(item.quantity).toBeLessThanOrEqual(4); // ceil(2 * 2) = 4
        expect(item.lineEffectiveTotalInr).toBe(item.effectivePriceInr * item.quantity);
      }
    });

    it('supports percentage representation (e.g. 20 for 20%)', () => {
      const options: BudgetPlanOptions = {
        totalBudgetInr: 3000,
        people: 2,
        foodReservePct: 25, // 25% = ₹750
      };

      const plan = createVenueBudgetPlan(venue, options);
      expect(plan).not.toBeNull();
      if (!plan) return;

      expect(plan.foodReservePct).toBe(0.25);
      expect(plan.foodReserveInr).toBe(750);
      expect(plan.allocatedDrinkBudgetInr).toBe(2250);
    });

    it('generates an informative, structured justification string', () => {
      const options: BudgetPlanOptions = {
        totalBudgetInr: 2000,
        people: 2,
        foodReservePct: 0.20,
      };

      const plan = createVenueBudgetPlan(venue, options);
      expect(plan).not.toBeNull();
      if (!plan) return;

      const just = plan.justification;
      expect(just).toContain('Optimal basket of');
      expect(just).toContain('for 2 people');
      expect(just).toContain('₹1,600 drink budget');
      expect(just).toContain('₹400 reserved for food');
      expect(just).toContain('unspent');
    });

    it('generates dry day justification when dry day is active', () => {
      const justification = generatePlanJustification({
        venueName: 'Test Bar',
        totalBudgetInr: 2000,
        foodReservePct: 0,
        foodReserveInr: 0,
        allocatedDrinkBudgetInr: 2000,
        totalSpentInr: 0,
        leftoverInr: 2000,
        totalDrinkCount: 0,
        distinctDrinkCount: 0,
        items: [],
        people: 2,
        estimatedTaxInr: 0,
        isDryDay: true,
      });

      expect(justification).toContain('Dry Day in Maharashtra');
      expect(justification).toContain('prohibited');
    });
  });

  // -------------------------------------------------------------------------
  // 6. Multi-Venue Ranking & Sorting (Step 5)
  // -------------------------------------------------------------------------
  describe('Multi-Venue Ranking Engine', () => {
    const venues = [
      {
        id: 'v_craft',
        name: 'Craft Brewery',
        type: 'brewery',
        tax_profile: 'standalone',
        lat: 19.055,
        lng: 72.836,
        happy_hours: [
          {
            id: 'hh1',
            dow_mask: 127,
            start_min: 0,
            end_min: 1440,
            rule_type: 'bogo',
            rule_json: '{"type":"bogo"}',
            summary: '2-for-1 craft drafts all day',
            verified_at: '2026-11-20T12:00:00.000Z',
          },
        ],
        menu: [
          {
            id: 'm1',
            name: 'Signature IPA',
            category: 'beer',
            price_inr: 350,
            price_includes_tax: 1,
            is_signature: true,
            verified_at: '2026-11-20T12:00:00.000Z',
          },
          {
            id: 'm2',
            name: 'Stout Pint',
            category: 'beer',
            price_inr: 320,
            price_includes_tax: 1,
            is_signature: true,
            verified_at: '2026-11-20T12:00:00.000Z',
          },
        ],
      },
      {
        id: 'v_dive',
        name: 'Local Dive Bar',
        type: 'bar',
        tax_profile: 'standalone',
        lat: 19.058,
        lng: 72.830,
        happy_hours: [],
        menu: [
          {
            id: 'm3',
            name: 'Commercial Lager Pint',
            category: 'beer',
            price_inr: 200,
            price_includes_tax: 1,
            is_signature: false,
            verified_at: '2026-11-20T12:00:00.000Z',
          },
        ],
      },
      {
        id: 'v_unverified',
        name: 'Unverified Venue',
        type: 'pub',
        menu: [
          {
            id: 'm4',
            name: 'Mystery Drink',
            category: 'beer',
            price_inr: 250,
            verified_at: null, // Strictly excluded
          },
        ],
      },
    ];

    it('strictly excludes unverified venues and ranks eligible venues', () => {
      const options: BudgetPlanOptions = {
        totalBudgetInr: 1500,
        people: 2,
        userCoordinates: { lat: 19.056, lng: 72.835 },
      };

      const result = planBudget(venues, options);

      // Exactly 1 venue excluded (v_unverified)
      expect(result.totalEligibleVenues).toBe(2);
      expect(result.totalExcludedVenues).toBe(1);
      expect(result.rankedPlans).toHaveLength(2);

      // Best plan is chosen
      expect(result.bestPlan).not.toBeNull();
      expect(result.bestPlan?.venueId).toBe('v_craft'); // craft has active happy hour & signature drinks
      expect(result.bestPlan?.hasActiveHappyHour).toBe(true);
      expect(result.bestPlan?.activeHappyHours).toHaveLength(1);
      expect(result.bestPlan?.distanceKm).toBeGreaterThan(0);
    });

    it('factors spatial distance into ranking when user coordinates provided', () => {
      const optionsNear: BudgetPlanOptions = {
        totalBudgetInr: 2000,
        people: 2,
        userCoordinates: { lat: 19.058, lng: 72.830 }, // Right next to v_dive
      };

      const plans = rankVenuesForBudget(venues, optionsNear);
      expect(plans.length).toBe(2);
      expect(plans[0].distanceKm).toBeDefined();
    });
  });

  // -------------------------------------------------------------------------
  // 7. Real Fixtures Integration Test
  // -------------------------------------------------------------------------
  describe('Fixtures Integration Testing', () => {
    it('successfully plans budgets across real fixture venues', () => {
      const options: BudgetPlanOptions = {
        totalBudgetInr: 2500,
        people: 2,
        foodReservePct: 0.15,
        userCoordinates: { lat: 19.055, lng: 72.836 }, // Bandra West
      };

      const result = planBudget(venuesFixture as Venue[], options);

      expect(result.totalEligibleVenues).toBeGreaterThan(0);
      expect(result.bestPlan).not.toBeNull();

      if (result.bestPlan) {
        expect(result.bestPlan.totalSpentInr).toBeLessThanOrEqual(
          result.bestPlan.allocatedDrinkBudgetInr
        );
        expect(result.bestPlan.items.length).toBeGreaterThan(0);
        expect(result.bestPlan.justification).toBeDefined();
      }
    });
  });

  // -------------------------------------------------------------------------
  // 8. Performance Benchmark (DoD 4)
  // -------------------------------------------------------------------------
  describe('Algorithm Performance (DoD 4: < 5ms)', () => {
    it('DoD 4: runs bounded knapsack under 5ms even for large budgets', () => {
      // Build a realistic large menu (20 items with mixed prices & signatures)
      const testMenu: CandidateDrinkItem[] = [];
      for (let i = 0; i < 20; i++) {
        const basePrice = 250 + (i % 6) * 50; // 250, 300, 350, 400, 450, 500
        const isSig = i % 3 === 0;
        testMenu.push({
          item: {} as MenuItem,
          id: `item_${i}`,
          name: `Craft Beverage ${i}`,
          category: i % 2 === 0 ? 'beer' : 'cocktail',
          serving: 'pint',
          basePriceInr: basePrice,
          effectivePriceInr: Math.round(basePrice * 1.1), // 10% VAT
          taxAmountInr: Math.round(basePrice * 0.1),
          taxType: 'vat',
          serviceChargeAmountInr: 0,
          isSignature: isSig,
          priceIncludesTax: false,
          isEstimated: false,
          unitUtility: calculateItemUtility(isSig),
        });
      }

      const largeBudgets = [1000, 5000, 10000, 25000, 50000, 100000];

      // Warm-up call to ensure JIT compilation
      optimizeDrinkBasket({
        items: testMenu,
        allocatedDrinkBudgetInr: 1000,
        itemCap: 2,
      });

      for (const budget of largeBudgets) {
        // Run with best-of-10 to protect against OS scheduler preemption spikes during parallel test runs
        let bestExecMs = Infinity;
        let lastResult: DrinkBasketOptimizationResult | null = null;

        for (let attempt = 0; attempt < 10; attempt++) {
          const res = optimizeDrinkBasket({
            items: testMenu,
            allocatedDrinkBudgetInr: budget,
            itemCap: 8, // 4 people group
          });
          if (res.executionTimeMs < bestExecMs) {
            bestExecMs = res.executionTimeMs;
            lastResult = res;
          }
        }

        // Definition of Done: Algorithm runs under 5ms even for large budgets
        expect(bestExecMs).toBeLessThan(5.0);
        expect(lastResult).not.toBeNull();
        if (lastResult) {
          expect(lastResult.totalSpentInr).toBeLessThanOrEqual(budget);
        }
      }
    });
  });
});
