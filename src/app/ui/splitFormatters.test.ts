/**
 * src/app/ui/splitFormatters.test.ts
 *
 * Unit tests for splitFormatters:
 * - generateStopSummaryText formatting for WhatsApp/SMS sharing with Indian Rupee currency.
 * - getPersonComponentSpend breakdown calculation (food vs alcohol vs tax vs service charge).
 * - Edge cases: empty stops, all-food bills, all-alcohol bills, proportional tax fallbacks.
 */

import { describe, it, expect } from 'vitest';
import {
  generateStopSummaryText,
  getPersonComponentSpend,
} from './splitFormatters';
import type { StopSplitResult } from '../../core/stopSplit';
import {
  splitBillEqual,
  splitBillItemized,
  type BillSplitResult,
} from '../../core/billSplit';

describe('splitFormatters unit tests', () => {
  it('generateStopSummaryText handles single-stop and multi-stop crawl plans', () => {
    const mockStopResult: StopSplitResult = {
      totalBudgetInr: 4000,
      totalSpentInr: 3500,
      totalFoodReserveInr: 500,
      finalLeftoverInr: 500,
      stops: [
        {
          stopIndex: 0,
          venueId: 'v1',
          venueName: 'Doolally Taproom',
          weight: 300,
          medianPriceInr: 300,
          initialAllocationInr: 2000,
          allocatedBudgetInr: 2000,
          spilloverInInr: 0,
          availableBudgetInr: 2000,
          effectiveBudgetInr: 2000,
          spentInr: 1800,
          leftoverInr: 200,
          foodReserveInr: 0,
          isManualOverride: false,
          plan: null,
        },
        {
          stopIndex: 1,
          venueId: 'v2',
          venueName: 'Toit Mumbai',
          weight: 350,
          medianPriceInr: 350,
          initialAllocationInr: 2000,
          allocatedBudgetInr: 2000,
          spilloverInInr: 200,
          availableBudgetInr: 2200,
          effectiveBudgetInr: 2200,
          spentInr: 1700,
          leftoverInr: 500,
          foodReserveInr: 500,
          isManualOverride: false,
          plan: null,
        },
      ],
      hasSpillover: true,
      executionTimeMs: 1.1,
    };

    const text = generateStopSummaryText(mockStopResult, 2, 'Peg');
    expect(text).toContain('🍻 Peg Pub Crawl Budget Plan');
    expect(text).toContain('Total Budget: ₹4,000 (2 people)');
    expect(text).toContain('Stop 1: Doolally Taproom');
    expect(text).toContain('Budget: ₹2,000 (₹1,000/person)');
    expect(text).toContain('Stop 2: Toit Mumbai');
    expect(text).toContain('Includes ₹200 spillover from Stop 1');
    expect(text).toContain('Retained for Ride Home: ₹500');
  });

  it('generateStopSummaryText handles 1 person case formatting gracefully', () => {
    const mockStopResult: StopSplitResult = {
      totalBudgetInr: 2000,
      totalSpentInr: 1800,
      totalFoodReserveInr: 0,
      finalLeftoverInr: 200,
      stops: [],
      hasSpillover: false,
      executionTimeMs: 0.1,
    };

    const text = generateStopSummaryText(mockStopResult, 1, 'Peg');
    expect(text).toContain('(1 person)');
    expect(text).toContain('Total Budget: ₹2,000');
  });

  it('getPersonComponentSpend calculates correctly for itemized bills with alcohol and mocktails', () => {
    const itemizedResult: BillSplitResult = splitBillItemized({
      items: [
        {
          id: 'i1',
          name: 'Kingfisher Ultra Pint',
          priceInr: 300,
          quantity: 2,
          category: 'beer',
          assignedTo: ['Rohit'],
        },
        {
          id: 'i2',
          name: 'Paneer Chilli',
          priceInr: 350,
          quantity: 1,
          category: 'food',
          assignedTo: ['Rohit', 'Asha'],
        },
        {
          id: 'i3',
          name: 'Lemon Iced Tea',
          priceInr: 150,
          quantity: 1,
          category: 'mocktail',
          assignedTo: ['Asha'],
        },
      ],
      participants: ['Rohit', 'Asha'],
    });

    const rohit = itemizedResult.participants.find((p) => p.name === 'Rohit')!;
    const asha = itemizedResult.participants.find((p) => p.name === 'Asha')!;

    const rohitSpend = getPersonComponentSpend(rohit, itemizedResult);
    const ashaSpend = getPersonComponentSpend(asha, itemizedResult);

    expect(rohitSpend.alcoholBaseInr).toBe(600);
    expect(rohitSpend.foodBaseInr).toBe(175);
    expect(rohitSpend.taxInr).toBe(rohit.taxInr);

    expect(ashaSpend.alcoholBaseInr).toBe(0); // Non-drinker!
    expect(ashaSpend.foodBaseInr).toBe(325); // 175 paneer + 150 iced tea
    expect(ashaSpend.taxInr).toBe(asha.taxInr);
  });

  it('getPersonComponentSpend handles pure VAT or pure GST equal split fallbacks', () => {
    // Pure equal split with beer items, where VAT > 0 and GST = 0
    const equalResultVat: BillSplitResult = splitBillEqual({
      items: [{ name: 'Beer', priceInr: 2000, category: 'beer' }],
      participants: ['Dev'],
    });

    const devVat = equalResultVat.participants[0];
    const spendVat = getPersonComponentSpend(devVat, equalResultVat);
    expect(spendVat.alcoholBaseInr).toBe(2000);
    expect(spendVat.foodBaseInr).toBe(0);
    expect(spendVat.taxInr).toBe(devVat.taxInr);

    // Pure food GST equal split
    const equalResultGst: BillSplitResult = splitBillEqual({
      items: [{ name: 'Pasta', priceInr: 1000, category: 'food' }],
      participants: ['Dev'],
    });
    const devGst = equalResultGst.participants[0];
    const spendGst = getPersonComponentSpend(devGst, equalResultGst);
    expect(spendGst.foodBaseInr).toBe(1000);
    expect(spendGst.alcoholBaseInr).toBe(0);
    expect(spendGst.taxInr).toBe(devGst.taxInr);

    // Default zero-tax equal split
    const plainEqual: BillSplitResult = splitBillEqual({
      totalBillInr: 1500,
      participants: ['Dev'],
    });
    const devPlain = plainEqual.participants[0];
    const spendPlain = getPersonComponentSpend(devPlain, plainEqual);
    expect(spendPlain.foodBaseInr).toBe(devPlain.baseInr);
    expect(spendPlain.alcoholBaseInr).toBe(0);
  });
});
