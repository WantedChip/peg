/**
 * src/app/ui/SplitSummary.test.tsx
 *
 * Unit and component tests for SplitSummary (v0.7.2).
 *
 * Tests:
 * - Equal, itemized, and stop-split summary rendering.
 * - Comparative breakdown visualization (food vs alcohol vs tax vs service charge).
 * - Non-drinker protection badge (0% alcohol VAT).
 * - Largest remainder tie-break badge (+₹1 remainder).
 * - UPI payment deep links.
 * - WhatsApp-friendly clipboard text generation with Indian Rupee formatting.
 * - G12: Replaceable UI presentation testing via renderToStaticMarkup.
 */

import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SplitSummary } from './SplitSummary';
import {
  generateStopSummaryText,
  getPersonComponentSpend,
} from './splitFormatters';
import {
  splitBillEqual,
  splitBillItemized,
  type BillSplitResult,
} from '../../core/billSplit';
import type { StopSplitResult } from '../../core/stopSplit';

describe('SplitSummary Component & Breakdown Visualization', () => {
  const mockEqualResult: BillSplitResult = splitBillEqual({
    totalBillInr: 2401,
    participants: ['Asha', 'Ravi', 'Neha'],
    payeeUpiId: 'organizer@upi',
  });

  const mockItemizedResult: BillSplitResult = splitBillItemized({
    items: [
      {
        id: '1',
        name: 'Craft Beer',
        priceInr: 500,
        quantity: 2,
        category: 'beer',
        assignedTo: ['Ravi'],
      },
      {
        id: '2',
        name: 'Virgin Mojito',
        priceInr: 250,
        quantity: 1,
        category: 'mocktail',
        assignedTo: ['Asha'],
      },
      {
        id: '3',
        name: 'Loaded Nachos',
        priceInr: 400,
        quantity: 1,
        category: 'food',
        assignedTo: ['*'],
        isShared: true,
      },
    ],
    participants: ['Asha', 'Ravi'],
    payeeUpiId: 'organizer@upi',
  });

  it('renders grand total, balance badge, and participants in equal split mode (DoD 1)', () => {
    const html = renderToStaticMarkup(<SplitSummary result={mockEqualResult} />);

    expect(html).toContain('data-testid="split-summary"');
    expect(html).toContain('data-testid="grand-total"');
    expect(html).toContain('₹2,401');
    expect(html).toContain('3 people');
    expect(html).toContain('✓ 100% Matched · ₹0 Discrepancy');
    expect(html).toContain('Equal Split');

    // Participants
    expect(html).toContain('Asha');
    expect(html).toContain('Ravi');
    expect(html).toContain('Neha');
  });

  it('displays the +₹1 remainder badge for participants awarded tie-break units (DoD 1)', () => {
    const html = renderToStaticMarkup(<SplitSummary result={mockEqualResult} />);

    // 2401 / 3 = 800.333... so 1 person gets +₹1 remainder
    expect(html).toContain('+₹1 remainder');
  });

  it('renders comparative spend breakdown chart with stacked bar segments (DoD 1, DoD 3)', () => {
    const html = renderToStaticMarkup(<SplitSummary result={mockItemizedResult} />);

    expect(html).toContain('data-testid="chart-section"');
    expect(html).toContain('Comparative Spend Breakdown');
    expect(html).toContain('Food / Non-Alc');
    expect(html).toContain('Alcohol');
    expect(html).toContain('Taxes');

    // Participant rows
    expect(html).toContain('data-testid="participant-row-0"');
    expect(html).toContain('data-testid="participant-row-1"');
  });

  it('displays Non-Drinker (₹0 VAT) badge when a participant has zero alcohol VAT (DoD 1)', () => {
    const html = renderToStaticMarkup(<SplitSummary result={mockItemizedResult} />);

    // Asha had Virgin Mojito and Nachos (no alcohol), while Ravi had Craft Beer
    expect(html).toContain('Non-Drinker (₹0 VAT)');
  });

  it('renders 1-tap UPI payment deep link when payee UPI ID is provided (Roadmap §10.4)', () => {
    const html = renderToStaticMarkup(
      <SplitSummary result={mockItemizedResult} payeeUpiId="organizer@upi" />
    );

    expect(html).toContain('data-testid="upi-link-0"');
    expect(html).toContain('upi://pay?');
    expect(html).toContain('pa=organizer%40upi');
    expect(html).toContain('Pay');
    expect(html).toContain('via UPI');
  });

  it('renders "Copy Breakdown" button with accessible aria attributes (DoD 2)', () => {
    const html = renderToStaticMarkup(<SplitSummary result={mockEqualResult} />);

    expect(html).toContain('data-testid="copy-breakdown-btn"');
    expect(html).toContain('Copy bill split breakdown to clipboard');
    expect(html).toContain('Copy Breakdown');
  });

  it('renders stop split mode summary with per-stop allocations and retained buffer (DoD 1)', () => {
    const mockStopResult: StopSplitResult = {
      totalBudgetInr: 6000,
      totalSpentInr: 5120,
      totalFoodReserveInr: 0,
      finalLeftoverInr: 880,
      stops: [
        {
          stopIndex: 0,
          venueId: 'v1',
          venueName: 'Toit Brewery',
          weight: 350,
          medianPriceInr: 350,
          initialAllocationInr: 3000,
          allocatedBudgetInr: 3000,
          spilloverInInr: 0,
          availableBudgetInr: 3000,
          effectiveBudgetInr: 3000,
          spentInr: 2800,
          leftoverInr: 200,
          foodReserveInr: 0,
          isManualOverride: false,
          plan: null,
        },
        {
          stopIndex: 1,
          venueId: 'v2',
          venueName: 'Doolally Taproom',
          weight: 350,
          medianPriceInr: 350,
          initialAllocationInr: 3000,
          allocatedBudgetInr: 3000,
          spilloverInInr: 200,
          availableBudgetInr: 3200,
          effectiveBudgetInr: 3200,
          spentInr: 2320,
          leftoverInr: 880,
          foodReserveInr: 0,
          isManualOverride: false,
          plan: null,
        },
      ],
      hasSpillover: true,
      executionTimeMs: 1.2,
    };

    const html = renderToStaticMarkup(
      <SplitSummary stopResult={mockStopResult} peopleCount={3} />
    );

    expect(html).toContain('data-testid="mode-badge"');
    expect(html).toContain('PUB CRAWL STOP SPLIT');
    expect(html).toContain('₹6,000');
    expect(html).toContain('3 people · 2 stops');
    expect(html).toContain('Toit Brewery');
    expect(html).toContain('Doolally Taproom');
    expect(html).toContain('data-testid="ride-home-card"');
    expect(html).toContain('₹880');
    expect(html).toContain('+₹200 spillover');
  });

  it('renders empty message gracefully when result has no participants', () => {
    const emptyResult: BillSplitResult = {
      mode: 'equal',
      totalBillInr: 0,
      baseTotalInr: 0,
      taxTotalInr: 0,
      vatTotalInr: 0,
      gstTotalInr: 0,
      serviceChargeTotalInr: 0,
      participants: [],
      summaryText: '',
      isBalanced: true,
    };

    const html = renderToStaticMarkup(<SplitSummary result={emptyResult} />);
    expect(html).toContain('No participants or items added to bill split yet');
  });

  it('generateStopSummaryText produces clean formatted text with Indian Rupee formatting (DoD 2)', () => {
    const mockStopResult: StopSplitResult = {
      totalBudgetInr: 5000,
      totalSpentInr: 4200,
      totalFoodReserveInr: 0,
      finalLeftoverInr: 800,
      stops: [
        {
          stopIndex: 0,
          venueId: 'v1',
          venueName: 'Woodside Inn',
          weight: 400,
          medianPriceInr: 400,
          initialAllocationInr: 5000,
          allocatedBudgetInr: 5000,
          spilloverInInr: 0,
          availableBudgetInr: 5000,
          effectiveBudgetInr: 5000,
          spentInr: 4200,
          leftoverInr: 800,
          foodReserveInr: 0,
          isManualOverride: false,
          plan: null,
        },
      ],
      hasSpillover: false,
      executionTimeMs: 0.5,
    };

    const text = generateStopSummaryText(mockStopResult, 2, 'Peg');
    expect(text).toContain('Peg Pub Crawl Budget Plan');
    expect(text).toContain('Total Budget: ₹5,000 (2 people)');
    expect(text).toContain('Retained for Ride Home: ₹800');
  });

  it('getPersonComponentSpend calculates food vs alcohol vs tax spend correctly', () => {
    const person = mockItemizedResult.participants[0]; // Asha
    const spend = getPersonComponentSpend(person, mockItemizedResult);

    expect(spend.foodBaseInr).toBeGreaterThan(0);
    expect(spend.alcoholBaseInr).toBe(0); // Asha had only mocktail & nachos
    expect(spend.taxInr).toBe(person.taxInr);
  });
});
