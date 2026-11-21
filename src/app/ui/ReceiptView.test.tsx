import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ReceiptView } from './ReceiptView';
import type { VenueBudgetPlan, ItemizedDrinkPlan } from '../../core/budget';
import type { ResolvedBudgetParameters } from '../../core/budgetPresets';
import type { Venue } from '../../core/types';

describe('ReceiptView component specifications & rendering', () => {
  const mockItem1: ItemizedDrinkPlan = {
    item: {},
    id: 'item_1',
    name: 'Craft Wheat Beer',
    category: 'beer',
    serving: '500ml pint',
    basePriceInr: 280,
    effectivePriceInr: 308,
    taxAmountInr: 28,
    taxType: 'vat',
    serviceChargeAmountInr: 0,
    isSignature: true,
    priceIncludesTax: false,
    isEstimated: false,
    unitUtility: 1.2,
    quantity: 2,
    lineBaseTotalInr: 560,
    lineTaxTotalInr: 56,
    lineServiceChargeTotalInr: 0,
    lineEffectiveTotalInr: 616,
    totalUtility: 2.4,
  };

  const mockItem2: ItemizedDrinkPlan = {
    item: {},
    id: 'item_2',
    name: 'Bombay Sapphire Tonic',
    category: 'cocktail',
    serving: 'glass',
    basePriceInr: 400,
    effectivePriceInr: 440,
    taxAmountInr: 40,
    taxType: 'vat',
    serviceChargeAmountInr: 0,
    isSignature: false,
    priceIncludesTax: false,
    isEstimated: false,
    unitUtility: 1.0,
    quantity: 1,
    lineBaseTotalInr: 400,
    lineTaxTotalInr: 40,
    lineServiceChargeTotalInr: 0,
    lineEffectiveTotalInr: 440,
    totalUtility: 1.0,
  };

  const mockPlan: VenueBudgetPlan = {
    venueId: 'v_woodside',
    venueName: 'Woodside Inn',
    venueType: 'pub',
    taxProfile: 'standalone',
    totalBudgetInr: 2000,
    foodReservePct: 0.2,
    foodReserveInr: 400,
    allocatedDrinkBudgetInr: 1600,
    drinksBaseTotalInr: 960,
    estimatedTaxInr: 96,
    estimatedVatInr: 96,
    estimatedGstInr: 0,
    serviceChargeInr: 0,
    totalSpentInr: 1056,
    leftoverInr: 544,
    totalLeftoverInr: 544,
    totalDrinkCount: 3,
    distinctDrinkCount: 2,
    totalUtility: 3.4,
    varietyBonus: 0.2,
    compositeScore: 4.6,
    items: [mockItem1, mockItem2],
    hasActiveHappyHour: true,
    activeHappyHours: [],
    distanceKm: 0.8,
    formattedDistance: '800m',
    justification: 'Optimal basket: 3 drinks across 2 varieties with ₹544 leftover.',
    isEstimated: false,
    executionTimeMs: 1.5,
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
    id: 'v_woodside',
    name: 'Woodside Inn',
    venue_type: 'pub',
    zone_id: 'bandra_west',
    status: 'verified',
    verified_at: '2026-11-18T12:00:00.000Z',
    source_count: 2,
  } as unknown as Venue;

  it('renders venue header, type, and verification provenance badge (DoD 4)', () => {
    const html = renderToStaticMarkup(
      <ReceiptView
        plan={mockPlan}
        resolvedBudget={mockResolvedBudget}
        venue={mockVenue}
      />
    );

    expect(html).toContain('data-testid="receipt-venue-name"');
    expect(html).toContain('Woodside Inn');
    expect(html).toContain('data-testid="receipt-happy-hour-badge"');
    expect(html).toContain('800m away');

    // Provenance badge (DoD 4)
    expect(html).toContain('data-testid="receipt-verification-badge"');
    expect(html).toContain('Verified');
    expect(html).toContain('Nov 2026');
  });

  it('itemizes drink items, base price, taxes, and net total accurately (DoD 2)', () => {
    const html = renderToStaticMarkup(
      <ReceiptView
        plan={mockPlan}
        resolvedBudget={mockResolvedBudget}
        venue={mockVenue}
      />
    );

    // Itemized items
    expect(html).toContain('data-testid="receipt-item-item_1"');
    expect(html).toContain('Craft Wheat Beer');
    expect(html).toContain('2x');
    expect(html).toContain('₹616');
    expect(html).toContain('@₹280 base');

    expect(html).toContain('data-testid="receipt-item-item_2"');
    expect(html).toContain('Bombay Sapphire Tonic');

    // Financial breakdown
    expect(html).toContain('data-testid="receipt-base-total"');
    expect(html).toContain('₹960');
    expect(html).toContain('data-testid="receipt-vat-total"');
    expect(html).toContain('+₹96');
    expect(html).toContain('data-testid="receipt-food-reserve"');
    expect(html).toContain('₹400');

    // Total spent (drinks: 1056 + food: 400 = 1456)
    expect(html).toContain('data-testid="receipt-net-total"');
    expect(html).toContain('₹1,456');

    // Leftover (2000 - 1456 = 544)
    expect(html).toContain('data-testid="receipt-leftover-value"');
    expect(html).toContain('₹544');

    // Per person tally
    expect(html).toContain('data-testid="receipt-per-person-tally"');
    expect(html).toContain('Approx. ₹728 / person');
  });

  it('renders copy plan button with accessible attributes (DoD 3)', () => {
    const html = renderToStaticMarkup(
      <ReceiptView
        plan={mockPlan}
        resolvedBudget={mockResolvedBudget}
        venue={mockVenue}
      />
    );

    expect(html).toContain('data-testid="copy-plan-button"');
    expect(html).toContain('aria-label="Copy budget plan as plain text"');
    expect(html).toContain('Copy Plan');
  });

  it('renders clean fallback state when plan is null', () => {
    const html = renderToStaticMarkup(
      <ReceiptView
        plan={null}
        resolvedBudget={mockResolvedBudget}
        venue={null}
      />
    );

    expect(html).toContain('No Plan Generated');
    expect(html).not.toContain('data-testid="copy-plan-button"');
  });
});

describe('ReceiptView CSS styling specifications', () => {
  const css = fs.readFileSync('src/app/ui/ReceiptView.module.css', 'utf-8');

  it('configures dashed borders and paper receipt dividers', () => {
    expect(css).toContain('dashed');
    expect(css).toContain('border-bottom: 1px dashed');
  });

  it('enforces touch target standards of at least 44px on action buttons', () => {
    expect(css).toContain('min-height: var(--touch-min, 44px);');
  });

  it('uses design system tokens and zero Tailwind CSS', () => {
    expect(css).toContain('var(--app-surface');
    expect(css).toContain('var(--acid');
    expect(css).not.toContain('@tailwind');
    expect(css).not.toContain('@apply');
  });
});
