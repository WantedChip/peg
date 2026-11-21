import { describe, it, expect } from 'vitest';
import { formatInr, formatPlanAsPlainText } from './budgetFormatters';
import type { VenueBudgetPlan, ItemizedDrinkPlan } from '../../core/budget';
import type { ResolvedBudgetParameters } from '../../core/budgetPresets';
import type { Venue } from '../../core/types';

describe('budgetFormatters utility', () => {
  describe('formatInr', () => {
    it('formats numbers into Indian currency format with rupee symbol', () => {
      expect(formatInr(0)).toBe('₹0');
      expect(formatInr(500)).toBe('₹500');
      expect(formatInr(1840)).toBe('₹1,840');
      expect(formatInr(100000)).toBe('₹1,00,000');
    });

    it('handles null, undefined, and non-numeric inputs safely', () => {
      expect(formatInr(null)).toBe('₹0');
      expect(formatInr(undefined)).toBe('₹0');
      expect(formatInr(NaN)).toBe('₹0');
    });
  });

  describe('formatPlanAsPlainText', () => {
    const mockItem1: ItemizedDrinkPlan = {
      item: {},
      id: 'item_1',
      name: 'Doolally Apple Cider',
      category: 'beer',
      serving: '500ml pint',
      basePriceInr: 300,
      effectivePriceInr: 330,
      taxAmountInr: 30,
      taxType: 'vat',
      serviceChargeAmountInr: 0,
      isSignature: true,
      priceIncludesTax: false,
      isEstimated: false,
      unitUtility: 1.2,
      quantity: 2,
      lineBaseTotalInr: 600,
      lineTaxTotalInr: 60,
      lineServiceChargeTotalInr: 0,
      lineEffectiveTotalInr: 660,
      totalUtility: 2.4,
    };

    const mockItem2: ItemizedDrinkPlan = {
      item: {},
      id: 'item_2',
      name: 'Smoked Whiskey Sour',
      category: 'cocktail',
      serving: 'glass',
      basePriceInr: 450,
      effectivePriceInr: 495,
      taxAmountInr: 45,
      taxType: 'vat',
      serviceChargeAmountInr: 0,
      isSignature: false,
      priceIncludesTax: false,
      isEstimated: false,
      unitUtility: 1.0,
      quantity: 1,
      lineBaseTotalInr: 450,
      lineTaxTotalInr: 45,
      lineServiceChargeTotalInr: 0,
      lineEffectiveTotalInr: 495,
      totalUtility: 1.0,
    };

    const mockPlan: VenueBudgetPlan = {
      venueId: 'v_doolally',
      venueName: 'Doolally Taproom',
      venueType: 'brewery',
      taxProfile: 'standalone',
      totalBudgetInr: 2000,
      foodReservePct: 0.2,
      foodReserveInr: 400,
      allocatedDrinkBudgetInr: 1600,
      drinksBaseTotalInr: 1050,
      estimatedTaxInr: 105,
      estimatedVatInr: 105,
      estimatedGstInr: 0,
      serviceChargeInr: 0,
      totalSpentInr: 1155,
      leftoverInr: 445,
      totalLeftoverInr: 445,
      totalDrinkCount: 3,
      distinctDrinkCount: 2,
      totalUtility: 3.6,
      varietyBonus: 0.2,
      compositeScore: 4.8,
      items: [mockItem1, mockItem2],
      hasActiveHappyHour: true,
      activeHappyHours: [],
      distanceKm: 1.2,
      formattedDistance: '1.2 km',
      justification: 'Optimal basket: 3 drinks across 2 varieties with ₹445 leftover.',
      isEstimated: false,
      executionTimeMs: 1.2,
    };

    const mockResolvedBudget: ResolvedBudgetParameters = {
      mode: 'total',
      rawAmountInr: 2000,
      people: 2,
      totalBudgetInr: 2000,
      perPersonBudgetInr: 1000,
      foodReservePct: 0.2,
      foodReserveInr: 400,
      allocatedDrinkBudgetInr: 1600,
      serviceChargePercent: 0,
    };

    const mockVenue: Venue = {
      id: 'v_doolally',
      name: 'Doolally Taproom',
      venue_type: 'brewery',
      zone_id: 'bandra_west',
      lat: 19.055,
      lng: 72.83,
      address: 'Bandra West, Mumbai',
      status: 'verified',
      verified_at: '2026-11-15T10:00:00.000Z',
      source_count: 2,
    } as unknown as Venue;

    it('formats a complete plain-text summary with all financial, venue, and provenance details', () => {
      const summary = formatPlanAsPlainText(mockPlan, mockResolvedBudget, mockVenue);

      // Header & metadata
      expect(summary).toContain('🧾 PEG BUDGET PLAN — Doolally Taproom');
      expect(summary).toContain('Budget: ₹2,000 (2 people • ₹1,000/person)');
      expect(summary).toContain('Provenance: Verified by 2 sources (Nov 2026)');
      expect(summary).toContain('Venue: Doolally Taproom • BREWERY • bandra_west');
      expect(summary).toContain('⚡ Happy Hour active during plan');

      // Itemized drinks
      expect(summary).toContain('ITEMIZED DRINKS:');
      expect(summary).toContain('• 2x Doolally Apple Cider (500ml pint) ★ — ₹660 (@ ₹300 base)');
      expect(summary).toContain('• 1x Smoked Whiskey Sour (glass) — ₹495 (@ ₹450 base)');

      // Financial breakdown
      expect(summary).toContain('FINANCIAL BREAKDOWN:');
      expect(summary).toContain('Drinks Base Total: ₹1,050');
      expect(summary).toContain('Maharashtra Alcohol VAT (10%): ₹105');
      expect(summary).toContain('Food & Bites Reserve (20%): ₹400');

      // Net totals & leftover
      expect(summary).toContain('Net Total Spent: ₹1,555');
      expect(summary).toContain('Leftover Balance: ₹445 (₹222/person)');
      expect(summary).toContain('Effective Split: ₹778 / person');
      expect(summary).toContain('Generated with Peg');
    });

    it('handles empty drink items list gracefully', () => {
      const emptyPlan: VenueBudgetPlan = {
        ...mockPlan,
        items: [],
        drinksBaseTotalInr: 0,
        estimatedTaxInr: 0,
        estimatedVatInr: 0,
        totalSpentInr: 0,
      };

      const summary = formatPlanAsPlainText(emptyPlan, mockResolvedBudget, mockVenue);
      expect(summary).toContain('• (No drinks selected within allocated budget)');
    });
  });
});
