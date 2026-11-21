/**
 * src/core/budgetPresets.ts
 *
 * Budget Presets, Constraints & Preference Engine for Peg (v0.5.2).
 *
 * Implements:
 * 1. Preset budget tiers: ₹1,000, ₹2,000, ₹3,000, and custom input.
 * 2. Support budget modes: 'total' budget vs 'perPerson' budget with seamless switching.
 * 3. Category inclusions and exclusions (e.g. "Beer only", "Cocktails preferred", "No whisky").
 *    Strictly guarantees excluded categories are omitted from suggested baskets.
 * 4. Venue candidate filtering by operating status at specified time ('when'), including
 *    venues opening within 90 minutes when flagged (DoD 3).
 *
 * Adheres to:
 * - G1: Never Fabricate Data (unverified hours are closed/excluded by default).
 * - G8: Currency is integer INR (whole rupees), time is Asia/Kolkata (IST).
 * - G12: Pure domain calculation engine isolated from React and DOM, 100% unit tested.
 */

import type {
  Category,
  DryDayItem,
} from './types';
import {
  DEFAULT_PEOPLE_COUNT,
  DEFAULT_FOOD_RESERVE_PCT,
  planBudget,
  type BudgetPlanOptions,
  type BudgetOptimizationResult,
} from './budget';
import {
  getIstNow,
  normalizeHours,
  isVenueOpen,
  MINUTES_IN_DAY,
  type TimeReference,
  type VenueHoursInput,
} from './timing';
import { isDryDay as checkIsDryDay } from './dryDays';
import type { Coordinates } from './filter';

// ---------------------------------------------------------------------------
// 1. Preset Budget Tiers
// ---------------------------------------------------------------------------

export const BUDGET_TIER_1000 = 1000;
export const BUDGET_TIER_2000 = 2000;
export const BUDGET_TIER_3000 = 3000;

export const BUDGET_PRESET_AMOUNTS = [
  BUDGET_TIER_1000,
  BUDGET_TIER_2000,
  BUDGET_TIER_3000,
] as const;

export type PresetTierId = 'tier_1000' | 'tier_2000' | 'tier_3000' | 'custom';
export type PresetTierVibe = 'casual' | 'balanced' | 'premium' | 'custom';

export interface BudgetPresetTier {
  id: PresetTierId;
  amountInr: number;
  label: string;
  title: string;
  description: string;
  isCustom: boolean;
  vibe: PresetTierVibe;
}

export const BUDGET_PRESET_TIERS: readonly BudgetPresetTier[] = Object.freeze([
  {
    id: 'tier_1000',
    amountInr: BUDGET_TIER_1000,
    label: '₹1,000',
    title: 'Pocket Friendly',
    description: 'Casual beer or cocktail round with quick bites',
    isCustom: false,
    vibe: 'casual',
  },
  {
    id: 'tier_2000',
    amountInr: BUDGET_TIER_2000,
    label: '₹2,000',
    title: 'Regular Night Out',
    description: 'Balanced evening with multiple drinks across varieties',
    isCustom: false,
    vibe: 'balanced',
  },
  {
    id: 'tier_3000',
    amountInr: BUDGET_TIER_3000,
    label: '₹3,000',
    title: 'Party & Celebration',
    description: 'Premium craft beers, signature cocktails, and premium spirits',
    isCustom: false,
    vibe: 'premium',
  },
]);

/**
 * Creates a custom budget tier definition for arbitrary user amounts.
 */
export function createCustomBudgetTier(
  amountInr: number,
  customLabel?: string
): BudgetPresetTier {
  const sanitizedAmount = Math.max(0, Math.floor(amountInr || 0));
  const formatted = sanitizedAmount.toLocaleString('en-IN');
  return {
    id: 'custom',
    amountInr: sanitizedAmount,
    label: customLabel ?? `₹${formatted}`,
    title: 'Custom Budget',
    description: `Custom spending limit of ₹${formatted}`,
    isCustom: true,
    vibe: 'custom',
  };
}

/**
 * Finds a matching preset tier for an INR amount or creates a custom tier.
 */
export function findBudgetTier(amountInr: number): BudgetPresetTier {
  const rounded = Math.max(0, Math.floor(amountInr || 0));
  const matched = BUDGET_PRESET_TIERS.find((tier) => tier.amountInr === rounded);
  if (matched) {
    return matched;
  }
  return createCustomBudgetTier(rounded);
}

/**
 * Checks whether a given rupee amount matches one of the canonical preset tiers.
 */
export function isPresetTierAmount(amountInr: number): boolean {
  const rounded = Math.floor(amountInr);
  return (BUDGET_PRESET_AMOUNTS as readonly number[]).includes(rounded);
}

// ---------------------------------------------------------------------------
// 2. Budget Modes & Group Parameter Handling
// ---------------------------------------------------------------------------

export type BudgetMode = 'total' | 'perPerson' | 'per_person';

/**
 * Normalizes budget mode strings to canonical 'total' | 'perPerson'.
 */
export function normalizeBudgetMode(mode?: BudgetMode): 'total' | 'perPerson' {
  if (mode === 'perPerson' || mode === 'per_person') {
    return 'perPerson';
  }
  return 'total';
}

export interface BudgetParameters {
  mode?: BudgetMode;
  amountInr: number;
  people?: number;
  foodReservePct?: number;
  serviceChargePercent?: number;
}

export interface ResolvedBudgetParameters {
  mode: 'total' | 'perPerson';
  rawAmountInr: number;
  people: number;
  totalBudgetInr: number;
  perPersonBudgetInr: number;
  foodReservePct: number;
  foodReserveInr: number;
  allocatedDrinkBudgetInr: number;
  serviceChargePercent: number;
}

/**
 * Resolves raw budget parameters into complete calculated financials.
 * Handles total vs per-person calculation, food reserve deduction, and integer rounding.
 */
export function resolveBudgetParameters(
  params: BudgetParameters
): ResolvedBudgetParameters {
  const mode = normalizeBudgetMode(params.mode);
  const people = Math.max(1, Math.round(params.people ?? DEFAULT_PEOPLE_COUNT));
  const rawAmountInr = Math.max(0, Math.floor(params.amountInr || 0));

  let totalBudgetInr: number;
  let perPersonBudgetInr: number;

  if (mode === 'perPerson') {
    totalBudgetInr = rawAmountInr * people;
    perPersonBudgetInr = rawAmountInr;
  } else {
    totalBudgetInr = rawAmountInr;
    perPersonBudgetInr = Math.floor(totalBudgetInr / people);
  }

  // Normalize food reserve percentage (supports 0.20 or 20)
  let rawFoodPct = params.foodReservePct ?? DEFAULT_FOOD_RESERVE_PCT;
  if (rawFoodPct > 1) {
    rawFoodPct = rawFoodPct / 100;
  }
  const foodReservePct = Math.max(0, Math.min(0.9, rawFoodPct));
  const foodReserveInr = Math.round(totalBudgetInr * foodReservePct);
  const allocatedDrinkBudgetInr = Math.max(0, totalBudgetInr - foodReserveInr);

  const serviceChargePercent = Math.max(0, params.serviceChargePercent ?? 0);

  return {
    mode,
    rawAmountInr,
    people,
    totalBudgetInr,
    perPersonBudgetInr,
    foodReservePct,
    foodReserveInr,
    allocatedDrinkBudgetInr,
    serviceChargePercent,
  };
}

/**
 * Switches the budget amount seamlessly between 'total' and 'perPerson' modes.
 *
 * Example:
 * - Switching ₹1,000 in 'perPerson' for 3 people to 'total' -> returns ₹3,000.
 * - Switching ₹3,000 in 'total' for 3 people to 'perPerson' -> returns ₹1,000.
 */
export function switchBudgetMode(
  currentAmountInr: number,
  fromMode: BudgetMode,
  toMode: BudgetMode,
  people: number
): number {
  const normFrom = normalizeBudgetMode(fromMode);
  const normTo = normalizeBudgetMode(toMode);
  const validPeople = Math.max(1, Math.round(people || DEFAULT_PEOPLE_COUNT));
  const safeAmount = Math.max(0, Math.floor(currentAmountInr || 0));

  if (normFrom === normTo) {
    return safeAmount;
  }

  if (normFrom === 'perPerson' && normTo === 'total') {
    return safeAmount * validPeople;
  }

  // normFrom === 'total' && normTo === 'perPerson'
  return Math.round(safeAmount / validPeople);
}

/**
 * Applies a preset tier amount to a target mode and group size.
 */
export function applyPresetTier(
  tierAmountInr: number,
  mode: BudgetMode,
  people: number
): ResolvedBudgetParameters {
  return resolveBudgetParameters({
    mode,
    amountInr: tierAmountInr,
    people,
  });
}

// ---------------------------------------------------------------------------
// 3. Category Inclusions, Exclusions & Preference Engine
// ---------------------------------------------------------------------------

export const DEFAULT_PREFERRED_CATEGORY_BONUS = 0.5;

export interface CategoryPreferences {
  includedCategories?: (Category | string)[];
  excludedCategories?: (Category | string)[];
  preferredCategories?: (Category | string)[];
  preferredCategoryBonus?: number;
}

export interface PresetPreferenceProfile {
  id: string;
  label: string;
  description: string;
  preferences: CategoryPreferences;
}

/**
 * Standard preset preference profiles matching common drinking preferences.
 */
export const PRESET_PREFERENCES = {
  BEER_ONLY: {
    id: 'beer_only',
    label: 'Beer only',
    description: 'Focus strictly on draughts, craft beers, and pints',
    preferences: {
      includedCategories: ['beer'],
    },
  },
  COCKTAILS_PREFERRED: {
    id: 'cocktails_preferred',
    label: 'Cocktails preferred',
    description: 'Prioritize signature and classic cocktails while allowing variety',
    preferences: {
      preferredCategories: ['cocktail'],
      preferredCategoryBonus: DEFAULT_PREFERRED_CATEGORY_BONUS,
    },
  },
  NO_WHISKY: {
    id: 'no_whisky',
    label: 'No whisky',
    description: 'Strictly omit all single malts, blends, and whiskies',
    preferences: {
      excludedCategories: ['whisky'],
    },
  },
  CRAFT_BEER_AND_COCKTAILS: {
    id: 'craft_beer_and_cocktails',
    label: 'Craft beer & cocktails',
    description: 'Only craft beers and curated cocktails',
    preferences: {
      includedCategories: ['beer', 'cocktail'],
    },
  },
  SPIRITS_ONLY: {
    id: 'spirits_only',
    label: 'Spirits only',
    description: 'Spirits across whisky, vodka, rum, gin, and tequila',
    preferences: {
      includedCategories: ['whisky', 'vodka', 'rum', 'gin', 'tequila'],
    },
  },
  WINE_AND_COCKTAILS: {
    id: 'wine_and_cocktails',
    label: 'Wine & cocktails',
    description: 'Curated wines and cocktails',
    preferences: {
      includedCategories: ['wine', 'cocktail'],
    },
  },
  NON_ALCOHOLIC: {
    id: 'non_alcoholic',
    label: 'Non-alcoholic only',
    description: 'Mocktails and zero-proof refreshments only',
    preferences: {
      includedCategories: ['mocktail'],
      excludedCategories: [
        'beer',
        'whisky',
        'vodka',
        'rum',
        'gin',
        'tequila',
        'wine',
        'cocktail',
      ],
    },
  },
} as const satisfies Record<string, PresetPreferenceProfile>;

/**
 * Normalizes a category string to lowercase trimmed representation.
 */
export function normalizeCategory(category: unknown): string {
  if (typeof category !== 'string') return '';
  return category.trim().toLowerCase();
}

/**
 * Checks whether a category is explicitly excluded by preferences.
 */
export function isCategoryExcluded(
  category: Category | string,
  preferences?: CategoryPreferences
): boolean {
  if (!preferences?.excludedCategories || preferences.excludedCategories.length === 0) {
    return false;
  }
  const normCat = normalizeCategory(category);
  return preferences.excludedCategories.some(
    (c) => normalizeCategory(c) === normCat
  );
}

/**
 * Checks whether a category is permitted by inclusion preferences.
 * Returns true if no inclusions are defined, or if the category matches an included category.
 */
export function isCategoryIncluded(
  category: Category | string,
  preferences?: CategoryPreferences
): boolean {
  if (!preferences?.includedCategories || preferences.includedCategories.length === 0) {
    return true;
  }
  const normCat = normalizeCategory(category);
  return preferences.includedCategories.some(
    (c) => normalizeCategory(c) === normCat
  );
}

/**
 * Checks whether a category is marked as preferred.
 */
export function isCategoryPreferred(
  category: Category | string,
  preferences?: CategoryPreferences
): boolean {
  if (!preferences?.preferredCategories || preferences.preferredCategories.length === 0) {
    return false;
  }
  const normCat = normalizeCategory(category);
  return preferences.preferredCategories.some(
    (c) => normalizeCategory(c) === normCat
  );
}

/**
 * Evaluates whether a menu item or candidate drink is allowed under preferences.
 * Strictly checks:
 * 1. Returns false if category is in excludedCategories.
 * 2. Returns false if includedCategories is specified and category is not included.
 * 3. Returns true otherwise.
 */
export function isItemAllowedByPreferences(
  item: unknown,
  preferences?: CategoryPreferences
): boolean {
  if (!item || typeof item !== 'object') return false;
  const obj = item as Record<string, unknown>;
  const cat = normalizeCategory(obj.category ?? obj.cat);

  if (!cat) return false;

  // Strict exclusion check (DoD 2)
  if (isCategoryExcluded(cat, preferences)) {
    return false;
  }

  // Inclusion check
  if (!isCategoryIncluded(cat, preferences)) {
    return false;
  }

  return true;
}

/**
 * Filters any list of menu items or candidate drinks according to category preferences.
 * Strictly omits any items belonging to excluded categories.
 */
export function filterMenuItemsByPreferences<T>(
  items: T[],
  preferences?: CategoryPreferences
): T[] {
  if (!items || !Array.isArray(items)) return [];
  if (!preferences) return items;

  return items.filter((item) => isItemAllowedByPreferences(item, preferences));
}

/**
 * Calculates preference utility bonus for an item category.
 */
export function calculatePreferenceUtilityBonus(
  category: Category | string,
  preferences?: CategoryPreferences
): number {
  if (isCategoryPreferred(category, preferences)) {
    return preferences?.preferredCategoryBonus ?? DEFAULT_PREFERRED_CATEGORY_BONUS;
  }
  return 0.0;
}

// ---------------------------------------------------------------------------
// 4. Operating Status Venue Filtering at `when` (DoD 3)
// ---------------------------------------------------------------------------

/** Default window in minutes to consider a closed venue as "opening soon" (90 minutes per DoD 3) */
export const DEFAULT_OPENING_SOON_WINDOW_MIN = 90;

export interface OperatingStatusFilterOptions {
  when?: TimeReference;
  includeOpeningSoon?: boolean;
  openingSoonWindowMin?: number;
  isDryDay?: boolean;
  dryDays?: DryDayItem[];
  includeUnknownHours?: boolean;
}

export interface VenueOperatingEvaluation {
  venueId: string;
  isOpen: boolean;
  isOpeningSoon: boolean;
  minutesUntilOpen: number | null;
  isEligible: boolean;
  reason: string;
}

/**
 * Calculates total minutes until the next scheduled opening from reference time in IST.
 * Scans today and the next 7 days in order. Correctly handles post-midnight and rollover shifts.
 * Returns null if hours are unverified or no upcoming openings are found.
 */
export function getMinutesUntilNextOpening(
  hours: VenueHoursInput,
  when: TimeReference = new Date()
): number | null {
  const schedule = normalizeHours(hours);
  if (!schedule) return null;

  const { dow, minutes } = getIstNow(when);

  // 1. Check later today
  const todayIntervals = schedule[dow] || [];
  let earliestToday: number | null = null;
  for (const [openMin] of todayIntervals) {
    if (openMin > minutes) {
      if (earliestToday === null || openMin < earliestToday) {
        earliestToday = openMin;
      }
    }
  }

  if (earliestToday !== null) {
    return earliestToday - minutes;
  }

  // 2. Check next 7 days
  for (let offset = 1; offset <= 7; offset++) {
    const targetDow = (dow + offset) % 7;
    const intervals = schedule[targetDow] || [];
    if (intervals.length > 0) {
      let earliestOpen = intervals[0][0];
      for (const [open] of intervals) {
        if (open < earliestOpen) {
          earliestOpen = open;
        }
      }
      return offset * MINUTES_IN_DAY + earliestOpen - minutes;
    }
  }

  return null;
}

/**
 * Evaluates a single venue's operating status at the specified time (`when`).
 *
 * Implements DoD 3:
 * - If open at `when` -> eligible (`isOpen = true`).
 * - If closed at `when` and `includeOpeningSoon: true`:
 *   - Included if next opening is within `openingSoonWindowMin` (default 90 min).
 * - If closed and `includeOpeningSoon: false` -> ineligible.
 * - If dry day -> strictly ineligible.
 * - If hours unverified -> ineligible (unless `includeUnknownHours: true`).
 */
export function evaluateVenueOperatingStatus(
  venue: unknown,
  options?: OperatingStatusFilterOptions
): VenueOperatingEvaluation {
  if (!venue || typeof venue !== 'object') {
    return {
      venueId: '',
      isOpen: false,
      isOpeningSoon: false,
      minutesUntilOpen: null,
      isEligible: false,
      reason: 'Invalid venue object',
    };
  }

  const v = venue as Record<string, unknown>;
  const venueId = String(v.id ?? '');
  const when = options?.when ?? new Date();

  // Check dry day
  const isDry =
    options?.isDryDay !== undefined
      ? options.isDryDay
      : checkIsDryDay(when, options?.dryDays);

  if (isDry) {
    return {
      venueId,
      isOpen: false,
      isOpeningSoon: false,
      minutesUntilOpen: null,
      isEligible: false,
      reason: 'Dry day: licensed venues closed',
    };
  }

  const rawHours = (v.hours ?? v.h) as VenueHoursInput;
  const schedule = normalizeHours(rawHours);

  if (!schedule) {
    const allowUnknown = Boolean(options?.includeUnknownHours);
    return {
      venueId,
      isOpen: false,
      isOpeningSoon: false,
      minutesUntilOpen: null,
      isEligible: allowUnknown,
      reason: allowUnknown ? 'Hours unverified (included by flag)' : 'Hours unverified',
    };
  }

  // Check currently open
  const openNow = isVenueOpen(rawHours, when, false);
  if (openNow) {
    return {
      venueId,
      isOpen: true,
      isOpeningSoon: false,
      minutesUntilOpen: 0,
      isEligible: true,
      reason: 'Currently open',
    };
  }

  // Venue is currently closed. Evaluate opening soon window (DoD 3)
  const minutesUntilOpen = getMinutesUntilNextOpening(rawHours, when);
  const includeSoon = Boolean(options?.includeOpeningSoon);
  const windowMin = options?.openingSoonWindowMin ?? DEFAULT_OPENING_SOON_WINDOW_MIN;

  if (includeSoon && minutesUntilOpen !== null && minutesUntilOpen <= windowMin) {
    return {
      venueId,
      isOpen: false,
      isOpeningSoon: true,
      minutesUntilOpen,
      isEligible: true,
      reason: `Opening in ${minutesUntilOpen} min (within ${windowMin}-min window)`,
    };
  }

  return {
    venueId,
    isOpen: false,
    isOpeningSoon: false,
    minutesUntilOpen,
    isEligible: false,
    reason:
      minutesUntilOpen !== null
        ? `Closed (opens in ${minutesUntilOpen} min)`
        : 'Closed',
  };
}

/**
 * Filters a list of candidate venues by operating status at the specified time (`when`).
 * When `includeOpeningSoon: true`, includes venues opening within 90 minutes (or custom window).
 */
export function filterVenuesByOperatingStatus<T>(
  venues: T[],
  options?: OperatingStatusFilterOptions
): T[] {
  if (!venues || !Array.isArray(venues)) return [];

  return venues.filter((venue) => {
    const evaluation = evaluateVenueOperatingStatus(venue, options);
    return evaluation.isEligible;
  });
}

// ---------------------------------------------------------------------------
// 5. Integrated High-Level Planner with Presets & Preferences
// ---------------------------------------------------------------------------

export interface PresetBudgetPlanOptions {
  // Budget & Group parameters
  amountInr: number;
  mode?: BudgetMode;
  people?: number;
  foodReservePct?: number;
  serviceChargePercent?: number;

  // Category preferences
  preferences?: CategoryPreferences;

  // Operating status filter
  when?: TimeReference;
  includeOpeningSoon?: boolean;
  openingSoonWindowMin?: number;
  includeUnknownHours?: boolean;

  // Spatial, dry days, mocktails
  userCoordinates?: Coordinates | null;
  isDryDay?: boolean;
  dryDays?: DryDayItem[];
  allowMocktails?: boolean;
  maxPerItem?: number;
}

export interface PresetBudgetOptimizationResult extends BudgetOptimizationResult {
  resolvedBudget: ResolvedBudgetParameters;
  totalVenuesBeforeOperatingFilter: number;
  totalVenuesAfterOperatingFilter: number;
}

/**
 * Comprehensive top-level budget planning engine combining:
 * 1. Preset or custom budget tiers with 'total' vs 'perPerson' resolution.
 * 2. Venue candidate filtering by operating status at `when` (with 90-min opening soon support).
 * 3. Category inclusions and exclusions (strictly omitting excluded categories from baskets).
 * 4. Bounded knapsack optimization and multi-factor ranking.
 */
export function planBudgetWithPresets(
  venues: unknown[],
  options: PresetBudgetPlanOptions
): PresetBudgetOptimizationResult {
  const resolvedBudget = resolveBudgetParameters({
    mode: options.mode,
    amountInr: options.amountInr,
    people: options.people,
    foodReservePct: options.foodReservePct,
    serviceChargePercent: options.serviceChargePercent,
  });

  const totalVenuesBeforeOperatingFilter = Array.isArray(venues) ? venues.length : 0;

  // 1. Filter venues by operating status at `when`
  const operatingFilterOptions: OperatingStatusFilterOptions = {
    when: options.when,
    includeOpeningSoon: options.includeOpeningSoon,
    openingSoonWindowMin: options.openingSoonWindowMin,
    isDryDay: options.isDryDay,
    dryDays: options.dryDays,
    includeUnknownHours: options.includeUnknownHours,
  };

  const eligibleOperatingVenues = filterVenuesByOperatingStatus(
    venues,
    operatingFilterOptions
  );

  const totalVenuesAfterOperatingFilter = eligibleOperatingVenues.length;

  // 2. Prepare budget plan options with category preferences
  const budgetOptions: BudgetPlanOptions = {
    totalBudgetInr: resolvedBudget.totalBudgetInr,
    people: resolvedBudget.people,
    foodReservePct: resolvedBudget.foodReservePct,
    serviceChargePercent: resolvedBudget.serviceChargePercent,
    maxPerItem: options.maxPerItem,
    userCoordinates: options.userCoordinates,
    referenceTime: options.when,
    isDryDay: options.isDryDay,
    dryDays: options.dryDays,
    allowMocktails: options.allowMocktails,
    includedCategories: options.preferences?.includedCategories,
    excludedCategories: options.preferences?.excludedCategories,
    preferredCategories: options.preferences?.preferredCategories,
    preferredCategoryBonus: options.preferences?.preferredCategoryBonus,
  };

  // 3. Run budget planning and ranking
  const optimization = planBudget(eligibleOperatingVenues, budgetOptions);

  return {
    ...optimization,
    resolvedBudget,
    totalVenuesBeforeOperatingFilter,
    totalVenuesAfterOperatingFilter,
  };
}
