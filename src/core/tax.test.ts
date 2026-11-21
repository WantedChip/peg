/**
 * src/core/tax.test.ts
 *
 * Comprehensive unit tests for the Maharashtra Alcohol & Food Tax Engine (v0.5.0).
 */

import { describe, expect, it } from 'vitest';
import {
  ALCOHOL_CATEGORIES,
  ASSUME_EXCLUSIVE_WHEN_UNKNOWN,
  GST_CATEGORIES,
  STANDALONE_ALCOHOL_VAT,
  STANDALONE_FOOD_GST,
  STAR_HOTEL_ALCOHOL_VAT,
  STAR_HOTEL_FOOD_GST,
  TAX_RATES,
  calculateBasketEffectiveTotal,
  calculateEffectivePrice,
  getEffectivePrice,
  getTaxPercent,
  getTaxRate,
  getTaxType,
  isAlcoholCategory,
  normalizeTaxInclusion,
} from './tax';
import type { Category, MenuItem, ZoneDetailMenu } from './types';

describe('Maharashtra Tax Engine (v0.5.0)', () => {
  // -------------------------------------------------------------------------
  // 1. Constants & Category Sets
  // -------------------------------------------------------------------------
  describe('Constants & Category Classifications', () => {
    it('defines correct tax rate constants according to Maharashtra regulations', () => {
      expect(STANDALONE_ALCOHOL_VAT).toBe(0.10);
      expect(STANDALONE_FOOD_GST).toBe(0.05);
      expect(STAR_HOTEL_ALCOHOL_VAT).toBe(0.20);
      expect(STAR_HOTEL_FOOD_GST).toBe(0.18);
      expect(ASSUME_EXCLUSIVE_WHEN_UNKNOWN).toBe(true);
    });

    it('contains all 8 alcohol categories in ALCOHOL_CATEGORIES', () => {
      const expectedAlcohol: Category[] = [
        'beer',
        'whisky',
        'vodka',
        'rum',
        'gin',
        'tequila',
        'wine',
        'cocktail',
      ];
      expect(ALCOHOL_CATEGORIES.size).toBe(8);
      for (const cat of expectedAlcohol) {
        expect(ALCOHOL_CATEGORIES.has(cat)).toBe(true);
        expect(isAlcoholCategory(cat)).toBe(true);
        expect(getTaxType(cat)).toBe('vat');
      }
    });

    it('classifies food, mocktails, and other as GST categories', () => {
      const expectedGst: Category[] = ['food', 'mocktail', 'other'];
      for (const cat of expectedGst) {
        expect(GST_CATEGORIES.has(cat)).toBe(true);
        expect(isAlcoholCategory(cat)).toBe(false);
        expect(getTaxType(cat)).toBe('gst');
      }
    });

    it('classifies arbitrary non-alcohol category strings as GST', () => {
      expect(isAlcoholCategory('coffee')).toBe(false);
      expect(getTaxType('coffee')).toBe('gst');
      expect(isAlcoholCategory('dessert')).toBe(false);
      expect(getTaxType('dessert')).toBe('gst');
    });
  });

  // -------------------------------------------------------------------------
  // 2. Tax Rates & Percentage Lookups
  // -------------------------------------------------------------------------
  describe('Tax Rates & Percentage Lookups', () => {
    it('returns 10% VAT for alcohol at standalone venues', () => {
      expect(getTaxRate('beer', 'standalone')).toBe(0.10);
      expect(getTaxRate('whisky', 'standalone')).toBe(0.10);
      expect(getTaxPercent('beer', 'standalone')).toBe(10);
      expect(TAX_RATES.standalone.alcoholVat).toBe(0.10);
    });

    it('returns 5% GST for food and mocktails at standalone venues', () => {
      expect(getTaxRate('food', 'standalone')).toBe(0.05);
      expect(getTaxRate('mocktail', 'standalone')).toBe(0.05);
      expect(getTaxPercent('food', 'standalone')).toBe(5);
      expect(getTaxPercent('mocktail', 'standalone')).toBe(5);
      expect(TAX_RATES.standalone.foodGst).toBe(0.05);
    });

    it('returns 20% VAT for alcohol at star hotel venues', () => {
      expect(getTaxRate('beer', 'star_hotel')).toBe(0.20);
      expect(getTaxRate('cocktail', 'star_hotel')).toBe(0.20);
      expect(getTaxRate('wine', 'star_hotel')).toBe(0.20);
      expect(getTaxPercent('beer', 'star_hotel')).toBe(20);
      expect(TAX_RATES.star_hotel.alcoholVat).toBe(0.20);
    });

    it('returns 18% GST for food and mocktails at star hotel venues', () => {
      expect(getTaxRate('food', 'star_hotel')).toBe(0.18);
      expect(getTaxRate('mocktail', 'star_hotel')).toBe(0.18);
      expect(getTaxRate('other', 'star_hotel')).toBe(0.18);
      expect(getTaxPercent('food', 'star_hotel')).toBe(18);
      expect(getTaxPercent('mocktail', 'star_hotel')).toBe(18);
      expect(TAX_RATES.star_hotel.foodGst).toBe(0.18);
    });

    it('treats unknown tax profile as standalone (10% VAT, 5% GST)', () => {
      expect(getTaxRate('beer', 'unknown')).toBe(0.10);
      expect(getTaxRate('food', 'unknown')).toBe(0.05);
      expect(getTaxPercent('beer', 'unknown')).toBe(10);
      expect(getTaxPercent('food', 'unknown')).toBe(5);
      expect(TAX_RATES.unknown.alcoholVat).toBe(0.10);
      expect(TAX_RATES.unknown.foodGst).toBe(0.05);
    });

    it('defaults to standalone when profile is omitted', () => {
      expect(getTaxRate('beer')).toBe(0.10);
      expect(getTaxRate('food')).toBe(0.05);
      expect(getTaxPercent('beer')).toBe(10);
      expect(getTaxPercent('food')).toBe(5);
    });
  });

  // -------------------------------------------------------------------------
  // 3. Tax Inclusion Normalization
  // -------------------------------------------------------------------------
  describe('normalizeTaxInclusion', () => {
    it('normalizes 1 and true to true', () => {
      expect(normalizeTaxInclusion(1)).toBe(true);
      expect(normalizeTaxInclusion(true)).toBe(true);
    });

    it('normalizes 0 and false to false', () => {
      expect(normalizeTaxInclusion(0)).toBe(false);
      expect(normalizeTaxInclusion(false)).toBe(false);
    });

    it('normalizes null and undefined to null', () => {
      expect(normalizeTaxInclusion(null)).toBe(null);
      expect(normalizeTaxInclusion(undefined)).toBe(null);
    });

    it('returns null for other values', () => {
      expect(normalizeTaxInclusion(2 as unknown as number)).toBe(null);
      expect(normalizeTaxInclusion(-1 as unknown as number)).toBe(null);
    });
  });

  // -------------------------------------------------------------------------
  // 4. calculateEffectivePrice — Inclusive Tax (priceIncludesTax === 1 / true)
  // -------------------------------------------------------------------------
  describe('calculateEffectivePrice — Inclusive Tax (priceIncludesTax === 1 / true)', () => {
    it('returns effective price equal to priceInr when priceIncludesTax === 1', () => {
      const result = calculateEffectivePrice(350, 'beer', 'standalone', 1);
      expect(result.effectivePriceInr).toBe(350);
      expect(result.effectivePrice).toBe(350);
      expect(result.basePriceInr).toBe(350);
      expect(result.taxRate).toBe(0.10);
      expect(result.taxAmountInr).toBe(0);
      expect(result.rawTaxAmount).toBe(0);
      expect(result.isEstimated).toBe(false);
      expect(result.estimated).toBe(false);
      expect(result.priceIncludesTax).toBe(true);
    });

    it('returns effective price equal to priceInr when priceIncludesTax === true', () => {
      const result = calculateEffectivePrice(500, 'cocktail', 'star_hotel', true);
      expect(result.effectivePriceInr).toBe(500);
      expect(result.basePriceInr).toBe(500);
      expect(result.taxAmountInr).toBe(0);
      expect(result.isEstimated).toBe(false);
      expect(result.priceIncludesTax).toBe(true);
    });

    it('returns effective price equal to priceInr for food when priceIncludesTax === 1', () => {
      const result = calculateEffectivePrice(280, 'food', 'standalone', 1);
      expect(result.effectivePriceInr).toBe(280);
      expect(result.taxType).toBe('gst');
      expect(result.taxAmountInr).toBe(0);
      expect(result.isEstimated).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // 5. calculateEffectivePrice — Exclusive Tax (priceIncludesTax === 0 / false)
  // -------------------------------------------------------------------------
  describe('calculateEffectivePrice — Exclusive Tax (priceIncludesTax === 0 / false)', () => {
    it('adds 10% VAT on standalone alcohol and rounds up to integer INR', () => {
      // 300 * 1.10 = 330.00
      const res1 = calculateEffectivePrice(300, 'beer', 'standalone', 0);
      expect(res1.effectivePriceInr).toBe(330);
      expect(res1.taxAmountInr).toBe(30);
      expect(res1.taxType).toBe('vat');
      expect(res1.isEstimated).toBe(false);

      // 245 * 1.10 = 269.50 -> ceil = 270
      const res2 = calculateEffectivePrice(245, 'whisky', 'standalone', false);
      expect(res2.effectivePriceInr).toBe(270);
      expect(res2.rawTaxAmount).toBe(24.5);
      expect(res2.taxAmountInr).toBe(25);
      expect(res2.isEstimated).toBe(false);
    });

    it('adds 20% VAT on star hotel alcohol', () => {
      // 500 * 1.20 = 600
      const res1 = calculateEffectivePrice(500, 'cocktail', 'star_hotel', 0);
      expect(res1.effectivePriceInr).toBe(600);
      expect(res1.taxAmountInr).toBe(100);
      expect(res1.taxRate).toBe(0.20);
      expect(res1.taxType).toBe('vat');

      // 375 * 1.20 = 450
      const res2 = calculateEffectivePrice(375, 'wine', 'star_hotel', false);
      expect(res2.effectivePriceInr).toBe(450);
      expect(res2.taxAmountInr).toBe(75);
    });

    it('adds 5% GST on standalone food and mocktails', () => {
      // 200 * 1.05 = 210
      const res1 = calculateEffectivePrice(200, 'food', 'standalone', 0);
      expect(res1.effectivePriceInr).toBe(210);
      expect(res1.taxAmountInr).toBe(10);
      expect(res1.taxType).toBe('gst');

      // 150 * 1.05 = 157.50 -> ceil = 158
      const res2 = calculateEffectivePrice(150, 'mocktail', 'standalone', false);
      expect(res2.effectivePriceInr).toBe(158);
      expect(res2.rawTaxAmount).toBe(7.5);
      expect(res2.taxAmountInr).toBe(8);
      expect(res2.taxType).toBe('gst');
    });

    it('adds 18% GST on star hotel food and mocktails', () => {
      // 400 * 1.18 = 472
      const res1 = calculateEffectivePrice(400, 'food', 'star_hotel', 0);
      expect(res1.effectivePriceInr).toBe(472);
      expect(res1.taxAmountInr).toBe(72);
      expect(res1.taxType).toBe('gst');

      // 255 * 1.18 = 300.90 -> ceil = 301
      const res2 = calculateEffectivePrice(255, 'mocktail', 'star_hotel', false);
      expect(res2.effectivePriceInr).toBe(301);
      expect(res2.rawTaxAmount).toBe(45.9);
      expect(res2.taxAmountInr).toBe(46);
      expect(res2.taxType).toBe('gst');
    });
  });

  // -------------------------------------------------------------------------
  // 6. calculateEffectivePrice — Unknown Tax Inclusion (priceIncludesTax === null)
  // -------------------------------------------------------------------------
  describe('calculateEffectivePrice — Unknown Tax Inclusion (priceIncludesTax === null)', () => {
    it('assumes exclusive, adds tax, and flags item as estimated when priceIncludesTax === null', () => {
      // 300 * 1.10 = 330, isEstimated = true
      const result = calculateEffectivePrice(300, 'beer', 'standalone', null);
      expect(result.effectivePriceInr).toBe(330);
      expect(result.taxAmountInr).toBe(30);
      expect(result.isEstimated).toBe(true);
      expect(result.estimated).toBe(true);
      expect(result.priceIncludesTax).toBe(null);
    });

    it('assumes exclusive, adds tax, and flags item as estimated when priceIncludesTax is undefined', () => {
      const result = calculateEffectivePrice(200, 'food', 'standalone', undefined);
      expect(result.effectivePriceInr).toBe(210);
      expect(result.taxAmountInr).toBe(10);
      expect(result.isEstimated).toBe(true);
      expect(result.estimated).toBe(true);
    });

    it('allows overriding assumeExclusiveWhenUnknown via options', () => {
      const result = calculateEffectivePrice({
        priceInr: 300,
        category: 'beer',
        profile: 'standalone',
        priceIncludesTax: null,
        assumeExclusiveWhenUnknown: false,
      });
      // Does not add tax, but still flags as estimated
      expect(result.effectivePriceInr).toBe(300);
      expect(result.taxAmountInr).toBe(0);
      expect(result.isEstimated).toBe(true);
    });
  });

  // -------------------------------------------------------------------------
  // 7. Optional Service Charge Percentage
  // -------------------------------------------------------------------------
  describe('Service Charge Calculation', () => {
    it('defaults service charge to 0%', () => {
      const res = calculateEffectivePrice(500, 'beer', 'standalone', 0);
      expect(res.serviceChargePercent).toBe(0);
      expect(res.serviceChargeAmountInr).toBe(0);
      expect(res.effectivePriceInr).toBe(550);
    });

    it('applies service charge on tax-exclusive alcohol', () => {
      // Base: 1000. SC 10% = 100. Tax 10% VAT = 100. Total = 1200.
      const res = calculateEffectivePrice(1000, 'whisky', 'standalone', 0, 10);
      expect(res.serviceChargePercent).toBe(10);
      expect(res.serviceChargeAmountInr).toBe(100);
      expect(res.taxAmountInr).toBe(100);
      expect(res.effectivePriceInr).toBe(1200);
    });

    it('applies service charge on tax-inclusive menu items', () => {
      // Base: 500 (inclusive of tax). SC 10% = 50. Total = 550.
      const res = calculateEffectivePrice(500, 'beer', 'standalone', 1, 10);
      expect(res.serviceChargePercent).toBe(10);
      expect(res.serviceChargeAmountInr).toBe(50);
      expect(res.taxAmountInr).toBe(0);
      expect(res.effectivePriceInr).toBe(550);
    });

    it('applies service charge with fractional rounding on food', () => {
      // Base: 333. SC 5% = 16.65. GST 5% = 16.65.
      // Total raw = 333 + 16.65 + 16.65 = 366.30 -> ceil = 367.
      const res = calculateEffectivePrice(333, 'food', 'standalone', 0, 5);
      expect(res.serviceChargePercent).toBe(5);
      expect(res.rawServiceChargeAmount).toBeCloseTo(16.65);
      expect(res.serviceChargeAmountInr).toBe(17);
      expect(res.rawTaxAmount).toBeCloseTo(16.65);
      expect(res.taxAmountInr).toBe(17);
      expect(res.effectivePriceInr).toBe(367);
    });

    it('clamps negative service charge to 0', () => {
      const res = calculateEffectivePrice(200, 'beer', 'standalone', 0, -5);
      expect(res.serviceChargePercent).toBe(0);
      expect(res.serviceChargeAmountInr).toBe(0);
      expect(res.effectivePriceInr).toBe(220);
    });
  });

  // -------------------------------------------------------------------------
  // 8. Integer INR Rounding (Math.ceil per Rule G8 & Definition of Done)
  // -------------------------------------------------------------------------
  describe('Integer INR Rounding (Always Ceiled)', () => {
    it('always rounds up to whole rupees when fractional tax occurs', () => {
      // 101 * 0.10 = 10.10 tax. Total = 111.10 -> ceil = 112
      const res1 = calculateEffectivePrice(101, 'beer', 'standalone', 0);
      expect(res1.effectivePriceInr).toBe(112);
      expect(res1.taxAmountInr).toBe(11);

      // 99 * 0.05 = 4.95 tax. Total = 103.95 -> ceil = 104
      const res2 = calculateEffectivePrice(99, 'food', 'standalone', 0);
      expect(res2.effectivePriceInr).toBe(104);
      expect(res2.taxAmountInr).toBe(5);

      // 105 * 0.18 = 18.90 tax. Total = 123.90 -> ceil = 124
      const res3 = calculateEffectivePrice(105, 'food', 'star_hotel', 0);
      expect(res3.effectivePriceInr).toBe(124);
      expect(res3.taxAmountInr).toBe(19);

      // 103 * 0.20 = 20.60 tax. Total = 123.60 -> ceil = 124
      const res4 = calculateEffectivePrice(103, 'beer', 'star_hotel', 0);
      expect(res4.effectivePriceInr).toBe(124);
      expect(res4.taxAmountInr).toBe(21);
    });

    it('keeps integer totals unchanged when tax is exactly an integer', () => {
      const res = calculateEffectivePrice(100, 'beer', 'standalone', 0);
      expect(res.effectivePriceInr).toBe(110);
      expect(res.taxAmountInr).toBe(10);
    });
  });

  // -------------------------------------------------------------------------
  // 9. Input Flexibility & Overloads
  // -------------------------------------------------------------------------
  describe('Input Signatures & Coercion', () => {
    it('accepts options object as first argument', () => {
      const result = calculateEffectivePrice({
        priceInr: 450,
        category: 'gin',
        profile: 'star_hotel',
        priceIncludesTax: 0,
        serviceChargePercent: 10,
      });
      // 450 + 90 (20% VAT) + 45 (10% SC) = 585
      expect(result.effectivePriceInr).toBe(585);
      expect(result.taxRate).toBe(0.20);
      expect(result.serviceChargePercent).toBe(10);
      expect(result.isEstimated).toBe(false);
    });

    it('accepts a MenuItem domain object as first argument', () => {
      const item: MenuItem = {
        id: 'menu_1',
        category: 'cocktail',
        name: 'Smoked Old Fashioned',
        brand: null,
        serving: 'glass',
        volume_ml: 120,
        price_inr: 650,
        price_includes_tax: false,
        is_signature: true,
        verified_at: '2026-11-21T00:00:00Z',
      };

      const result = calculateEffectivePrice(item, 'standalone', 5);
      // Base 650. VAT 10% = 65. SC 5% = 32.5. Total = 747.5 -> 748
      expect(result.effectivePriceInr).toBe(748);
      expect(result.basePriceInr).toBe(650);
      expect(result.taxAmountInr).toBe(65);
      expect(result.serviceChargeAmountInr).toBe(33);
    });

    it('accepts a ZoneDetailMenu object with cat and inclTax', () => {
      const item: ZoneDetailMenu = {
        id: 'zd_1',
        cat: 'beer',
        name: 'Draught Pint',
        serving: 'pint',
        volumeMl: 500,
        priceInr: 320,
        inclTax: null,
        signature: false,
        verifiedAt: '2026-11-21T00:00:00Z',
      };

      const result = calculateEffectivePrice(item, 'standalone');
      // 320 * 1.10 = 352, isEstimated = true
      expect(result.effectivePriceInr).toBe(352);
      expect(result.isEstimated).toBe(true);
    });

    it('coerces properly in numeric expressions via valueOf()', () => {
      const beer = calculateEffectivePrice(200, 'beer', 'standalone', 0); // 220
      const food = calculateEffectivePrice(300, 'food', 'standalone', 0); // 315

      // Numeric addition
      const total = Number(beer) + Number(food);
      expect(total).toBe(535);

      // Primitive coercion
      expect(+beer).toBe(220);
      expect(beer.valueOf()).toBe(220);
      expect(+beer > 200).toBe(true);
      expect(String(beer)).toBe('220');
    });

    it('provides getEffectivePrice convenience function returning pure number', () => {
      const price = getEffectivePrice(250, 'beer', 'standalone', 0);
      expect(typeof price).toBe('number');
      expect(price).toBe(275);
    });
  });

  // -------------------------------------------------------------------------
  // 10. Edge Cases & Boundary Conditions
  // -------------------------------------------------------------------------
  describe('Edge Cases & Boundaries', () => {
    it('handles 0 price cleanly', () => {
      const res = calculateEffectivePrice(0, 'beer', 'standalone', 0);
      expect(res.effectivePriceInr).toBe(0);
      expect(res.basePriceInr).toBe(0);
      expect(res.taxAmountInr).toBe(0);
      expect(res.serviceChargeAmountInr).toBe(0);
      expect(res.valueOf()).toBe(0);
      expect(String(res)).toBe('0');
    });

    it('handles negative price by clamping to 0', () => {
      const res = calculateEffectivePrice(-50, 'beer', 'standalone', 0);
      expect(res.effectivePriceInr).toBe(0);
      expect(res.basePriceInr).toBe(0);
    });

    it('handles non-numeric price string or NaN gracefully', () => {
      const res = calculateEffectivePrice(NaN, 'beer', 'standalone', 0);
      expect(res.effectivePriceInr).toBe(0);
    });

    it('handles all 8 alcohol categories across standalone and star hotel', () => {
      const categories: Category[] = [
        'beer',
        'whisky',
        'vodka',
        'rum',
        'gin',
        'tequila',
        'wine',
        'cocktail',
      ];
      for (const cat of categories) {
        const standaloneRes = calculateEffectivePrice(100, cat, 'standalone', 0);
        expect(standaloneRes.taxRate).toBe(0.10);
        expect(standaloneRes.effectivePriceInr).toBe(110);
        expect(standaloneRes.taxType).toBe('vat');

        const starRes = calculateEffectivePrice(100, cat, 'star_hotel', 0);
        expect(starRes.taxRate).toBe(0.20);
        expect(starRes.effectivePriceInr).toBe(120);
        expect(starRes.taxType).toBe('vat');
      }
    });

    it('handles all food, mocktail, and other categories across standalone and star hotel', () => {
      const gstCategories: Category[] = ['food', 'mocktail', 'other'];
      for (const cat of gstCategories) {
        const standaloneRes = calculateEffectivePrice(100, cat, 'standalone', 0);
        expect(standaloneRes.taxRate).toBe(0.05);
        expect(standaloneRes.effectivePriceInr).toBe(105);
        expect(standaloneRes.taxType).toBe('gst');

        const starRes = calculateEffectivePrice(100, cat, 'star_hotel', 0);
        expect(starRes.taxRate).toBe(0.18);
        expect(starRes.effectivePriceInr).toBe(118);
        expect(starRes.taxType).toBe('gst');
      }
    });
  });

  // -------------------------------------------------------------------------
  // 11. calculateBasketEffectiveTotal Multi-Item Bill Engine
  // -------------------------------------------------------------------------
  describe('calculateBasketEffectiveTotal Multi-Item Bill Engine', () => {
    it('accurately computes multi-item bill breakdown with VAT, GST, and service charge', () => {
      const basket = [
        {
          priceInr: 300,
          category: 'beer' as const,
          priceIncludesTax: 0,
          quantity: 2, // 2 beers @ 300 = 600 base
        },
        {
          priceInr: 400,
          category: 'food' as const,
          priceIncludesTax: 0,
          quantity: 1, // 1 food @ 400 = 400 base
        },
      ];

      // Standalone with 10% service charge:
      // Beer (2 items): base 600, VAT 10% = 60, SC 10% = 60. Line effective = 720 (360 each).
      // Food (1 item): base 400, GST 5% = 20, SC 10% = 40. Line effective = 460.
      const summary = calculateBasketEffectiveTotal(basket, 'standalone', 10);

      expect(summary.baseTotalInr).toBe(1000);
      expect(summary.totalVatInr).toBe(60);
      expect(summary.totalGstInr).toBe(20);
      expect(summary.totalTaxInr).toBe(80);
      expect(summary.totalServiceChargeInr).toBe(100);
      expect(summary.effectiveTotalInr).toBe(1180);
      expect(summary.hasEstimatedPrices).toBe(false);
      expect(summary.estimatedItemCount).toBe(0);
      expect(summary.itemCount).toBe(3);
      expect(summary.items.length).toBe(2);
      expect(summary.items[0].lineEffectiveTotalInr).toBe(720);
      expect(summary.items[1].lineEffectiveTotalInr).toBe(460);
    });

    it('identifies and tallies estimated items when priceIncludesTax is null', () => {
      const basket = [
        {
          priceInr: 250,
          category: 'cocktail' as const,
          priceIncludesTax: null,
          quantity: 3,
        },
        {
          priceInr: 200,
          category: 'beer' as const,
          priceIncludesTax: 1,
          quantity: 1,
        },
      ];

      const summary = calculateBasketEffectiveTotal(basket, 'standalone', 0);
      expect(summary.hasEstimatedPrices).toBe(true);
      expect(summary.estimatedItemCount).toBe(3);
      expect(summary.itemCount).toBe(4);
    });

    it('handles empty basket cleanly', () => {
      const summary = calculateBasketEffectiveTotal([]);
      expect(summary.baseTotalInr).toBe(0);
      expect(summary.totalVatInr).toBe(0);
      expect(summary.totalGstInr).toBe(0);
      expect(summary.totalTaxInr).toBe(0);
      expect(summary.effectiveTotalInr).toBe(0);
      expect(summary.hasEstimatedPrices).toBe(false);
      expect(summary.itemCount).toBe(0);
      expect(summary.items).toEqual([]);
    });
  });
});
