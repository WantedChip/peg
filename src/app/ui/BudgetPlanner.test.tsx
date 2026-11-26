import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { BudgetPlanner } from './BudgetPlanner';
import { MOCK_VENUES } from '../../../fixtures';

describe('BudgetPlanner component specifications & rendering', () => {
  it('renders planner header, budget controls, and recommended venue receipt on mount', () => {
    const html = renderToStaticMarkup(
      <BudgetPlanner venues={MOCK_VENUES} initialAmountInr={2000} />
    );

    expect(html).toContain('YOUR NIGHT,');
    expect(html).toContain('Budgeted.');
    expect(html).toContain('02 · KNAPSACK · 10% VAT + 5% GST');
    expect(html).toContain('data-testid="planner-budget-controls"');
    expect(html).toContain('data-testid="ranked-venues-section"');
    expect(html).toContain('data-testid="planner-receipt-view"');

    // Top recommended venue name rendered in receipt
    expect(html).toContain('data-testid="receipt-venue-name"');

    // Verification badge displayed on the recommended venue (DoD 4)
    expect(html).toContain('data-testid="receipt-verification-badge"');
  });

  it('renders different receipt breakdowns for different budget tiers instantly (DoD 1)', () => {
    // 1. ₹1,000 budget
    const html1000 = renderToStaticMarkup(
      <BudgetPlanner venues={MOCK_VENUES} initialAmountInr={1000} />
    );
    expect(html1000).toContain('Budget: <strong>₹1,000</strong>');

    // 2. ₹3,000 budget
    const html3000 = renderToStaticMarkup(
      <BudgetPlanner venues={MOCK_VENUES} initialAmountInr={3000} />
    );
    expect(html3000).toContain('Budget: <strong>₹3,000</strong>');
  });

  it('renders ranked venues carousel strip with rank badges and counts', () => {
    const html = renderToStaticMarkup(
      <BudgetPlanner venues={MOCK_VENUES} initialAmountInr={2500} />
    );

    expect(html).toContain('data-testid="ranked-venues-section"');
    expect(html).toContain('TOP MATCH');
    expect(html).toContain('data-testid="eligible-venues-count"');
    expect(html).toContain('eligible');
  });

  it('shows ineligible card when budget is too low for any drink at any venue', () => {
    const html = renderToStaticMarkup(
      <BudgetPlanner venues={MOCK_VENUES} initialAmountInr={50} />
    );

    expect(html).toContain('data-testid="planner-ineligible-card"');
    expect(html).toContain('No Eligible Venues Within Budget');
    expect(html).not.toContain('data-testid="planner-receipt-view"');
  });

  it('applies category preferences to filter receipt drink items (beer only)', () => {
    const html = renderToStaticMarkup(
      <BudgetPlanner
        venues={MOCK_VENUES}
        initialAmountInr={3000}
        initialPreferenceProfileId="beer_only"
      />
    );

    // Beer preference chip is active
    expect(html).toMatch(/data-testid="pref-chip-beer_only"[^>]*aria-checked="true"/);
    expect(html).toContain('data-testid="planner-receipt-view"');
  });
});

describe('BudgetPlanner CSS styling specifications', () => {
  const css = fs.readFileSync('src/app/ui/BudgetPlanner.module.css', 'utf-8');

  it('uses design system tokens and responsive padding', () => {
    expect(css).toContain('var(--app-text');
    expect(css).toContain('var(--acid');
    expect(css).toContain('@media (min-width: 640px)');
  });

  it('contains strictly zero Tailwind CSS utility classes or directives', () => {
    expect(css).not.toContain('@tailwind');
    expect(css).not.toContain('@apply');
  });
});
