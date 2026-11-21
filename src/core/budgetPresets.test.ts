/**
 * src/core/budgetPresets.test.ts
 *
 * Comprehensive unit tests for Budget Presets, Constraints & Preference Engine (v0.5.2).
 *
 * Verifies Definition of Done:
 * - [x] Budget tiers switch seamlessly between total and per-person amounts.
 * - [x] Excluded categories are strictly omitted from suggested baskets.
 * - [x] Venues opening within 90 minutes are included if flagged.
 */

import { describe, expect, it } from 'vitest';
import {
  BUDGET_TIER_1000,
  BUDGET_TIER_2000,
  BUDGET_TIER_3000,
  BUDGET_PRESET_AMOUNTS,
  BUDGET_PRESET_TIERS,
  DEFAULT_OPENING_SOON_WINDOW_MIN,
  DEFAULT_PREFERRED_CATEGORY_BONUS,
  PRESET_PREFERENCES,
  createCustomBudgetTier,
  findBudgetTier,
  isPresetTierAmount,
  normalizeBudgetMode,
  resolveBudgetParameters,
  switchBudgetMode,
  applyPresetTier,
  normalizeCategory,
  isCategoryExcluded,
  isCategoryIncluded,
  isCategoryPreferred,
  isItemAllowedByPreferences,
  filterMenuItemsByPreferences,
  calculatePreferenceUtilityBonus,
  getMinutesUntilNextOpening,
  evaluateVenueOperatingStatus,
  filterVenuesByOperatingStatus,
  planBudgetWithPresets,
  type CategoryPreferences,
} from './budgetPresets';
import {
  createVenueBudgetPlan,
} from './budget';
import type { Venue } from './types';
import venuesFixture from '../../fixtures/venues.json';

describe('Budget Presets, Constraints & Preference Engine (v0.5.2)', () => {
  // -------------------------------------------------------------------------
  // 1. Preset Budget Tiers (Step 1)
  // -------------------------------------------------------------------------
  describe('Preset Budget Tiers (Step 1)', () => {
    it('defines standard preset amounts: ₹1,000, ₹2,000, ₹3,000', () => {
      expect(BUDGET_TIER_1000).toBe(1000);
      expect(BUDGET_TIER_2000).toBe(2000);
      expect(BUDGET_TIER_3000).toBe(3000);
      expect(BUDGET_PRESET_AMOUNTS).toEqual([1000, 2000, 3000]);
    });

    it('provides standard preset tier metadata', () => {
      expect(BUDGET_PRESET_TIERS).toHaveLength(3);

      const [tier1, tier2, tier3] = BUDGET_PRESET_TIERS;

      expect(tier1.id).toBe('tier_1000');
      expect(tier1.amountInr).toBe(1000);
      expect(tier1.label).toBe('₹1,000');
      expect(tier1.title).toBe('Pocket Friendly');
      expect(tier1.isCustom).toBe(false);
      expect(tier1.vibe).toBe('casual');

      expect(tier2.id).toBe('tier_2000');
      expect(tier2.amountInr).toBe(2000);
      expect(tier2.label).toBe('₹2,000');
      expect(tier2.title).toBe('Regular Night Out');
      expect(tier2.isCustom).toBe(false);
      expect(tier2.vibe).toBe('balanced');

      expect(tier3.id).toBe('tier_3000');
      expect(tier3.amountInr).toBe(3000);
      expect(tier3.label).toBe('₹3,000');
      expect(tier3.title).toBe('Party & Celebration');
      expect(tier3.isCustom).toBe(false);
      expect(tier3.vibe).toBe('premium');
    });

    it('creates custom budget tiers cleanly for arbitrary amounts', () => {
      const custom1500 = createCustomBudgetTier(1500);
      expect(custom1500.id).toBe('custom');
      expect(custom1500.amountInr).toBe(1500);
      expect(custom1500.label).toBe('₹1,500');
      expect(custom1500.title).toBe('Custom Budget');
      expect(custom1500.isCustom).toBe(true);

      const customNamed = createCustomBudgetTier(5000, 'VIP Splurge');
      expect(customNamed.label).toBe('VIP Splurge');
      expect(customNamed.amountInr).toBe(5000);

      // Clamps negative amounts to 0
      const negativeCustom = createCustomBudgetTier(-500);
      expect(negativeCustom.amountInr).toBe(0);
      expect(negativeCustom.label).toBe('₹0');
    });

    it('identifies canonical preset tier amounts', () => {
      expect(isPresetTierAmount(1000)).toBe(true);
      expect(isPresetTierAmount(2000)).toBe(true);
      expect(isPresetTierAmount(3000)).toBe(true);

      expect(isPresetTierAmount(1500)).toBe(false);
      expect(isPresetTierAmount(500)).toBe(false);
      expect(isPresetTierAmount(0)).toBe(false);
    });

    it('finds existing preset tier or generates custom tier', () => {
      const tier1000 = findBudgetTier(1000);
      expect(tier1000.id).toBe('tier_1000');
      expect(tier1000.isCustom).toBe(false);

      const tier2500 = findBudgetTier(2500);
      expect(tier2500.id).toBe('custom');
      expect(tier2500.amountInr).toBe(2500);
      expect(tier2500.isCustom).toBe(true);
    });
  });

  // -------------------------------------------------------------------------
  // 2. Budget Modes & Group Parameter Handling (DoD 1)
  // -------------------------------------------------------------------------
  describe('Budget Modes & Group Parameter Handling (DoD 1)', () => {
    it('normalizes budget modes correctly', () => {
      expect(normalizeBudgetMode('total')).toBe('total');
      expect(normalizeBudgetMode('perPerson')).toBe('perPerson');
      expect(normalizeBudgetMode('per_person')).toBe('perPerson');
      expect(normalizeBudgetMode(undefined)).toBe('total');
    });

    it('resolves parameters in total budget mode', () => {
      const resolved = resolveBudgetParameters({
        mode: 'total',
        amountInr: 3000,
        people: 3,
        foodReservePct: 0.20,
      });

      expect(resolved.mode).toBe('total');
      expect(resolved.rawAmountInr).toBe(3000);
      expect(resolved.people).toBe(3);
      expect(resolved.totalBudgetInr).toBe(3000);
      expect(resolved.perPersonBudgetInr).toBe(1000);
      expect(resolved.foodReservePct).toBe(0.20);
      expect(resolved.foodReserveInr).toBe(600);
      expect(resolved.allocatedDrinkBudgetInr).toBe(2400);
    });

    it('resolves parameters in per-person budget mode', () => {
      const resolved = resolveBudgetParameters({
        mode: 'perPerson',
        amountInr: 1000,
        people: 4,
        foodReservePct: 25, // supports percentage format 25 -> 0.25
      });

      expect(resolved.mode).toBe('perPerson');
      expect(resolved.rawAmountInr).toBe(1000);
      expect(resolved.people).toBe(4);
      expect(resolved.totalBudgetInr).toBe(4000);
      expect(resolved.perPersonBudgetInr).toBe(1000);
      expect(resolved.foodReservePct).toBe(0.25);
      expect(resolved.foodReserveInr).toBe(1000);
      expect(resolved.allocatedDrinkBudgetInr).toBe(3000);
    });

    it('DoD 1: switches seamlessly between total and per-person amounts', () => {
      const people = 3;

      // 1. From perPerson to total
      const totalFromPerPerson = switchBudgetMode(1000, 'perPerson', 'total', people);
      expect(totalFromPerPerson).toBe(3000);

      // 2. From total to perPerson
      const perPersonFromTotal = switchBudgetMode(3000, 'total', 'perPerson', people);
      expect(perPersonFromTotal).toBe(1000);

      // 3. Round-trip consistency
      const roundTrip = switchBudgetMode(
        switchBudgetMode(1500, 'perPerson', 'total', 4),
        'total',
        'perPerson',
        4
      );
      expect(roundTrip).toBe(1500);

      // 4. Same mode switching returns original amount
      expect(switchBudgetMode(2000, 'total', 'total', 2)).toBe(2000);
      expect(switchBudgetMode(1000, 'perPerson', 'perPerson', 2)).toBe(1000);
      expect(switchBudgetMode(1000, 'perPerson', 'per_person', 2)).toBe(1000);

      // 5. Non-divisible total rounding to nearest rupee
      const indivisible = switchBudgetMode(1000, 'total', 'perPerson', 3);
      expect(indivisible).toBe(333); // Math.round(1000 / 3) = 333
    });

    it('applies preset tiers cleanly to specified mode', () => {
      // ₹1,000 per person for 2 people -> ₹2,000 total
      const perPersonPlan = applyPresetTier(BUDGET_TIER_1000, 'perPerson', 2);
      expect(perPersonPlan.totalBudgetInr).toBe(2000);
      expect(perPersonPlan.perPersonBudgetInr).toBe(1000);

      // ₹2,000 total for 4 people -> ₹500 per person
      const totalPlan = applyPresetTier(BUDGET_TIER_2000, 'total', 4);
      expect(totalPlan.totalBudgetInr).toBe(2000);
      expect(totalPlan.perPersonBudgetInr).toBe(500);
    });
  });

  // -------------------------------------------------------------------------
  // 3. Category Inclusions, Exclusions & Preferences (DoD 2)
  // -------------------------------------------------------------------------
  describe('Category Inclusions, Exclusions & Preferences (DoD 2)', () => {
    it('provides standard preset preference profiles', () => {
      expect(PRESET_PREFERENCES.BEER_ONLY.preferences.includedCategories).toEqual(['beer']);
      expect(PRESET_PREFERENCES.COCKTAILS_PREFERRED.preferences.preferredCategories).toEqual(['cocktail']);
      expect(PRESET_PREFERENCES.NO_WHISKY.preferences.excludedCategories).toEqual(['whisky']);
      expect(PRESET_PREFERENCES.CRAFT_BEER_AND_COCKTAILS.preferences.includedCategories).toEqual([
        'beer',
        'cocktail',
      ]);
      expect(PRESET_PREFERENCES.NON_ALCOHOLIC.preferences.includedCategories).toEqual(['mocktail']);
      expect(PRESET_PREFERENCES.NON_ALCOHOLIC.preferences.excludedCategories).toContain('beer');
      expect(PRESET_PREFERENCES.NON_ALCOHOLIC.preferences.excludedCategories).toContain('whisky');
    });

    it('normalizes categories case-insensitively with trimming', () => {
      expect(normalizeCategory('Beer')).toBe('beer');
      expect(normalizeCategory('  WHISKY  ')).toBe('whisky');
      expect(normalizeCategory('')).toBe('');
      expect(normalizeCategory(null)).toBe('');
    });

    it('identifies excluded categories correctly', () => {
      const prefs: CategoryPreferences = {
        excludedCategories: ['whisky', 'rum'],
      };

      expect(isCategoryExcluded('whisky', prefs)).toBe(true);
      expect(isCategoryExcluded('Whisky', prefs)).toBe(true);
      expect(isCategoryExcluded('rum', prefs)).toBe(true);
      expect(isCategoryExcluded('beer', prefs)).toBe(false);
      expect(isCategoryExcluded('cocktail', prefs)).toBe(false);
      expect(isCategoryExcluded('beer', undefined)).toBe(false);
    });

    it('identifies included categories correctly', () => {
      const prefs: CategoryPreferences = {
        includedCategories: ['beer', 'cocktail'],
      };

      expect(isCategoryIncluded('beer', prefs)).toBe(true);
      expect(isCategoryIncluded('Cocktail', prefs)).toBe(true);
      expect(isCategoryIncluded('whisky', prefs)).toBe(false);
      expect(isCategoryIncluded('gin', prefs)).toBe(false);

      // When no inclusions specified, all categories are included
      expect(isCategoryIncluded('whisky', {})).toBe(true);
      expect(isCategoryIncluded('whisky', undefined)).toBe(true);
    });

    it('identifies preferred categories and calculates utility bonuses', () => {
      const prefs: CategoryPreferences = {
        preferredCategories: ['cocktail'],
        preferredCategoryBonus: 0.6,
      };

      expect(isCategoryPreferred('cocktail', prefs)).toBe(true);
      expect(isCategoryPreferred('Cocktail', prefs)).toBe(true);
      expect(isCategoryPreferred('beer', prefs)).toBe(false);

      expect(calculatePreferenceUtilityBonus('cocktail', prefs)).toBe(0.6);
      expect(calculatePreferenceUtilityBonus('beer', prefs)).toBe(0.0);

      // Default bonus
      const defaultBonusPrefs: CategoryPreferences = {
        preferredCategories: ['cocktail'],
      };
      expect(calculatePreferenceUtilityBonus('cocktail', defaultBonusPrefs)).toBe(
        DEFAULT_PREFERRED_CATEGORY_BONUS
      );
    });

    it('evaluates menu item allowance by preferences', () => {
      const prefs: CategoryPreferences = {
        includedCategories: ['beer', 'cocktail'],
        excludedCategories: ['whisky'],
      };

      const beerItem = { name: 'Draught Pint', category: 'beer' };
      const cocktailItem = { name: 'Old Fashioned', category: 'cocktail' };
      const whiskyItem = { name: 'Single Malt', category: 'whisky' };
      const ginItem = { name: 'Gin & Tonic', category: 'gin' };

      expect(isItemAllowedByPreferences(beerItem, prefs)).toBe(true);
      expect(isItemAllowedByPreferences(cocktailItem, prefs)).toBe(true);
      expect(isItemAllowedByPreferences(whiskyItem, prefs)).toBe(false);
      expect(isItemAllowedByPreferences(ginItem, prefs)).toBe(false);

      // Handles camelCase cat
      expect(isItemAllowedByPreferences({ cat: 'beer' }, prefs)).toBe(true);
      expect(isItemAllowedByPreferences({ cat: 'whisky' }, prefs)).toBe(false);
    });

    it('filters menu items strictly according to preferences', () => {
      const menu = [
        { id: '1', name: 'Beer A', category: 'beer' },
        { id: '2', name: 'Whisky B', category: 'whisky' },
        { id: '3', name: 'Cocktail C', category: 'cocktail' },
        { id: '4', name: 'Vodka D', category: 'vodka' },
      ];

      // 1. Exclude whisky
      const noWhisky = filterMenuItemsByPreferences(menu, {
        excludedCategories: ['whisky'],
      });
      expect(noWhisky.map((i) => i.name)).toEqual(['Beer A', 'Cocktail C', 'Vodka D']);

      // 2. Include beer only
      const beerOnly = filterMenuItemsByPreferences(menu, {
        includedCategories: ['beer'],
      });
      expect(beerOnly.map((i) => i.name)).toEqual(['Beer A']);

      // 3. Include beer and cocktail, but exclude cocktail
      const conflict = filterMenuItemsByPreferences(menu, {
        includedCategories: ['beer', 'cocktail'],
        excludedCategories: ['cocktail'],
      });
      expect(conflict.map((i) => i.name)).toEqual(['Beer A']);
    });

    it('DoD 2: strictly omits excluded categories from suggested baskets in knapsack planning', () => {
      // Mock venue with verified items across multiple categories
      const venue = {
        id: 'venue_pref_test',
        name: 'The Preference Pub',
        type: 'pub',
        tax_profile: 'standalone',
        menu: [
          {
            id: 'item_whisky_cheap',
            name: 'Value Whisky',
            category: 'whisky',
            price_inr: 200,
            verified_at: '2026-11-20T12:00:00.000Z',
          },
          {
            id: 'item_whisky_premium',
            name: 'Single Malt 12',
            category: 'whisky',
            price_inr: 450,
            is_signature: true,
            verified_at: '2026-11-20T12:00:00.000Z',
          },
          {
            id: 'item_beer',
            name: 'Craft Wheat Beer',
            category: 'beer',
            price_inr: 350,
            verified_at: '2026-11-20T12:00:00.000Z',
          },
          {
            id: 'item_cocktail',
            name: 'Smoked Negroni',
            category: 'cocktail',
            price_inr: 500,
            is_signature: true,
            verified_at: '2026-11-20T12:00:00.000Z',
          },
        ],
      };

      // Scenario A: Without exclusions, cheap whisky would normally be selected heavily
      const defaultPlan = createVenueBudgetPlan(venue, {
        totalBudgetInr: 2000,
        people: 2,
      });
      expect(defaultPlan).not.toBeNull();
      const defaultHasWhisky = defaultPlan!.items.some((i) => i.category === 'whisky');
      expect(defaultHasWhisky).toBe(true);

      // Scenario B: With "No whisky" exclusion, whisky MUST be strictly omitted from basket
      const noWhiskyPlan = createVenueBudgetPlan(venue, {
        totalBudgetInr: 2000,
        people: 2,
        excludedCategories: ['whisky'],
      });

      expect(noWhiskyPlan).not.toBeNull();
      const hasWhisky = noWhiskyPlan!.items.some((i) => i.category === 'whisky');
      expect(hasWhisky).toBe(false);

      for (const item of noWhiskyPlan!.items) {
        expect(item.category).not.toBe('whisky');
      }

      // Remaining items are beer and/or cocktail
      expect(noWhiskyPlan!.items.every((i) => i.category === 'beer' || i.category === 'cocktail')).toBe(true);

      // Scenario C: "Beer only" inclusion
      const beerOnlyPlan = createVenueBudgetPlan(venue, {
        totalBudgetInr: 2000,
        people: 2,
        includedCategories: ['beer'],
      });

      expect(beerOnlyPlan).not.toBeNull();
      expect(beerOnlyPlan!.items.every((i) => i.category === 'beer')).toBe(true);
      expect(beerOnlyPlan!.items.some((i) => i.category === 'beer')).toBe(true);

      // Scenario D: Venue has NO items matching inclusion criteria -> returns null
      const wineOnlyPlan = createVenueBudgetPlan(venue, {
        totalBudgetInr: 2000,
        people: 2,
        includedCategories: ['wine'], // venue has no wine
      });
      expect(wineOnlyPlan).toBeNull();
    });

    it('prioritizes preferred categories in suggested baskets', () => {
      // Mock venue with equally priced beer and cocktail
      const venue = {
        id: 'venue_pref_boost',
        name: 'Equal Price Bar',
        type: 'bar',
        tax_profile: 'standalone',
        menu: [
          {
            id: 'beer_std',
            name: 'Standard Beer',
            category: 'beer',
            price_inr: 300,
            verified_at: '2026-11-20T12:00:00.000Z',
          },
          {
            id: 'cocktail_std',
            name: 'Standard Cocktail',
            category: 'cocktail',
            price_inr: 300,
            verified_at: '2026-11-20T12:00:00.000Z',
          },
        ],
      };

      // With cocktails preferred, cocktail items receive bonus utility and are prioritized
      const plan = createVenueBudgetPlan(venue, {
        totalBudgetInr: 1000,
        people: 2,
        preferredCategories: ['cocktail'],
        preferredCategoryBonus: 0.8,
      });

      expect(plan).not.toBeNull();
      const cocktailItem = plan!.items.find((i) => i.category === 'cocktail');
      expect(cocktailItem).toBeDefined();
      expect(cocktailItem!.unitUtility).toBeGreaterThan(1.0);
    });
  });

  // -------------------------------------------------------------------------
  // 4. Operating Status Venue Filtering at `when` (DoD 3)
  // -------------------------------------------------------------------------
  describe('Operating Status Venue Filtering at `when` (DoD 3)', () => {
    it('defines default opening soon window of 90 minutes per DoD 3', () => {
      expect(DEFAULT_OPENING_SOON_WINDOW_MIN).toBe(90);
    });

    // Standard test schedule:
    // Open 17:00 – 01:30 daily (open_min: 1020, close_min: 1530)
    const eveningSchedule = Array.from({ length: 7 }, () => [[1020, 1530]] as [number, number][]);

    it('calculates minutes until next opening cleanly', () => {
      // 1. Reference time is 15:30 (minutes = 930) on Monday (dow = 0)
      // Opening is at 17:00 (minutes = 1020)
      // Remaining minutes = 1020 - 930 = 90 minutes
      const when90MinBefore = { dow: 0, minutes: 930 };
      const minutesLeft = getMinutesUntilNextOpening(eveningSchedule, when90MinBefore);
      expect(minutesLeft).toBe(90);

      // 2. Reference time is 16:30 (minutes = 990) -> 30 minutes away
      const when30MinBefore = { dow: 0, minutes: 990 };
      expect(getMinutesUntilNextOpening(eveningSchedule, when30MinBefore)).toBe(30);

      // 3. Reference time is 14:00 (minutes = 840) -> 180 minutes away
      const when180MinBefore = { dow: 0, minutes: 840 };
      expect(getMinutesUntilNextOpening(eveningSchedule, when180MinBefore)).toBe(180);

      // 4. Reference time is during open hours (e.g. 19:00, minutes = 1140)
      // Next opening is tomorrow at 17:00:
      // (1440 - 1140) + 1020 = 300 + 1020 = 1320 minutes away
      const whenDuringOpen = { dow: 0, minutes: 1140 };
      expect(getMinutesUntilNextOpening(eveningSchedule, whenDuringOpen)).toBe(1320);

      // 5. Unverified / null hours
      expect(getMinutesUntilNextOpening(null, when30MinBefore)).toBeNull();
      expect(getMinutesUntilNextOpening([], when30MinBefore)).toBeNull();
    });

    it('evaluates currently open venues as eligible', () => {
      const venue = {
        id: 'open_venue',
        name: 'Open Bar',
        hours: eveningSchedule,
      };

      // 20:00 (minutes = 1200) -> inside 17:00–01:30 shift
      const evalResult = evaluateVenueOperatingStatus(venue, {
        when: { dow: 0, minutes: 1200 },
      });

      expect(evalResult.isOpen).toBe(true);
      expect(evalResult.isOpeningSoon).toBe(false);
      expect(evalResult.isEligible).toBe(true);
      expect(evalResult.reason).toBe('Currently open');
    });

    it('DoD 3: includes venues opening within 90 minutes when flagged', () => {
      const venue = {
        id: 'soon_venue',
        name: 'Opening Soon Brewery',
        hours: eveningSchedule, // opens at 17:00 (1020)
      };

      // 1. Reference time 15:45 (minutes = 945) -> opens in 75 min
      // 75 min <= 90 min window
      const when75Min = { dow: 1, minutes: 945 };

      // Case A: Flagged with includeOpeningSoon: true -> INCLUDED
      const includedResult = evaluateVenueOperatingStatus(venue, {
        when: when75Min,
        includeOpeningSoon: true,
      });
      expect(includedResult.isOpen).toBe(false);
      expect(includedResult.isOpeningSoon).toBe(true);
      expect(includedResult.minutesUntilOpen).toBe(75);
      expect(includedResult.isEligible).toBe(true);
      expect(includedResult.reason).toContain('within 90-min window');

      // Case B: Not flagged (includeOpeningSoon: false or omitted) -> EXCLUDED
      const excludedResult = evaluateVenueOperatingStatus(venue, {
        when: when75Min,
        includeOpeningSoon: false,
      });
      expect(excludedResult.isOpen).toBe(false);
      expect(excludedResult.isOpeningSoon).toBe(false);
      expect(excludedResult.minutesUntilOpen).toBe(75);
      expect(excludedResult.isEligible).toBe(false);

      // Case C: Exactly at the 90-minute boundary (15:30, minutes = 930) -> INCLUDED
      const whenExact90Min = { dow: 1, minutes: 930 };
      const boundaryResult = evaluateVenueOperatingStatus(venue, {
        when: whenExact90Min,
        includeOpeningSoon: true,
      });
      expect(boundaryResult.minutesUntilOpen).toBe(90);
      expect(boundaryResult.isOpeningSoon).toBe(true);
      expect(boundaryResult.isEligible).toBe(true);

      // Case D: Beyond the 90-minute boundary (15:29, minutes = 929) -> EXCLUDED (91 min away)
      const when91Min = { dow: 1, minutes: 929 };
      const beyondResult = evaluateVenueOperatingStatus(venue, {
        when: when91Min,
        includeOpeningSoon: true,
      });
      expect(beyondResult.minutesUntilOpen).toBe(91);
      expect(beyondResult.isOpeningSoon).toBe(false);
      expect(beyondResult.isEligible).toBe(false);
    });

    it('strictly excludes closed venues on government Dry Days', () => {
      const venue = {
        id: 'dry_day_venue',
        name: 'Dry Day Bar',
        hours: eveningSchedule,
      };

      const evalResult = evaluateVenueOperatingStatus(venue, {
        when: { dow: 0, minutes: 1200 },
        isDryDay: true,
        includeOpeningSoon: true,
      });

      expect(evalResult.isOpen).toBe(false);
      expect(evalResult.isEligible).toBe(false);
      expect(evalResult.reason).toContain('Dry day');
    });

    it('strictly excludes unverified hours by default per Rule G1', () => {
      const venueNoHours = {
        id: 'no_hours_venue',
        name: 'Mysterious Bar',
        hours: null,
      };

      const result = evaluateVenueOperatingStatus(venueNoHours, {
        when: { dow: 0, minutes: 1200 },
        includeOpeningSoon: true,
      });

      expect(result.isEligible).toBe(false);
      expect(result.reason).toBe('Hours unverified');

      // Can be explicitly included with includeUnknownHours: true
      const resultOptIn = evaluateVenueOperatingStatus(venueNoHours, {
        when: { dow: 0, minutes: 1200 },
        includeUnknownHours: true,
      });
      expect(resultOptIn.isEligible).toBe(true);
    });

    it('filters candidate venues by operating status at when', () => {
      const venues = [
        {
          id: 'v_open',
          name: 'Open Bar',
          hours: eveningSchedule, // opens 17:00
        },
        {
          id: 'v_soon',
          name: 'Soon Bar',
          hours: eveningSchedule, // opens 17:00
        },
        {
          id: 'v_closed_late',
          name: 'Late Bar',
          hours: Array.from({ length: 7 }, () => [[1260, 1500]] as [number, number][]), // opens 21:00
        },
        {
          id: 'v_no_hours',
          name: 'No Hours Bar',
          hours: null,
        },
      ];

      // Reference time: 16:00 (minutes = 960) -> 60 min before 17:00
      const when = { dow: 2, minutes: 960 };

      // Without opening soon flag: none are open at 16:00
      const openOnly = filterVenuesByOperatingStatus(venues, {
        when,
        includeOpeningSoon: false,
      });
      expect(openOnly).toHaveLength(0);

      // With opening soon flag (DoD 3: 90 min window):
      // v_open (opens in 60m) and v_soon (opens in 60m) are included!
      // v_closed_late (opens in 300m) and v_no_hours are excluded.
      const openingSoonIncluded = filterVenuesByOperatingStatus(venues, {
        when,
        includeOpeningSoon: true,
      });

      expect(openingSoonIncluded.map((v) => v.id)).toEqual(['v_open', 'v_soon']);
    });
  });

  // -------------------------------------------------------------------------
  // 5. Integrated Planner with Presets & Preferences
  // -------------------------------------------------------------------------
  describe('Integrated High-Level Planner (planBudgetWithPresets)', () => {
    it('executes full planning pipeline combining presets, modes, preferences, and operating filters', () => {
      const venues = (venuesFixture as unknown as Venue[]).slice(0, 10);

      // Reference time: 20:00 (8:00 PM) on Friday (dow = 4)
      const fridayEvening = { dow: 4, minutes: 1200 };

      const result = planBudgetWithPresets(venues, {
        amountInr: 1000,
        mode: 'perPerson',
        people: 2,
        preferences: {
          excludedCategories: ['whisky'],
          preferredCategories: ['beer'],
        },
        when: fridayEvening,
        includeOpeningSoon: true,
      });

      expect(result.resolvedBudget.mode).toBe('perPerson');
      expect(result.resolvedBudget.totalBudgetInr).toBe(2000);
      expect(result.resolvedBudget.perPersonBudgetInr).toBe(1000);
      expect(result.totalVenuesBeforeOperatingFilter).toBe(10);
      expect(result.totalVenuesAfterOperatingFilter).toBeGreaterThan(0);

      if (result.bestPlan) {
        // Budget constraints strictly enforced
        expect(result.bestPlan.totalSpentInr).toBeLessThanOrEqual(2000);

        // DoD 2: strictly no whisky in the suggested basket
        for (const item of result.bestPlan.items) {
          expect(item.category).not.toBe('whisky');
        }
      }
    });

    it('returns empty plans gracefully when all venues are filtered out by operating status', () => {
      const venues = [
        {
          id: 'v_night_only',
          name: 'Night Only Club',
          hours: Array.from({ length: 7 }, () => [[1320, 1600]] as [number, number][]), // 22:00–02:40
          menu: [
            {
              id: 'd1',
              name: 'Beer',
              category: 'beer',
              price_inr: 300,
              verified_at: '2026-11-20T12:00:00.000Z',
            },
          ],
        },
      ];

      // Midday: 12:00 PM (minutes = 720) -> opens in 600 min
      const result = planBudgetWithPresets(venues, {
        amountInr: 2000,
        mode: 'total',
        when: { dow: 1, minutes: 720 },
        includeOpeningSoon: true,
      });

      expect(result.totalVenuesAfterOperatingFilter).toBe(0);
      expect(result.bestPlan).toBeNull();
      expect(result.rankedPlans).toHaveLength(0);
    });
  });
});
