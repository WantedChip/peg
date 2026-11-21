/**
 * src/core/budget.ts
 *
 * Bounded Knapsack Drink Optimization & Venue Budget Planner for Peg.
 *
 * Implements:
 * - v0.5.1: Bounded knapsack optimization algorithm selecting optimal drink baskets
 *   within allocated budget limits while enforcing group variety caps.
 * - Integer dynamic programming knapsack over rupee steps (gcd of prices, typically 10).
 * - Food reserve deduction (foodReservePct) before knapsack execution.
 * - Utility scoring: 1.0 base per drink, +0.2 bonus for signature items.
 * - Variety constraint: cap any single drink item at ceil(people * 2) units.
 * - Strict exclusion of venues without verified drink prices.
 * - Multi-factor venue ranking by utility, variety bonus, happy hour status, and spatial distance.
 * - Structured plan output: itemized drink counts, estimated tax, leftover rupees, and justification string.
 *
 * Adheres to:
 * - G1: Never Fabricate Data (unverified prices strictly excluded).
 * - G8: Currency is integer INR (whole rupees), time is Asia/Kolkata (IST).
 * - G12: Pure domain algorithms isolated from React and DOM, 100% unit tested.
 */

import type {
  Category,
  HappyHour,
  MenuItem,
  TaxProfile,
  VenueType,
  ZoneDetailMenu,
  DryDayItem,
} from './types';
import {
  calculateEffectivePrice,
  type EffectivePriceResult,
} from './tax';
import {
  haversineDistanceKm,
  formatDistance,
  type Coordinates,
} from './filter';
import {
  getActiveHappyHours,
  type TimeReference,
} from './timing';
import { isDryDay as checkIsDryDay } from './dryDays';

// ---------------------------------------------------------------------------
// 1. Scoring & Policy Constants
// ---------------------------------------------------------------------------

/** Base utility score awarded for each drink in the basket */
export const BASE_DRINK_UTILITY = 1.0;

/** Extra utility bonus awarded for signature drink items */
export const SIGNATURE_DRINK_BONUS = 0.2;

/** Variety bonus multiplier awarded for each distinct drink beyond the first */
export const VARIETY_BONUS_PER_EXTRA_ITEM = 0.2;

/** Score bonus awarded to venues with an active happy hour at reference time */
export const HAPPY_HOUR_RANKING_BONUS = 1.0;

/** Spatial distance penalty score per kilometer away from user coordinates */
export const DISTANCE_PENALTY_PER_KM = 0.1;

/** Default number of people in the group if not specified */
export const DEFAULT_PEOPLE_COUNT = 2;

/** Default food reserve percentage (0% reserved unless requested) */
export const DEFAULT_FOOD_RESERVE_PCT = 0.0;

/** Default rupee step if GCD cannot be computed */
export const DEFAULT_RUPEE_STEP = 10;

/**
 * Valid drink categories considered by the drink optimization engine.
 * Excludes food and non-beverage items.
 */
export const DRINK_CATEGORIES: ReadonlySet<Category> = new Set<Category>([
  'beer',
  'whisky',
  'vodka',
  'rum',
  'gin',
  'tequila',
  'wine',
  'cocktail',
  'mocktail',
]);

// ---------------------------------------------------------------------------
// 2. Domain Contracts & Helper Interfaces
// ---------------------------------------------------------------------------

export interface CandidateDrinkItem {
  item: MenuItem | ZoneDetailMenu | Record<string, unknown>;
  id: string;
  name: string;
  category: Category | string;
  serving: string | null;
  basePriceInr: number;
  effectivePriceInr: number;
  taxAmountInr: number;
  taxType: 'vat' | 'gst';
  serviceChargeAmountInr: number;
  isSignature: boolean;
  priceIncludesTax: boolean | null;
  isEstimated: boolean;
  unitUtility: number;
}

export interface ItemizedDrinkPlan extends CandidateDrinkItem {
  quantity: number;
  lineBaseTotalInr: number;
  lineTaxTotalInr: number;
  lineServiceChargeTotalInr: number;
  lineEffectiveTotalInr: number;
  totalUtility: number;
}

export interface DrinkBasketOptimizationResult {
  items: ItemizedDrinkPlan[];
  totalDrinkCount: number;
  distinctDrinkCount: number;
  drinksBaseTotalInr: number;
  estimatedTaxInr: number;
  estimatedVatInr: number;
  estimatedGstInr: number;
  serviceChargeInr: number;
  totalSpentInr: number;
  allocatedDrinkBudgetInr: number;
  leftoverInr: number;
  totalUtility: number;
  varietyBonus: number;
  rupeeStep: number;
  hasEstimatedPrices: boolean;
  executionTimeMs: number;
}

export interface BudgetPlanOptions {
  totalBudgetInr: number;
  people?: number;
  foodReservePct?: number;
  serviceChargePercent?: number;
  maxPerItem?: number;
  userCoordinates?: Coordinates | null;
  referenceTime?: TimeReference;
  isDryDay?: boolean;
  dryDays?: DryDayItem[];
  allowMocktails?: boolean;
  includedCategories?: (Category | string)[];
  excludedCategories?: (Category | string)[];
  preferredCategories?: (Category | string)[];
  preferredCategoryBonus?: number;
}

export interface VenueBudgetPlan {
  venueId: string;
  venueName: string;
  venueType: VenueType | string;
  taxProfile: TaxProfile;
  totalBudgetInr: number;
  foodReservePct: number;
  foodReserveInr: number;
  allocatedDrinkBudgetInr: number;
  drinksBaseTotalInr: number;
  estimatedTaxInr: number;
  estimatedVatInr: number;
  estimatedGstInr: number;
  serviceChargeInr: number;
  totalSpentInr: number;
  leftoverInr: number;
  totalLeftoverInr: number;
  totalDrinkCount: number;
  distinctDrinkCount: number;
  totalUtility: number;
  varietyBonus: number;
  compositeScore: number;
  items: ItemizedDrinkPlan[];
  hasActiveHappyHour: boolean;
  activeHappyHours: HappyHour[];
  distanceKm: number | null;
  formattedDistance: string | null;
  justification: string;
  isEstimated: boolean;
  executionTimeMs: number;
}

export interface BudgetOptimizationResult {
  bestPlan: VenueBudgetPlan | null;
  rankedPlans: VenueBudgetPlan[];
  totalEligibleVenues: number;
  totalExcludedVenues: number;
  executionTimeMs: number;
}

// ---------------------------------------------------------------------------
// 3. Category & Price Verification Helpers
// ---------------------------------------------------------------------------

/**
 * Checks whether a category is a recognized beverage/drink category.
 */
export function isDrinkCategory(category: Category | string): boolean {
  return DRINK_CATEGORIES.has(category as Category);
}

/**
 * Checks whether a menu item has a verified price.
 * Strict per Rule G1 and DoD:
 * - Must have positive finite integer price
 * - Must have valid, non-empty verified_at timestamp
 * - Must not be marked with status 'rejected'
 */
export function isPriceVerified(item: unknown): boolean {
  if (!item || typeof item !== 'object') return false;
  const obj = item as Record<string, unknown>;

  // Price validation
  const rawPrice = obj.price_inr ?? obj.priceInr;
  if (rawPrice === null || rawPrice === undefined) return false;
  const price = Number(rawPrice);
  if (!Number.isFinite(price) || price <= 0 || !Number.isInteger(price)) {
    return false;
  }

  // Verification timestamp validation
  const verifiedAt = obj.verified_at ?? obj.verifiedAt;
  if (!verifiedAt || typeof verifiedAt !== 'string' || verifiedAt.trim() === '') {
    return false;
  }
  const date = new Date(verifiedAt);
  if (isNaN(date.getTime())) {
    return false;
  }

  // Status validation (if present, must not be rejected)
  const status = obj.status;
  if (status === 'rejected') {
    return false;
  }

  return true;
}

/**
 * Category filtering options for drink candidate extraction.
 */
export interface DrinkCategoryFilterOptions {
  includedCategories?: (Category | string)[];
  excludedCategories?: (Category | string)[];
  preferredCategories?: (Category | string)[];
  preferredCategoryBonus?: number;
}

/**
 * Determines whether a venue is eligible for budget planning.
 * Strictly excludes venues that do not have at least one verified drink price.
 * If category filters are provided, checks for at least one verified drink matching the filters.
 */
export function isVenueEligibleForBudget(
  venue: unknown,
  allowMocktails = true,
  categoryOptions?: DrinkCategoryFilterOptions
): boolean {
  if (!venue || typeof venue !== 'object') return false;
  const v = venue as Record<string, unknown>;

  const menu = v.menu;
  if (!menu || !Array.isArray(menu) || menu.length === 0) {
    return false;
  }

  const includedSet =
    categoryOptions?.includedCategories && categoryOptions.includedCategories.length > 0
      ? new Set(categoryOptions.includedCategories.map((c) => String(c).toLowerCase().trim()))
      : null;

  const excludedSet =
    categoryOptions?.excludedCategories && categoryOptions.excludedCategories.length > 0
      ? new Set(categoryOptions.excludedCategories.map((c) => String(c).toLowerCase().trim()))
      : null;

  return menu.some((item) => {
    if (!item || typeof item !== 'object') return false;
    const it = item as Record<string, unknown>;
    const cat = String(it.category ?? it.cat ?? '').toLowerCase().trim();
    if (!isDrinkCategory(cat)) return false;
    if (!allowMocktails && cat === 'mocktail') return false;
    if (excludedSet && excludedSet.has(cat)) return false;
    if (includedSet && !includedSet.has(cat)) return false;
    return isPriceVerified(it);
  });
}

/**
 * Extracts and prepares eligible verified drink items from a venue.
 */
export function getVerifiedDrinkItems(
  venue: unknown,
  taxProfile: TaxProfile = 'standalone',
  serviceChargePercent = 0,
  allowMocktails = true,
  categoryOptions?: DrinkCategoryFilterOptions
): CandidateDrinkItem[] {
  if (!venue || typeof venue !== 'object') return [];
  const v = venue as Record<string, unknown>;

  const menu = v.menu;
  if (!menu || !Array.isArray(menu)) return [];

  const effectiveProfile: TaxProfile =
    (v.tax_profile as TaxProfile) ??
    (v.taxProfile as TaxProfile) ??
    taxProfile ??
    'standalone';

  const includedSet =
    categoryOptions?.includedCategories && categoryOptions.includedCategories.length > 0
      ? new Set(categoryOptions.includedCategories.map((c) => String(c).toLowerCase().trim()))
      : null;

  const excludedSet =
    categoryOptions?.excludedCategories && categoryOptions.excludedCategories.length > 0
      ? new Set(categoryOptions.excludedCategories.map((c) => String(c).toLowerCase().trim()))
      : null;

  const preferredSet =
    categoryOptions?.preferredCategories && categoryOptions.preferredCategories.length > 0
      ? new Set(categoryOptions.preferredCategories.map((c) => String(c).toLowerCase().trim()))
      : null;

  const preferredBonus = categoryOptions?.preferredCategoryBonus ?? 0.5;

  const candidates: CandidateDrinkItem[] = [];

  for (const item of menu) {
    if (!item || typeof item !== 'object') continue;
    const it = item as Record<string, unknown>;

    const cat = String(it.category ?? it.cat ?? '').toLowerCase().trim();
    if (!isDrinkCategory(cat)) continue;
    if (!allowMocktails && cat === 'mocktail') continue;

    // Strict category exclusion check (DoD 2)
    if (excludedSet && excludedSet.has(cat)) continue;

    // Category inclusion check
    if (includedSet && !includedSet.has(cat)) continue;

    if (!isPriceVerified(it)) continue;

    const basePriceInr = Number(it.price_inr ?? it.priceInr);
    const id = String(it.id ?? `drink_${candidates.length}`);
    const name = String(it.name ?? 'Drink');
    const serving = it.serving ? String(it.serving) : null;
    const isSignature = Boolean(it.is_signature ?? it.signature);
    const isPreferred = preferredSet ? preferredSet.has(cat) : false;

    const priceResult: EffectivePriceResult = calculateEffectivePrice(
      basePriceInr,
      cat,
      effectiveProfile,
      it.price_includes_tax !== undefined
        ? (it.price_includes_tax as boolean | number | null)
        : (it.inclTax as boolean | number | null),
      serviceChargePercent
    );

    const unitUtility =
      BASE_DRINK_UTILITY +
      (isSignature ? SIGNATURE_DRINK_BONUS : 0.0) +
      (isPreferred ? preferredBonus : 0.0);

    candidates.push({
      item: it as unknown as MenuItem,
      id,
      name,
      category: cat,
      serving,
      basePriceInr,
      effectivePriceInr: priceResult.effectivePriceInr,
      taxAmountInr: priceResult.taxAmountInr,
      taxType: priceResult.taxType,
      serviceChargeAmountInr: priceResult.serviceChargeAmountInr,
      isSignature,
      priceIncludesTax: priceResult.priceIncludesTax,
      isEstimated: priceResult.isEstimated,
      unitUtility: Number(unitUtility.toFixed(2)),
    });
  }

  return candidates;
}

// ---------------------------------------------------------------------------
// 4. Mathematical & Rupee Step Helpers
// ---------------------------------------------------------------------------

/**
 * Computes the greatest common divisor (GCD) of two non-negative integers.
 */
export function computeGcd(a: number, b: number): number {
  a = Math.abs(Math.round(a));
  b = Math.abs(Math.round(b));
  while (b !== 0) {
    const temp = b;
    b = a % b;
    a = temp;
  }
  return a;
}

/**
 * Computes the rupee step size (GCD of prices) over an array of prices.
 * Returns at least 1, defaulting to defaultStep (typically 10) if no valid prices.
 */
export function computeRupeeStep(
  prices: number[],
  defaultStep = DEFAULT_RUPEE_STEP
): number {
  if (!prices || prices.length === 0) return defaultStep;

  const valid = prices
    .map((p) => Math.round(Number(p)))
    .filter((p) => Number.isFinite(p) && p > 0);

  if (valid.length === 0) return defaultStep;

  let g = valid[0];
  for (let i = 1; i < valid.length; i++) {
    g = computeGcd(g, valid[i]);
    if (g === 1) break;
  }

  return Math.max(1, g);
}

/**
 * Calculates the variety cap for any single drink item: ceil(people * 2).
 * Can be overridden by maxPerItem if explicitly provided.
 */
export function calculateItemCap(people = DEFAULT_PEOPLE_COUNT, maxPerItem?: number): number {
  if (maxPerItem !== undefined && maxPerItem > 0) {
    return Math.max(1, Math.round(maxPerItem));
  }
  const normalizedPeople =
    typeof people === 'number' && Number.isFinite(people) && people > 0
      ? Math.round(people)
      : DEFAULT_PEOPLE_COUNT;
  return Math.max(1, Math.ceil(normalizedPeople * 2));
}

/**
 * Computes the variety bonus based on the number of distinct items selected.
 */
export function calculateVarietyBonus(distinctItemCount: number): number {
  if (distinctItemCount <= 1) return 0;
  return Number(((distinctItemCount - 1) * VARIETY_BONUS_PER_EXTRA_ITEM).toFixed(2));
}

/**
 * Computes the utility score for a single drink item.
 */
export function calculateItemUtility(isSignature: boolean): number {
  return Number(
    (BASE_DRINK_UTILITY + (isSignature ? SIGNATURE_DRINK_BONUS : 0.0)).toFixed(2)
  );
}

// ---------------------------------------------------------------------------
// 5. Bounded Knapsack Optimization Engine
// ---------------------------------------------------------------------------

export interface OptimizeDrinkBasketOptions {
  items: CandidateDrinkItem[];
  allocatedDrinkBudgetInr: number;
  itemCap: number;
  taxProfile?: TaxProfile;
  serviceChargePercent?: number;
}

/**
 * Solves the bounded knapsack problem to find the optimal drink basket
 * maximizing utility within the allocated drink budget while enforcing the
 * variety cap on every item.
 *
 * Employs binary decomposition of bounds to convert bounded knapsack into
 * 0-1 knapsack, solved over integer rupee steps (GCD of effective prices).
 */
export function optimizeDrinkBasket(
  options: OptimizeDrinkBasketOptions
): DrinkBasketOptimizationResult {
  const startTime = performance.now();
  const {
    items,
    allocatedDrinkBudgetInr,
    itemCap,
  } = options;

  const budget = Math.max(0, Math.floor(allocatedDrinkBudgetInr));

  // Trivial edge case: empty items or 0 budget
  if (!items || items.length === 0 || budget <= 0) {
    return {
      items: [],
      totalDrinkCount: 0,
      distinctDrinkCount: 0,
      drinksBaseTotalInr: 0,
      estimatedTaxInr: 0,
      estimatedVatInr: 0,
      estimatedGstInr: 0,
      serviceChargeInr: 0,
      totalSpentInr: 0,
      allocatedDrinkBudgetInr: budget,
      leftoverInr: budget,
      totalUtility: 0,
      varietyBonus: 0,
      rupeeStep: DEFAULT_RUPEE_STEP,
      hasEstimatedPrices: false,
      executionTimeMs: Number((performance.now() - startTime).toFixed(3)),
    };
  }

  // Filter out any items with invalid or zero effective price
  const validItems = items.filter(
    (it) => Number.isFinite(it.effectivePriceInr) && it.effectivePriceInr > 0
  );

  if (validItems.length === 0) {
    return {
      items: [],
      totalDrinkCount: 0,
      distinctDrinkCount: 0,
      drinksBaseTotalInr: 0,
      estimatedTaxInr: 0,
      estimatedVatInr: 0,
      estimatedGstInr: 0,
      serviceChargeInr: 0,
      totalSpentInr: 0,
      allocatedDrinkBudgetInr: budget,
      leftoverInr: budget,
      totalUtility: 0,
      varietyBonus: 0,
      rupeeStep: DEFAULT_RUPEE_STEP,
      hasEstimatedPrices: false,
      executionTimeMs: Number((performance.now() - startTime).toFixed(3)),
    };
  }

  // Check if budget is lower than the cheapest item
  const minItemPrice = Math.min(...validItems.map((it) => it.effectivePriceInr));
  if (budget < minItemPrice) {
    return {
      items: [],
      totalDrinkCount: 0,
      distinctDrinkCount: 0,
      drinksBaseTotalInr: 0,
      estimatedTaxInr: 0,
      estimatedVatInr: 0,
      estimatedGstInr: 0,
      serviceChargeInr: 0,
      totalSpentInr: 0,
      allocatedDrinkBudgetInr: budget,
      leftoverInr: budget,
      totalUtility: 0,
      varietyBonus: 0,
      rupeeStep: computeRupeeStep(validItems.map((it) => it.effectivePriceInr)),
      hasEstimatedPrices: false,
      executionTimeMs: Number((performance.now() - startTime).toFixed(3)),
    };
  }

  // Shortcut for large budgets: if budget can afford the maximum cap of all items,
  // simply pick itemCap of every item (provably maximum possible utility and variety).
  const maxPossibleCost = validItems.reduce(
    (sum, it) => sum + it.effectivePriceInr * itemCap,
    0
  );

  if (budget >= maxPossibleCost) {
    let drinksBaseTotalInr = 0;
    let estimatedVatInr = 0;
    let estimatedGstInr = 0;
    let serviceChargeInr = 0;
    let totalSpentInr = 0;
    let hasEstimatedPrices = false;

    const selectedItemPlans: ItemizedDrinkPlan[] = validItems.map((it) => {
      const quantity = itemCap;
      const lineBaseTotalInr = it.basePriceInr * quantity;
      const lineTaxTotalInr = it.taxAmountInr * quantity;
      const lineServiceChargeTotalInr = it.serviceChargeAmountInr * quantity;
      const lineEffectiveTotalInr = it.effectivePriceInr * quantity;
      const totalUtility = Number((it.unitUtility * quantity).toFixed(2));

      drinksBaseTotalInr += lineBaseTotalInr;
      if (it.taxType === 'vat') {
        estimatedVatInr += lineTaxTotalInr;
      } else {
        estimatedGstInr += lineTaxTotalInr;
      }
      serviceChargeInr += lineServiceChargeTotalInr;
      totalSpentInr += lineEffectiveTotalInr;
      if (it.isEstimated) {
        hasEstimatedPrices = true;
      }

      return {
        ...it,
        quantity,
        lineBaseTotalInr,
        lineTaxTotalInr,
        lineServiceChargeTotalInr,
        lineEffectiveTotalInr,
        totalUtility,
      };
    });

    const totalDrinkCount = selectedItemPlans.reduce((s, it) => s + it.quantity, 0);
    const distinctDrinkCount = selectedItemPlans.length;
    const totalUtility = Number(
      selectedItemPlans.reduce((s, it) => s + it.totalUtility, 0).toFixed(2)
    );
    const varietyBonus = calculateVarietyBonus(distinctDrinkCount);
    const estimatedTaxInr = estimatedVatInr + estimatedGstInr;

    return {
      items: selectedItemPlans,
      totalDrinkCount,
      distinctDrinkCount,
      drinksBaseTotalInr,
      estimatedTaxInr,
      estimatedVatInr,
      estimatedGstInr,
      serviceChargeInr,
      totalSpentInr,
      allocatedDrinkBudgetInr: budget,
      leftoverInr: budget - totalSpentInr,
      totalUtility,
      varietyBonus,
      rupeeStep: computeRupeeStep(validItems.map((it) => it.effectivePriceInr)),
      hasEstimatedPrices,
      executionTimeMs: Number((performance.now() - startTime).toFixed(3)),
    };
  }

  // 1. Compute Rupee Step (GCD of effective prices)
  const rupeeStep = computeRupeeStep(validItems.map((it) => it.effectivePriceInr));
  const scaledCapacity = Math.floor(budget / rupeeStep);

  // 2. Binary Decomposition of Bounded Items into 0-1 Knapsack Chunks
  interface Chunk {
    scaledWeight: number;
    scaledUtility: number;
    count: number;
    itemIndex: number;
  }

  const UTILITY_SCALE = 10;
  const chunks: Chunk[] = [];

  for (let idx = 0; idx < validItems.length; idx++) {
    const it = validItems[idx];
    const scaledUnitPrice = Math.round(it.effectivePriceInr / rupeeStep);

    let remainingUnits = itemCap;
    let power = 1;

    while (remainingUnits > 0) {
      const takeUnits = Math.min(power, remainingUnits);
      chunks.push({
        scaledWeight: scaledUnitPrice * takeUnits,
        scaledUtility: Math.round(it.unitUtility * takeUnits * UTILITY_SCALE),
        count: takeUnits,
        itemIndex: idx,
      });
      remainingUnits -= takeUnits;
      power *= 2;
    }
  }

  const numChunks = chunks.length;
  const dpSize = scaledCapacity + 1;

  // 3. Dynamic Programming Array & Choice Matrix using integer scaled utility
  // Scaling utility by 10 (1.0 -> 10, 1.2 -> 12) allows pure 32-bit integer arithmetic
  // without floating point overhead or precision comparisons.
  const dp = new Int32Array(dpSize);
  const keep = new Uint8Array(numChunks * dpSize);

  let reachableWeight = 0;
  for (let i = 0; i < numChunks; i++) {
    const chunk = chunks[i];
    const w = chunk.scaledWeight;
    const u = chunk.scaledUtility;
    const offset = i * dpSize;

    reachableWeight = Math.min(scaledCapacity, reachableWeight + w);

    for (let c = reachableWeight; c >= w; c--) {
      const cand = dp[c - w] + u;
      if (cand > dp[c]) {
        dp[c] = cand;
        keep[offset + c] = 1;
      }
    }
  }

  // 4. Find the optimal scaled capacity
  // Tie-breaking: pick the smallest capacity that attains the maximum utility,
  // maximizing leftover rupees in the user's pocket.
  let bestScaledCapacity = 0;
  let maxUtilityScaled = -1;

  for (let c = 0; c <= scaledCapacity; c++) {
    if (dp[c] > maxUtilityScaled) {
      maxUtilityScaled = dp[c];
      bestScaledCapacity = c;
    }
  }

  // 5. Backtrack to reconstruct item counts
  const itemCounts = new Int32Array(validItems.length);
  let currCap = bestScaledCapacity;

  for (let i = numChunks - 1; i >= 0; i--) {
    if (keep[i * dpSize + currCap] === 1) {
      const chunk = chunks[i];
      itemCounts[chunk.itemIndex] += chunk.count;
      currCap -= chunk.scaledWeight;
    }
  }

  // 6. Build Structured Itemized Results
  const selectedItemPlans: ItemizedDrinkPlan[] = [];
  let drinksBaseTotalInr = 0;
  let estimatedVatInr = 0;
  let estimatedGstInr = 0;
  let serviceChargeInr = 0;
  let totalSpentInr = 0;
  let hasEstimatedPrices = false;

  for (let idx = 0; idx < validItems.length; idx++) {
    const count = itemCounts[idx];
    if (count <= 0) continue;

    const it = validItems[idx];
    const quantity = count;
    const lineBaseTotalInr = it.basePriceInr * quantity;
    const lineTaxTotalInr = it.taxAmountInr * quantity;
    const lineServiceChargeTotalInr = it.serviceChargeAmountInr * quantity;
    const lineEffectiveTotalInr = it.effectivePriceInr * quantity;
    const totalUtility = Number((it.unitUtility * quantity).toFixed(2));

    drinksBaseTotalInr += lineBaseTotalInr;
    if (it.taxType === 'vat') {
      estimatedVatInr += lineTaxTotalInr;
    } else {
      estimatedGstInr += lineTaxTotalInr;
    }
    serviceChargeInr += lineServiceChargeTotalInr;
    totalSpentInr += lineEffectiveTotalInr;
    if (it.isEstimated) {
      hasEstimatedPrices = true;
    }

    selectedItemPlans.push({
      ...it,
      quantity,
      lineBaseTotalInr,
      lineTaxTotalInr,
      lineServiceChargeTotalInr,
      lineEffectiveTotalInr,
      totalUtility,
    });
  }

  // Sort items descending by utility, then price
  selectedItemPlans.sort((a, b) => b.totalUtility - a.totalUtility || b.effectivePriceInr - a.effectivePriceInr);

  const totalDrinkCount = selectedItemPlans.reduce((s, it) => s + it.quantity, 0);
  const distinctDrinkCount = selectedItemPlans.length;
  const totalUtility = Number(
    selectedItemPlans.reduce((s, it) => s + it.totalUtility, 0).toFixed(2)
  );
  const varietyBonus = calculateVarietyBonus(distinctDrinkCount);
  const estimatedTaxInr = estimatedVatInr + estimatedGstInr;

  return {
    items: selectedItemPlans,
    totalDrinkCount,
    distinctDrinkCount,
    drinksBaseTotalInr,
    estimatedTaxInr,
    estimatedVatInr,
    estimatedGstInr,
    serviceChargeInr,
    totalSpentInr,
    allocatedDrinkBudgetInr: budget,
    leftoverInr: budget - totalSpentInr,
    totalUtility,
    varietyBonus,
    rupeeStep,
    hasEstimatedPrices,
    executionTimeMs: Number((performance.now() - startTime).toFixed(3)),
  };
}

// ---------------------------------------------------------------------------
// 6. Justification String Generator
// ---------------------------------------------------------------------------

export interface JustificationInput {
  venueName: string;
  totalBudgetInr: number;
  foodReservePct: number;
  foodReserveInr: number;
  allocatedDrinkBudgetInr: number;
  totalSpentInr: number;
  leftoverInr: number;
  totalDrinkCount: number;
  distinctDrinkCount: number;
  items: ItemizedDrinkPlan[];
  people: number;
  estimatedTaxInr: number;
  hasActiveHappyHour?: boolean;
  activeHappyHours?: HappyHour[];
  distanceKm?: number | null;
  formattedDistance?: string | null;
  totalUtility?: number;
  isDryDay?: boolean;
}

/**
 * Generates an informative, human-readable justification string explaining
 * the chosen drink basket and trade-offs.
 */
export function generatePlanJustification(input: JustificationInput): string {
  const {
    venueName,
    totalBudgetInr,
    foodReserveInr,
    allocatedDrinkBudgetInr,
    leftoverInr,
    totalDrinkCount,
    distinctDrinkCount,
    items,
    people,
    estimatedTaxInr,
    hasActiveHappyHour,
    activeHappyHours,
    formattedDistance,
    isDryDay,
  } = input;

  if (isDryDay) {
    return `Today is an official Dry Day in Maharashtra. Alcohol sales are legally prohibited across all licensed venues.`;
  }

  if (totalDrinkCount === 0) {
    return `Allocated drink budget of ₹${allocatedDrinkBudgetInr.toLocaleString('en-IN')} is insufficient for any verified drinks at ${venueName}.`;
  }

  const signatureCount = items
    .filter((i) => i.isSignature)
    .reduce((sum, i) => sum + i.quantity, 0);

  const sigPhrase =
    signatureCount > 0
      ? ` (including ${signatureCount} signature ${signatureCount === 1 ? 'item' : 'items'})`
      : '';

  const varietyPhrase =
    distinctDrinkCount > 1 ? ` across ${distinctDrinkCount} varieties` : '';

  const peoplePhrase = ` for ${people} ${people === 1 ? 'person' : 'people'}`;

  const reservePhrase =
    foodReserveInr > 0
      ? ` within ₹${allocatedDrinkBudgetInr.toLocaleString('en-IN')} drink budget (₹${foodReserveInr.toLocaleString('en-IN')} reserved for food)`
      : ` within ₹${totalBudgetInr.toLocaleString('en-IN')} budget`;

  const taxPhrase =
    estimatedTaxInr > 0
      ? ` ₹${estimatedTaxInr.toLocaleString('en-IN')} estimated tax included, leaving ₹${leftoverInr.toLocaleString('en-IN')} unspent.`
      : ` Leaving ₹${leftoverInr.toLocaleString('en-IN')} unspent.`;

  let happyHourPhrase = '';
  if (hasActiveHappyHour) {
    const hhSummary =
      activeHappyHours && activeHappyHours.length > 0 && activeHappyHours[0].summary
        ? `: ${activeHappyHours[0].summary}`
        : '';
    happyHourPhrase = ` Happy hour offer active${hhSummary}.`;
  }

  const distancePhrase = formattedDistance ? ` ${formattedDistance} away.` : '';

  return `Optimal basket of ${totalDrinkCount} ${totalDrinkCount === 1 ? 'drink' : 'drinks'}${sigPhrase}${varietyPhrase}${peoplePhrase}${reservePhrase}.${taxPhrase}${happyHourPhrase}${distancePhrase}`.trim();
}

// ---------------------------------------------------------------------------
// 7. Venue Budget Plan Creation & Ranking
// ---------------------------------------------------------------------------

/**
 * Creates a structured budget plan for a single venue.
 * Returns null if the venue does not have verified drink prices.
 */
export function createVenueBudgetPlan(
  venue: unknown,
  options: BudgetPlanOptions
): VenueBudgetPlan | null {
  const startTime = performance.now();

  if (!venue || typeof venue !== 'object') return null;
  const v = venue as Record<string, unknown>;

  const allowMocktails = options.allowMocktails ?? true;
  const categoryOptions: DrinkCategoryFilterOptions = {
    includedCategories: options.includedCategories,
    excludedCategories: options.excludedCategories,
    preferredCategories: options.preferredCategories,
    preferredCategoryBonus: options.preferredCategoryBonus,
  };

  if (!isVenueEligibleForBudget(v, allowMocktails, categoryOptions)) {
    return null;
  }

  const totalBudgetInr = Math.max(0, Math.floor(options.totalBudgetInr || 0));
  const people = Math.max(1, Math.round(options.people ?? DEFAULT_PEOPLE_COUNT));
  const itemCap = calculateItemCap(people, options.maxPerItem);

  // Normalize food reserve percentage (supports 0.20 or 20)
  let rawFoodPct = options.foodReservePct ?? DEFAULT_FOOD_RESERVE_PCT;
  if (rawFoodPct > 1) {
    rawFoodPct = rawFoodPct / 100;
  }
  const foodReservePct = Math.max(0, Math.min(0.9, rawFoodPct));
  const foodReserveInr = Math.round(totalBudgetInr * foodReservePct);
  const allocatedDrinkBudgetInr = Math.max(0, totalBudgetInr - foodReserveInr);

  const taxProfile: TaxProfile =
    (v.tax_profile as TaxProfile) ??
    (v.taxProfile as TaxProfile) ??
    'standalone';

  const serviceChargePercent = options.serviceChargePercent ?? 0;

  // Extract verified drink candidates
  const candidates = getVerifiedDrinkItems(
    v,
    taxProfile,
    serviceChargePercent,
    allowMocktails,
    categoryOptions
  );

  if (candidates.length === 0) {
    return null;
  }

  // Run bounded knapsack drink optimization
  const optimization = optimizeDrinkBasket({
    items: candidates,
    allocatedDrinkBudgetInr,
    itemCap,
    taxProfile,
    serviceChargePercent,
  });

  // Evaluate Happy Hour status
  const referenceTime = options.referenceTime ?? new Date();
  const isDry =
    options.isDryDay !== undefined
      ? options.isDryDay
      : checkIsDryDay(referenceTime, options.dryDays);

  const rawHh = v.happy_hours ?? v.happyHours ?? [];
  const happyHoursArray = Array.isArray(rawHh) ? (rawHh as HappyHour[]) : [];
  const activeHappyHours = getActiveHappyHours(happyHoursArray, referenceTime, isDry);
  const hasActiveHappyHour = !isDry && (activeHappyHours.length > 0 || Boolean(v.hh));

  // Evaluate Spatial Distance
  let distanceKm: number | null = null;
  let formattedDistance: string | null = null;

  if (options.userCoordinates && v.lat !== undefined && v.lng !== undefined) {
    const venueCoords: Coordinates = {
      lat: Number(v.lat ?? (v.center_lat as number) ?? 0),
      lng: Number(v.lng ?? (v.center_lng as number) ?? 0),
    };
    distanceKm = haversineDistanceKm(options.userCoordinates, venueCoords);
    formattedDistance = formatDistance(distanceKm);
  }

  // Calculate Composite Ranking Score
  // Base: Total drink utility + Variety bonus + Happy hour bonus - Spatial distance penalty
  const happyHourBonus = hasActiveHappyHour ? HAPPY_HOUR_RANKING_BONUS : 0.0;
  const distancePenalty = distanceKm !== null ? distanceKm * DISTANCE_PENALTY_PER_KM : 0.0;
  const compositeScore = Number(
    Math.max(
      0,
      optimization.totalUtility +
        optimization.varietyBonus +
        happyHourBonus -
        distancePenalty
    ).toFixed(2)
  );

  const venueId = String(v.id ?? '');
  const venueName = String(v.name ?? v.n ?? 'Venue');
  const venueType = (v.type ?? v.t ?? 'bar') as VenueType;

  const totalSpentInr = optimization.totalSpentInr;
  const leftoverInr = optimization.leftoverInr;
  const totalLeftoverInr = totalBudgetInr - totalSpentInr - foodReserveInr;

  const justification = generatePlanJustification({
    venueName,
    totalBudgetInr,
    foodReservePct,
    foodReserveInr,
    allocatedDrinkBudgetInr,
    totalSpentInr,
    leftoverInr,
    totalDrinkCount: optimization.totalDrinkCount,
    distinctDrinkCount: optimization.distinctDrinkCount,
    items: optimization.items,
    people,
    estimatedTaxInr: optimization.estimatedTaxInr,
    hasActiveHappyHour,
    activeHappyHours,
    distanceKm,
    formattedDistance,
    totalUtility: optimization.totalUtility,
    isDryDay: isDry,
  });

  const totalTimeMs = Number((performance.now() - startTime).toFixed(3));

  return {
    venueId,
    venueName,
    venueType,
    taxProfile,
    totalBudgetInr,
    foodReservePct,
    foodReserveInr,
    allocatedDrinkBudgetInr,
    drinksBaseTotalInr: optimization.drinksBaseTotalInr,
    estimatedTaxInr: optimization.estimatedTaxInr,
    estimatedVatInr: optimization.estimatedVatInr,
    estimatedGstInr: optimization.estimatedGstInr,
    serviceChargeInr: optimization.serviceChargeInr,
    totalSpentInr,
    leftoverInr,
    totalLeftoverInr,
    totalDrinkCount: optimization.totalDrinkCount,
    distinctDrinkCount: optimization.distinctDrinkCount,
    totalUtility: optimization.totalUtility,
    varietyBonus: optimization.varietyBonus,
    compositeScore,
    items: optimization.items,
    hasActiveHappyHour,
    activeHappyHours,
    distanceKm: distanceKm !== null ? Number(distanceKm.toFixed(3)) : null,
    formattedDistance,
    justification,
    isEstimated: optimization.hasEstimatedPrices,
    executionTimeMs: totalTimeMs,
  };
}

/**
 * Ranks all eligible venues for a given budget scenario.
 * Strictly excludes venues that do not have verified drink prices.
 */
export function rankVenuesForBudget(
  venues: unknown[],
  options: BudgetPlanOptions
): VenueBudgetPlan[] {
  if (!venues || !Array.isArray(venues) || venues.length === 0) {
    return [];
  }

  const plans: VenueBudgetPlan[] = [];

  for (const venue of venues) {
    const plan = createVenueBudgetPlan(venue, options);
    if (plan !== null) {
      plans.push(plan);
    }
  }

  // Multi-factor sorting:
  // 1. Composite score descending (incorporates utility, variety, happy hour, distance)
  // 2. Total utility descending
  // 3. Total drink count descending
  // 4. Distance ascending (nulls last)
  // 5. Total spent ascending (cheaper is better when scores are tied)
  // 6. Alphabetical venue name
  plans.sort((a, b) => {
    if (Math.abs(b.compositeScore - a.compositeScore) > 1e-4) {
      return b.compositeScore - a.compositeScore;
    }
    if (Math.abs(b.totalUtility - a.totalUtility) > 1e-4) {
      return b.totalUtility - a.totalUtility;
    }
    if (b.totalDrinkCount !== a.totalDrinkCount) {
      return b.totalDrinkCount - a.totalDrinkCount;
    }
    if (a.distanceKm !== null && b.distanceKm !== null) {
      if (Math.abs(a.distanceKm - b.distanceKm) > 1e-4) {
        return a.distanceKm - b.distanceKm;
      }
    } else if (a.distanceKm !== null && b.distanceKm === null) {
      return -1;
    } else if (a.distanceKm === null && b.distanceKm !== null) {
      return 1;
    }
    if (a.totalSpentInr !== b.totalSpentInr) {
      return a.totalSpentInr - b.totalSpentInr;
    }
    return a.venueName.localeCompare(b.venueName);
  });

  return plans;
}

/**
 * Comprehensive top-level budget planning entry point.
 * Optimizes, ranks, and returns the best plan along with full candidate rankings.
 */
export function planBudget(
  venues: unknown[],
  options: BudgetPlanOptions
): BudgetOptimizationResult {
  const startTime = performance.now();

  const totalVenues = Array.isArray(venues) ? venues.length : 0;
  const rankedPlans = rankVenuesForBudget(venues, options);
  const totalEligibleVenues = rankedPlans.length;
  const totalExcludedVenues = Math.max(0, totalVenues - totalEligibleVenues);

  const bestPlan = rankedPlans.length > 0 ? rankedPlans[0] : null;

  return {
    bestPlan,
    rankedPlans,
    totalEligibleVenues,
    totalExcludedVenues,
    executionTimeMs: Number((performance.now() - startTime).toFixed(3)),
  };
}
