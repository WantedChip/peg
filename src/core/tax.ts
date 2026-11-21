/**
 * src/core/tax.ts
 *
 * Maharashtra Alcohol VAT & Food GST Tax Engine for Peg.
 *
 * Implements:
 * - v0.5.0: Maharashtra-specific alcohol VAT (10% standalone/unknown, 20% star hotel)
 *   and food GST (5% standalone/unknown, 18% star hotel).
 * - Effective price calculation with tax-inclusion awareness and estimation flagging.
 * - Optional user-selected service charge percentages (default 0%).
 * - Integer INR rounding (always ceil up to whole rupees per Rule G8).
 * - Multi-item basket bill breakdown engine.
 */

import type { Category, MenuItem, TaxProfile, ZoneDetailMenu } from './types';

// ---------------------------------------------------------------------------
// 1. Category Classification & Sets
// ---------------------------------------------------------------------------

/**
 * Alcohol categories that attract Maharashtra Value Added Tax (MVAT).
 */
export const ALCOHOL_CATEGORIES: ReadonlySet<Category> = new Set<Category>([
  'beer',
  'whisky',
  'vodka',
  'rum',
  'gin',
  'tequila',
  'wine',
  'cocktail',
]);

/**
 * Non-alcohol beverage and food categories that attract Goods & Services Tax (GST).
 */
export const GST_CATEGORIES: ReadonlySet<Category> = new Set<Category>([
  'food',
  'mocktail',
  'other',
]);

// ---------------------------------------------------------------------------
// 2. Tax Rates & Policy Constants
// ---------------------------------------------------------------------------

/** Standalone / non-star bar VAT on alcoholic beverages (10%) */
export const STANDALONE_ALCOHOL_VAT = 0.10;

/** Standalone / non-star restaurant GST on food and non-alcoholic drinks (5%) */
export const STANDALONE_FOOD_GST = 0.05;

/** Star hotel (5-star / luxury classified) VAT on alcoholic beverages (20%) */
export const STAR_HOTEL_ALCOHOL_VAT = 0.20;

/** Star hotel (5-star / luxury classified) GST on food and non-alcoholic drinks (18%) */
export const STAR_HOTEL_FOOD_GST = 0.18;

/**
 * Standard tax rate lookup table indexed by venue tax profile.
 */
export const TAX_RATES = {
  standalone: {
    alcoholVat: STANDALONE_ALCOHOL_VAT,
    foodGst: STANDALONE_FOOD_GST,
  },
  star_hotel: {
    alcoholVat: STAR_HOTEL_ALCOHOL_VAT,
    foodGst: STAR_HOTEL_FOOD_GST,
  },
  unknown: {
    alcoholVat: STANDALONE_ALCOHOL_VAT,
    foodGst: STANDALONE_FOOD_GST,
  },
} as const;

/**
 * When a menu item's tax-inclusion status is unknown (price_includes_tax === null),
 * assume exclusive and add tax to prevent bill shock during budget planning.
 */
export const ASSUME_EXCLUSIVE_WHEN_UNKNOWN = true;

// ---------------------------------------------------------------------------
// 3. Helper Functions
// ---------------------------------------------------------------------------

/**
 * Checks whether a given category is an alcoholic beverage subject to VAT.
 */
export function isAlcoholCategory(category: Category | string): boolean {
  return ALCOHOL_CATEGORIES.has(category as Category);
}

/**
 * Returns the tax regime applicable to a given category:
 * - 'vat' for alcoholic beverages (MVAT)
 * - 'gst' for food, mocktails, and other non-alcoholic items
 */
export function getTaxType(category: Category | string): 'vat' | 'gst' {
  return isAlcoholCategory(category) ? 'vat' : 'gst';
}

/**
 * Returns the decimal tax rate for a category and venue tax profile.
 * - Standalone or unknown: 10% VAT on alcohol, 5% GST on food/mocktails.
 * - Star hotel: 20% VAT on alcohol, 18% GST on food/mocktails.
 */
export function getTaxRate(
  category: Category | string,
  profile: TaxProfile = 'standalone'
): number {
  const isAlcohol = isAlcoholCategory(category);
  const effectiveProfile = profile === 'star_hotel' ? 'star_hotel' : 'standalone';
  return isAlcohol
    ? TAX_RATES[effectiveProfile].alcoholVat
    : TAX_RATES[effectiveProfile].foodGst;
}

/**
 * Returns the integer tax percentage for display (e.g. 10, 20, 5, 18).
 */
export function getTaxPercent(
  category: Category | string,
  profile: TaxProfile = 'standalone'
): number {
  return Math.round(getTaxRate(category, profile) * 100);
}

/**
 * Normalizes boolean or numeric 0/1 tax inclusion flags to boolean | null.
 */
export function normalizeTaxInclusion(
  priceIncludesTax: boolean | number | null | undefined
): boolean | null {
  if (priceIncludesTax === 1 || priceIncludesTax === true) {
    return true;
  }
  if (priceIncludesTax === 0 || priceIncludesTax === false) {
    return false;
  }
  return null;
}

// ---------------------------------------------------------------------------
// 4. Effective Price Calculation Contracts
// ---------------------------------------------------------------------------

export interface EffectivePriceResult {
  /** Effective price in integer INR, always rounded up per Rule G8 */
  effectivePriceInr: number;
  /** Convenient alias for effectivePriceInr */
  effectivePrice: number;
  /** Base menu price in integer INR before tax and service charge */
  basePriceInr: number;
  /** Applicable tax rate as a decimal (0.10, 0.20, 0.05, 0.18) */
  taxRate: number;
  /** Applicable tax percentage (10, 20, 5, 18) */
  taxPercent: number;
  /** Tax amount added in integer INR (rounded up) */
  taxAmountInr: number;
  /** Exact calculated tax amount before integer rounding */
  rawTaxAmount: number;
  /** Type of tax applied: 'vat' for alcohol, 'gst' for food/mocktails/other */
  taxType: 'vat' | 'gst';
  /** Service charge percentage applied (e.g. 0, 5, 10) */
  serviceChargePercent: number;
  /** Service charge amount added in integer INR (rounded up) */
  serviceChargeAmountInr: number;
  /** Exact calculated service charge amount before integer rounding */
  rawServiceChargeAmount: number;
  /** True if price_includes_tax was null/undefined and assumed exclusive */
  isEstimated: boolean;
  /** Convenient alias for isEstimated */
  estimated: boolean;
  /** Normalized tax inclusion flag of the base price (true, false, or null if unknown) */
  priceIncludesTax: boolean | null;
  /** Coerces object to effectivePriceInr when used in numeric contexts */
  valueOf(): number;
  /** Returns effectivePriceInr as string */
  toString(): string;
  /** Symbol.toPrimitive coercion */
  [Symbol.toPrimitive](hint: string): number | string;
}

export interface CalculateEffectivePriceOptions {
  priceInr: number;
  category: Category | string;
  profile?: TaxProfile;
  priceIncludesTax?: boolean | number | null;
  serviceChargePercent?: number;
  assumeExclusiveWhenUnknown?: boolean;
}

export type PriceInputItem =
  | MenuItem
  | ZoneDetailMenu
  | {
      price_inr?: number;
      priceInr?: number;
      category?: Category | string;
      cat?: Category | string;
      price_includes_tax?: boolean | number | null;
      inclTax?: boolean | number | null;
    };

// ---------------------------------------------------------------------------
// 5. Core Effective Price Calculator
// ---------------------------------------------------------------------------

/**
 * Calculates the effective price of a menu item applying Maharashtra tax rules
 * and optional service charge.
 *
 * Rules:
 * 1. If `priceIncludesTax === 1` (or true): effective price = priceInr (+ service charge if any).
 * 2. If `priceIncludesTax === 0` (or false): add applicable tax and service charge, round up to whole rupees.
 * 3. If `priceIncludesTax === null` (or undefined): assume exclusive (ASSUME_EXCLUSIVE_WHEN_UNKNOWN = true),
 *    add applicable tax and service charge, and flag item as estimated.
 * 4. Effective prices are always rounded up to integer INR using Math.ceil.
 *
 * Can be called as:
 * - calculateEffectivePrice(priceInr, category, profile?, priceIncludesTax?, serviceChargePercent?)
 * - calculateEffectivePrice(item, profile?, serviceChargePercent?)
 * - calculateEffectivePrice(options)
 */
export function calculateEffectivePrice(
  arg1: number | PriceInputItem | CalculateEffectivePriceOptions,
  arg2?: Category | string | TaxProfile,
  arg3?: TaxProfile | number,
  arg4?: boolean | number | null,
  arg5?: number
): EffectivePriceResult {
  let priceInr = 0;
  let category: Category | string = 'other';
  let profile: TaxProfile = 'standalone';
  let priceIncludesTax: boolean | number | null = null;
  let serviceChargePercent = 0;
  let assumeExclusiveWhenUnknown = ASSUME_EXCLUSIVE_WHEN_UNKNOWN;

  if (typeof arg1 === 'number') {
    // Signature: (priceInr, category, profile?, priceIncludesTax?, serviceChargePercent?)
    priceInr = arg1;
    category = (arg2 as Category | string) ?? 'other';
    profile = (arg3 as TaxProfile) ?? 'standalone';
    priceIncludesTax = arg4 ?? null;
    serviceChargePercent = arg5 ?? 0;
  } else if (typeof arg1 === 'object' && arg1 !== null) {
    const obj = arg1 as Record<string, unknown>;
    priceInr = Number(obj.priceInr ?? obj.price_inr ?? 0);
    category = (obj.category ?? obj.cat ?? 'other') as Category | string;
    priceIncludesTax = (obj.priceIncludesTax ?? obj.price_includes_tax ?? obj.inclTax ?? null) as boolean | number | null;

    if (typeof obj.profile === 'string') {
      profile = obj.profile as TaxProfile;
    } else if (typeof arg2 === 'string') {
      profile = arg2 as TaxProfile;
    }

    if (typeof obj.serviceChargePercent === 'number') {
      serviceChargePercent = obj.serviceChargePercent;
    } else if (typeof arg3 === 'number') {
      serviceChargePercent = arg3;
    } else if (typeof arg2 === 'number') {
      serviceChargePercent = arg2;
    }

    if (typeof obj.assumeExclusiveWhenUnknown === 'boolean') {
      assumeExclusiveWhenUnknown = obj.assumeExclusiveWhenUnknown;
    }
  }

  // Sanitize base price: integer whole rupees, non-negative
  const basePriceInr = Math.max(0, Math.round(Number(priceInr) || 0));
  const scPercent = Math.max(0, Number(serviceChargePercent) || 0);

  const taxType = getTaxType(category);
  const taxRate = getTaxRate(category, profile);
  const taxPercent = Math.round(taxRate * 100);

  const normalizedIncl = normalizeTaxInclusion(priceIncludesTax);

  let isEstimated = false;
  let appliesTax = false;

  if (normalizedIncl === true) {
    // Price includes tax: no tax added
    appliesTax = false;
    isEstimated = false;
  } else if (normalizedIncl === false) {
    // Price excludes tax: add applicable tax
    appliesTax = true;
    isEstimated = false;
  } else {
    // Unknown tax inclusion: assume exclusive if configured, flag as estimated
    appliesTax = assumeExclusiveWhenUnknown;
    isEstimated = true;
  }

  // When base price is zero, all derived figures are zero
  if (basePriceInr === 0) {
    const zeroResult: EffectivePriceResult = {
      effectivePriceInr: 0,
      effectivePrice: 0,
      basePriceInr: 0,
      taxRate,
      taxPercent,
      taxAmountInr: 0,
      rawTaxAmount: 0,
      taxType,
      serviceChargePercent: scPercent,
      serviceChargeAmountInr: 0,
      rawServiceChargeAmount: 0,
      isEstimated,
      estimated: isEstimated,
      priceIncludesTax: normalizedIncl,
      valueOf() {
        return 0;
      },
      toString() {
        return '0';
      },
      [Symbol.toPrimitive](hint: string) {
        return hint === 'string' ? '0' : 0;
      },
    };
    return zeroResult;
  }

  // Calculate service charge (applied to base price)
  const rawServiceChargeAmount = basePriceInr * (scPercent / 100);
  const serviceChargeAmountInr = Math.ceil(rawServiceChargeAmount);

  // Calculate tax (applied to base price when exclusive)
  const rawTaxAmount = appliesTax ? basePriceInr * taxRate : 0;
  const taxAmountInr = Math.ceil(rawTaxAmount);

  // Compute total effective price and round up to whole rupees
  const rawTotal = basePriceInr + rawTaxAmount + rawServiceChargeAmount;
  const effectivePriceInr = Math.ceil(rawTotal);

  const result: EffectivePriceResult = {
    effectivePriceInr,
    effectivePrice: effectivePriceInr,
    basePriceInr,
    taxRate,
    taxPercent,
    taxAmountInr,
    rawTaxAmount,
    taxType,
    serviceChargePercent: scPercent,
    serviceChargeAmountInr,
    rawServiceChargeAmount,
    isEstimated,
    estimated: isEstimated,
    priceIncludesTax: normalizedIncl,
    valueOf() {
      return this.effectivePriceInr;
    },
    toString() {
      return String(this.effectivePriceInr);
    },
    [Symbol.toPrimitive](hint: string) {
      return hint === 'string' ? String(this.effectivePriceInr) : this.effectivePriceInr;
    },
  };

  return result;
}

/**
 * Returns just the integer effective price in INR.
 */
export function getEffectivePrice(
  priceInr: number,
  category: Category | string,
  profile: TaxProfile = 'standalone',
  priceIncludesTax: boolean | number | null = null,
  serviceChargePercent: number = 0
): number {
  return calculateEffectivePrice(
    priceInr,
    category,
    profile,
    priceIncludesTax,
    serviceChargePercent
  ).effectivePriceInr;
}

// ---------------------------------------------------------------------------
// 6. Basket / Multi-Item Bill Breakdown Engine
// ---------------------------------------------------------------------------

export interface BasketItemInput {
  priceInr?: number;
  price_inr?: number;
  category?: Category | string;
  cat?: Category | string;
  priceIncludesTax?: boolean | number | null;
  price_includes_tax?: boolean | number | null;
  inclTax?: boolean | number | null;
  quantity?: number;
  qty?: number;
}

export interface BasketLineItemResult extends EffectivePriceResult {
  quantity: number;
  lineBaseTotalInr: number;
  lineTaxTotalInr: number;
  lineServiceChargeTotalInr: number;
  lineEffectiveTotalInr: number;
}

export interface BasketEffectiveSummary {
  baseTotalInr: number;
  totalVatInr: number;
  totalGstInr: number;
  totalTaxInr: number;
  totalServiceChargeInr: number;
  effectiveTotalInr: number;
  hasEstimatedPrices: boolean;
  estimatedItemCount: number;
  itemCount: number;
  items: BasketLineItemResult[];
}

/**
 * Calculates the comprehensive effective bill breakdown for a list of items
 * at a given venue tax profile and service charge percentage.
 */
export function calculateBasketEffectiveTotal(
  items: BasketItemInput[],
  profile: TaxProfile = 'standalone',
  serviceChargePercent: number = 0
): BasketEffectiveSummary {
  let baseTotalInr = 0;
  let totalVatInr = 0;
  let totalGstInr = 0;
  let totalServiceChargeInr = 0;
  let effectiveTotalInr = 0;
  let estimatedItemCount = 0;
  let itemCount = 0;

  const lineItems: BasketLineItemResult[] = [];

  for (const item of items) {
    const rawQty = item.quantity ?? item.qty ?? 1;
    const quantity = Math.max(1, Math.floor(Number(rawQty) || 1));

    const itemResult = calculateEffectivePrice(
      item as PriceInputItem,
      profile,
      serviceChargePercent
    );

    const lineBaseTotalInr = itemResult.basePriceInr * quantity;
    const lineTaxTotalInr = itemResult.taxAmountInr * quantity;
    const lineServiceChargeTotalInr = itemResult.serviceChargeAmountInr * quantity;
    const lineEffectiveTotalInr = itemResult.effectivePriceInr * quantity;

    baseTotalInr += lineBaseTotalInr;
    if (itemResult.taxType === 'vat') {
      totalVatInr += lineTaxTotalInr;
    } else {
      totalGstInr += lineTaxTotalInr;
    }
    totalServiceChargeInr += lineServiceChargeTotalInr;
    effectiveTotalInr += lineEffectiveTotalInr;
    itemCount += quantity;

    if (itemResult.isEstimated) {
      estimatedItemCount += quantity;
    }

    lineItems.push({
      ...itemResult,
      quantity,
      lineBaseTotalInr,
      lineTaxTotalInr,
      lineServiceChargeTotalInr,
      lineEffectiveTotalInr,
    });
  }

  return {
    baseTotalInr,
    totalVatInr,
    totalGstInr,
    totalTaxInr: totalVatInr + totalGstInr,
    totalServiceChargeInr,
    effectiveTotalInr,
    hasEstimatedPrices: estimatedItemCount > 0,
    estimatedItemCount,
    itemCount,
    items: lineItems,
  };
}
