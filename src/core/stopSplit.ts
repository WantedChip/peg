/**
 * src/core/stopSplit.ts
 *
 * Stop-by-Stop Budget Allocation & Spillover Engine for Peg.
 *
 * Implements:
 * - v0.7.0: Multi-stop budget distribution across crawl stops based on drink prices
 *   and sequential spillover carry-forward per Roadmap §10.4 and §10.2.
 * - Stop weight calculation ($w_i$) based on median verified drink price for preferred
 *   categories at stop $i$.
 * - Initial proportional budget allocation ($B \times w_i / \sum w$) rounded to exact
 *   integer INR using the Largest Remainder Method (Hamilton-Hare method).
 * - Sequential bounded knapsack optimization at each stop; unspent rupees spill over
 *   and carry forward into the available budget of stop $i+1$.
 * - All remaining unspent balance is retained at the final stop.
 * - Interactive manual slider override support per stop while keeping the grand total pinned.
 * - Invariant: Sum of allocated stop budgets + final leftover strictly equals total input budget.
 *
 * Adheres to:
 * - G1: Never Fabricate Data (unverified prices excluded from median and knapsack).
 * - G8: Currency is integer INR (whole rupees).
 * - G12: Pure domain algorithms isolated from React and DOM, 100% unit tested.
 */

import type {
  Category,
  TaxProfile,
  DryDayItem,
} from './types';
import {
  createVenueBudgetPlan,
  getVerifiedDrinkItems,
  type VenueBudgetPlan,
  type DrinkCategoryFilterOptions,
} from './budget';
import type { TimeReference } from './timing';

// ---------------------------------------------------------------------------
// 1. Interfaces & Types
// ---------------------------------------------------------------------------

export interface StopVenueLike {
  id?: string;
  name?: string;
  n?: string;
  menu?: unknown[];
  tax_profile?: TaxProfile | string;
  taxProfile?: TaxProfile | string;
  happy_hours?: unknown[];
  happyHours?: unknown[];
  hh?: boolean;
  lat?: number;
  lng?: number;
  [key: string]: unknown;
}

export interface StopBudgetInput {
  venue: StopVenueLike;
  manualBudgetInr?: number | null;
  manualAllocationInr?: number | null;
  [key: string]: unknown;
}

export type StopInput = StopVenueLike | StopBudgetInput;

export interface StopSplitOptions {
  people?: number;
  preferredCategories?: (Category | string)[];
  includedCategories?: (Category | string)[];
  excludedCategories?: (Category | string)[];
  foodReservePct?: number;
  serviceChargePercent?: number;
  allowMocktails?: boolean;
  referenceTime?: TimeReference;
  isDryDay?: boolean;
  dryDays?: DryDayItem[];
  manualAllocations?: (number | null | undefined)[] | Record<string, number>;
}

export interface StopWeightInfo {
  stopIndex: number;
  venueId: string;
  venueName: string;
  weight: number;
  medianPriceInr: number;
  drinkCount: number;
  hasPreferredDrinks: boolean;
}

export interface StopAllocationResult {
  stopIndex: number;
  venueId: string;
  venueName: string;
  weight: number;
  medianPriceInr: number;
  initialAllocationInr: number;
  allocatedBudgetInr: number; // alias for initialAllocationInr
  spilloverInInr: number;
  availableBudgetInr: number;
  effectiveBudgetInr: number; // alias for availableBudgetInr
  spentInr: number;
  leftoverInr: number;
  foodReserveInr: number;
  isManualOverride: boolean;
  plan: VenueBudgetPlan | null;
}

export interface StopSplitResult {
  totalBudgetInr: number;
  totalSpentInr: number;
  totalFoodReserveInr: number;
  finalLeftoverInr: number;
  stops: StopAllocationResult[];
  hasSpillover: boolean;
  executionTimeMs: number;
}

const ALCOHOL_CATEGORIES = [
  'beer',
  'whisky',
  'vodka',
  'rum',
  'gin',
  'tequila',
  'wine',
  'cocktail',
];

// ---------------------------------------------------------------------------
// 2. Math & Median Helpers
// ---------------------------------------------------------------------------

/**
 * Calculates the median of an array of positive numbers.
 * Returns 0 if the array is empty.
 * For even lengths, returns the rounded average of the two middle elements.
 */
export function calculateMedianPrice(prices: number[]): number {
  if (!prices || prices.length === 0) return 0;

  const valid = prices
    .map((p) => Math.round(Number(p)))
    .filter((p) => Number.isFinite(p) && p > 0);

  if (valid.length === 0) return 0;

  valid.sort((a, b) => a - b);
  const mid = Math.floor(valid.length / 2);

  if (valid.length % 2 === 1) {
    return valid[mid];
  }
  return Math.round((valid[mid - 1] + valid[mid]) / 2);
}

/**
 * Unwraps a stop input to extract its underlying venue object and manual override.
 */
export function unwrapStopInput(
  stop: StopInput,
  index: number,
  manualAllocationsOption?: (number | null | undefined)[] | Record<string, number>
): {
  venue: StopVenueLike;
  venueId: string;
  venueName: string;
  manualOverrideInr: number | null;
} {
  let venue: StopVenueLike;
  let rawOverride: number | null = null;

  if (stop && typeof stop === 'object') {
    if ('venue' in stop && stop.venue && typeof stop.venue === 'object') {
      venue = stop.venue as StopVenueLike;
      const s = stop as StopBudgetInput;
      if (s.manualBudgetInr != null && Number.isFinite(Number(s.manualBudgetInr))) {
        rawOverride = Math.max(0, Math.round(Number(s.manualBudgetInr)));
      } else if (s.manualAllocationInr != null && Number.isFinite(Number(s.manualAllocationInr))) {
        rawOverride = Math.max(0, Math.round(Number(s.manualAllocationInr)));
      }
    } else {
      venue = stop as StopVenueLike;
      const rec = stop as Record<string, unknown>;
      if (rec.manualBudgetInr != null && Number.isFinite(Number(rec.manualBudgetInr))) {
        rawOverride = Math.max(0, Math.round(Number(rec.manualBudgetInr)));
      } else if (rec.manualAllocationInr != null && Number.isFinite(Number(rec.manualAllocationInr))) {
        rawOverride = Math.max(0, Math.round(Number(rec.manualAllocationInr)));
      }
    }
  } else {
    venue = {};
  }

  const venueId = String(venue.id ?? `stop_${index}`);
  const venueName = String(venue.name ?? venue.n ?? `Stop ${index + 1}`);

  // Check manualAllocations from options if not set directly on stop
  if (rawOverride === null && manualAllocationsOption) {
    if (Array.isArray(manualAllocationsOption)) {
      const val = manualAllocationsOption[index];
      if (val != null && Number.isFinite(Number(val))) {
        rawOverride = Math.max(0, Math.round(Number(val)));
      }
    } else if (typeof manualAllocationsOption === 'object') {
      const byId = manualAllocationsOption[venueId];
      if (byId != null && Number.isFinite(Number(byId))) {
        rawOverride = Math.max(0, Math.round(Number(byId)));
      } else {
        const byIdx = manualAllocationsOption[String(index)];
        if (byIdx != null && Number.isFinite(Number(byIdx))) {
          rawOverride = Math.max(0, Math.round(Number(byIdx)));
        }
      }
    }
  }

  return {
    venue,
    venueId,
    venueName,
    manualOverrideInr: rawOverride,
  };
}

// ---------------------------------------------------------------------------
// 3. Stop Weight Calculation ($w_i$)
// ---------------------------------------------------------------------------

/**
 * Calculates stop weights $w_i$ based on the median verified drink price
 * for preferred categories at stop $i$.
 *
 * Rules:
 * - If preferred categories are given, calculates median of verified drink items
 *   matching those categories.
 * - If no items match preferred categories (or none given), falls back to the median
 *   of all verified drink items at that venue.
 * - If a venue has no verified drink items, uses the average median of other venues
 *   (or 1 if all venues have 0 verified items).
 * - All returned weights are guaranteed to be positive (> 0).
 */
export function calculateStopWeights(
  stops: StopInput[],
  options?: StopSplitOptions
): {
  weights: number[];
  details: StopWeightInfo[];
} {
  const preferredSet =
    options?.preferredCategories && options.preferredCategories.length > 0
      ? new Set(options.preferredCategories.map((c) => String(c).toLowerCase().trim()))
      : null;

  const isDry = Boolean(options?.isDryDay);
  const effectiveExcluded = isDry
    ? Array.from(new Set([...(options?.excludedCategories ?? []), ...ALCOHOL_CATEGORIES]))
    : options?.excludedCategories;

  const categoryOptions: DrinkCategoryFilterOptions = {
    includedCategories: options?.includedCategories,
    excludedCategories: effectiveExcluded,
    preferredCategories: options?.preferredCategories,
  };

  const allowMocktails = options?.allowMocktails ?? true;
  const serviceChargePercent = options?.serviceChargePercent ?? 0;

  const rawDetails: {
    stopIndex: number;
    venueId: string;
    venueName: string;
    medianPriceInr: number;
    drinkCount: number;
    hasPreferredDrinks: boolean;
  }[] = [];

  for (let i = 0; i < stops.length; i++) {
    const { venue, venueId, venueName } = unwrapStopInput(stops[i], i, options?.manualAllocations);
    const taxProfile = (venue.tax_profile as TaxProfile) ?? (venue.taxProfile as TaxProfile) ?? 'standalone';

    const verifiedItems = getVerifiedDrinkItems(
      venue,
      taxProfile,
      serviceChargePercent,
      allowMocktails,
      categoryOptions
    );

    let medianPriceInr = 0;
    let hasPreferredDrinks = false;

    if (verifiedItems.length > 0) {
      if (preferredSet && preferredSet.size > 0) {
        const preferredItems = verifiedItems.filter((it) =>
          preferredSet.has(String(it.category).toLowerCase().trim())
        );
        if (preferredItems.length > 0) {
          hasPreferredDrinks = true;
          medianPriceInr = calculateMedianPrice(preferredItems.map((it) => it.basePriceInr));
        }
      }

      // Fallback to all verified items if preferred matched nothing or not specified
      if (medianPriceInr === 0) {
        medianPriceInr = calculateMedianPrice(verifiedItems.map((it) => it.basePriceInr));
      }
    }

    rawDetails.push({
      stopIndex: i,
      venueId,
      venueName,
      medianPriceInr,
      drinkCount: verifiedItems.length,
      hasPreferredDrinks,
    });
  }

  // Determine fallback weight for stops with 0 verified drink prices
  const positiveMedians = rawDetails.filter((d) => d.medianPriceInr > 0).map((d) => d.medianPriceInr);
  const fallbackWeight =
    positiveMedians.length > 0
      ? Math.max(1, Math.round(positiveMedians.reduce((a, b) => a + b, 0) / positiveMedians.length))
      : 1;

  const weights: number[] = [];
  const details: StopWeightInfo[] = [];

  for (const raw of rawDetails) {
    const weight = raw.medianPriceInr > 0 ? raw.medianPriceInr : fallbackWeight;
    weights.push(weight);
    details.push({
      ...raw,
      weight,
    });
  }

  return { weights, details };
}

// ---------------------------------------------------------------------------
// 4. Budget Distribution & Largest Remainder Method
// ---------------------------------------------------------------------------

/**
 * Distributes an integer rupee budget across N stops using the Largest Remainder Method
 * (Hamilton-Hare method). Guarantees:
 * 1. Integer INR throughout (whole rupees).
 * 2. Zero negative numbers.
 * 3. Sum of allocations strictly equals totalBudgetInr.
 */
export function distributeIntegerBudget(totalBudgetInr: number, weights: number[]): number[] {
  const n = weights.length;
  if (n === 0) return [];
  if (totalBudgetInr <= 0) return new Array<number>(n).fill(0);

  const totalWeight = weights.reduce((acc, w) => acc + (w > 0 ? w : 1), 0);
  if (totalWeight <= 0) {
    // Equal distribution fallback if weights are all 0
    return distributeIntegerBudget(totalBudgetInr, new Array<number>(n).fill(1));
  }

  // Compute exact quota, floor integer, and fractional remainder
  const quotas = weights.map((w) => (totalBudgetInr * (w > 0 ? w : 1)) / totalWeight);
  const floors = quotas.map((q) => Math.floor(q));
  const floorSum = floors.reduce((acc, f) => acc + f, 0);
  let remainder = totalBudgetInr - floorSum;

  const remainders = quotas.map((q, idx) => ({
    index: idx,
    fraction: q - floors[idx],
  }));

  // Sort descending by fractional part, stable tie-break by original index
  remainders.sort((a, b) => {
    if (b.fraction !== a.fraction) {
      return b.fraction - a.fraction;
    }
    return a.index - b.index;
  });

  const allocations = [...floors];
  for (let i = 0; i < remainder; i++) {
    allocations[remainders[i % n].index] += 1;
  }

  return allocations;
}

/**
 * Distributes budget across stops while respecting manual slider overrides
 * and pinning the grand total to totalBudgetInr.
 *
 * Rules:
 * - If manual overrides sum exceeds totalBudgetInr, overrides are scaled down
 *   proportionally using Largest Remainder so total equals totalBudgetInr,
 *   and unpinned stops receive 0. (DoD 3)
 * - If manual overrides sum <= totalBudgetInr, pinned stops receive their overrides,
 *   and remaining budget is distributed across unpinned stops by weight.
 * - Sum of returned allocations strictly equals totalBudgetInr.
 */
export function distributeBudgetByWeights(
  totalBudgetInr: number,
  weights: number[],
  manualOverrides?: (number | null | undefined)[]
): number[] {
  const n = weights.length;
  if (n === 0) return [];

  const sanitizedBudget = Math.max(0, Math.round(Number(totalBudgetInr) || 0));
  if (sanitizedBudget === 0) return new Array<number>(n).fill(0);

  // Normalize manual overrides
  const pinned: (number | null)[] = new Array<number | null>(n).fill(null);
  let pinnedCount = 0;
  let pinnedSum = 0;

  if (manualOverrides && manualOverrides.length > 0) {
    for (let i = 0; i < n; i++) {
      const val = manualOverrides[i];
      if (val != null && Number.isFinite(Number(val))) {
        const amt = Math.max(0, Math.round(Number(val)));
        pinned[i] = amt;
        pinnedSum += amt;
        pinnedCount++;
      }
    }
  }

  // Case 1: No manual overrides — pure weight distribution
  if (pinnedCount === 0) {
    return distributeIntegerBudget(sanitizedBudget, weights);
  }

  // Case 2: Manual overrides sum exceeds total budget ceiling (DoD 3)
  // Scale down the pinned overrides proportionally to totalBudgetInr; unpinned get 0
  if (pinnedSum > sanitizedBudget) {
    const pinnedIndices: number[] = [];
    const pinnedWeights: number[] = [];
    for (let i = 0; i < n; i++) {
      if (pinned[i] !== null) {
        pinnedIndices.push(i);
        pinnedWeights.push(pinned[i]!);
      }
    }

    const scaled = distributeIntegerBudget(sanitizedBudget, pinnedWeights);
    const result = new Array<number>(n).fill(0);
    for (let j = 0; j < pinnedIndices.length; j++) {
      result[pinnedIndices[j]] = scaled[j];
    }
    return result;
  }

  // Case 3: All stops are pinned and pinnedSum <= sanitizedBudget
  if (pinnedCount === n) {
    const result = pinned.map((p) => p ?? 0);
    const diff = sanitizedBudget - pinnedSum;
    if (diff > 0) {
      // Add excess remainder to the last stop or distribute by weights
      const extra = distributeIntegerBudget(diff, weights);
      for (let i = 0; i < n; i++) {
        result[i] += extra[i];
      }
    }
    return result;
  }

  // Case 4: Some stops are pinned and pinnedSum <= sanitizedBudget
  const remainingBudget = sanitizedBudget - pinnedSum;
  const unpinnedIndices: number[] = [];
  const unpinnedWeights: number[] = [];

  for (let i = 0; i < n; i++) {
    if (pinned[i] === null) {
      unpinnedIndices.push(i);
      unpinnedWeights.push(weights[i] > 0 ? weights[i] : 1);
    }
  }

  const unpinnedAllocations = distributeIntegerBudget(remainingBudget, unpinnedWeights);

  const result = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    if (pinned[i] !== null) {
      result[i] = pinned[i]!;
    }
  }

  for (let j = 0; j < unpinnedIndices.length; j++) {
    result[unpinnedIndices[j]] = unpinnedAllocations[j];
  }

  return result;
}

/**
 * Interactive slider adjustment helper:
 * When a user changes one stop's slider to newAmountInr, keeps the grand total
 * pinned to totalBudgetInr by redistributing the difference across the other stops.
 */
export function adjustStopAllocations(
  totalBudgetInr: number,
  currentAllocations: number[],
  changedStopIndex: number,
  newAmountInr: number
): number[] {
  const n = currentAllocations.length;
  if (n === 0) return [];
  if (n === 1) return [Math.max(0, Math.round(Number(totalBudgetInr) || 0))];

  const total = Math.max(0, Math.round(Number(totalBudgetInr) || 0));
  const clampedChange = Math.max(0, Math.min(total, Math.round(Number(newAmountInr) || 0)));

  const remaining = total - clampedChange;
  const otherIndices = Array.from({ length: n }, (_, i) => i).filter((i) => i !== changedStopIndex);

  // Weights for other stops: proportional to their current allocations (or equal if all 0)
  const otherWeights = otherIndices.map((idx) => Math.max(0, currentAllocations[idx] || 0));
  const otherAllocations = distributeIntegerBudget(remaining, otherWeights);

  const result = new Array<number>(n).fill(0);
  result[changedStopIndex] = clampedChange;
  for (let j = 0; j < otherIndices.length; j++) {
    result[otherIndices[j]] = otherAllocations[j];
  }

  return result;
}

// ---------------------------------------------------------------------------
// 5. Main Budget Allocation & Spillover Handler Engine
// ---------------------------------------------------------------------------

/**
 * Allocates a total rupee budget across pub crawl stops based on drink prices
 * and carries unspent funds forward into subsequent stops.
 *
 * Algorithm (§10.4):
 * 1. Calculate stop weights $w_i$ based on median verified drink price for
 *    preferred categories at stop $i$.
 * 2. Calculate initial stop allocation $B \times w_i / \sum w$ using Largest Remainder.
 *    Manual slider overrides are respected while keeping the grand total pinned.
 * 3. Sequentially execute bounded knapsack (§10.2) at stop $i$:
 *    - Available budget at stop $i$ = initial allocation + spillover from stop $i-1$.
 *    - Unspent leftover rupees carry forward into stop $i+1$.
 * 4. At the final stop, retain all remaining leftover balance (e.g. for cab ride home).
 *
 * Invariants:
 * - Integer INR throughout, zero negative numbers.
 * - Sum of allocated stop budgets + final leftover strictly equals totalBudgetInr.
 */
export function allocateBudgetAcrossStops(
  totalBudgetInr: number,
  stops: StopInput[],
  options?: StopSplitOptions
): StopSplitResult {
  const startTime = performance.now();
  const sanitizedBudget = Math.max(0, Math.round(Number(totalBudgetInr) || 0));
  const n = stops.length;

  if (n === 0) {
    return {
      totalBudgetInr: sanitizedBudget,
      totalSpentInr: 0,
      totalFoodReserveInr: 0,
      finalLeftoverInr: sanitizedBudget,
      stops: [],
      hasSpillover: false,
      executionTimeMs: Number((performance.now() - startTime).toFixed(3)),
    };
  }

  // 1. Calculate stop weights $w_i$ based on median verified drink prices
  const { weights, details } = calculateStopWeights(stops, options);

  // 2. Extract manual overrides from stops and options
  const manualOverrides: (number | null)[] = [];
  for (let i = 0; i < n; i++) {
    const { manualOverrideInr } = unwrapStopInput(stops[i], i, options?.manualAllocations);
    manualOverrides.push(manualOverrideInr);
  }

  // 3. Initial stop allocations with Largest Remainder Rounding
  const initialAllocations = distributeBudgetByWeights(sanitizedBudget, weights, manualOverrides);

  // 4. Sequential Bounded Knapsack Execution & Spillover Carry-Forward Loop
  const stopResults: StopAllocationResult[] = [];
  let currentSpilloverIn = 0;
  let hasSpillover = false;

  const isDry = Boolean(options?.isDryDay);
  const effectiveExcludedCategories = isDry
    ? Array.from(new Set([...(options?.excludedCategories ?? []), ...ALCOHOL_CATEGORIES]))
    : options?.excludedCategories;

  for (let i = 0; i < n; i++) {
    const { venue, venueId, venueName, manualOverrideInr } = unwrapStopInput(
      stops[i],
      i,
      options?.manualAllocations
    );

    const initialAlloc = initialAllocations[i];
    const availableBudget = initialAlloc + currentSpilloverIn;

    // Execute §10.2 Bounded Knapsack at stop i
    const plan = createVenueBudgetPlan(venue, {
      totalBudgetInr: availableBudget,
      people: options?.people,
      foodReservePct: options?.foodReservePct,
      serviceChargePercent: options?.serviceChargePercent,
      allowMocktails: options?.allowMocktails,
      referenceTime: options?.referenceTime,
      isDryDay: options?.isDryDay,
      dryDays: options?.dryDays,
      includedCategories: options?.includedCategories,
      excludedCategories: effectiveExcludedCategories,
      preferredCategories: options?.preferredCategories,
    });

    let spentInr = 0;
    let foodReserveInr = 0;
    let leftoverInr = availableBudget;

    if (plan) {
      spentInr = plan.totalSpentInr;
      foodReserveInr = plan.foodReserveInr;
      leftoverInr = Math.max(0, availableBudget - spentInr - foodReserveInr);
    }

    if (currentSpilloverIn > 0) {
      hasSpillover = true;
    }

    stopResults.push({
      stopIndex: i,
      venueId,
      venueName,
      weight: weights[i],
      medianPriceInr: details[i].medianPriceInr,
      initialAllocationInr: initialAlloc,
      allocatedBudgetInr: initialAlloc,
      spilloverInInr: currentSpilloverIn,
      availableBudgetInr: availableBudget,
      effectiveBudgetInr: availableBudget,
      spentInr,
      leftoverInr,
      foodReserveInr,
      isManualOverride: manualOverrideInr !== null,
      plan,
    });

    // Carry leftover forward into stop i+1
    currentSpilloverIn = leftoverInr;
  }

  // 5. Final Stop assignment & Summary Invariants
  const totalSpentInr = stopResults.reduce((acc, s) => acc + s.spentInr, 0);
  const totalFoodReserveInr = stopResults.reduce((acc, s) => acc + s.foodReserveInr, 0);
  const finalLeftoverInr = stopResults.length > 0 ? stopResults[stopResults.length - 1].leftoverInr : sanitizedBudget;

  const executionTimeMs = Number((performance.now() - startTime).toFixed(3));

  return {
    totalBudgetInr: sanitizedBudget,
    totalSpentInr,
    totalFoodReserveInr,
    finalLeftoverInr,
    stops: stopResults,
    hasSpillover,
    executionTimeMs,
  };
}
