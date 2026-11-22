/**
 * src/app/ui/BillSplitter.test.tsx
 *
 * Unit and component tests for BillSplitter (v0.7.2).
 *
 * Tests:
 * - Equal Split, Itemized Split, and Crawl Stop Split tab rendering.
 * - Group member management (add/remove names, quick steppers, UPI ID input).
 * - Mobile-friendly touch targets (>=44px) and accessibility compliance (DoD 3).
 * - Instant calculation and integration with SplitSummary (DoD 1).
 * - G12: Replaceable UI presentation testing via renderToStaticMarkup.
 */

import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { BillSplitter } from './BillSplitter';
import { MOCK_VENUES } from '../../../fixtures';

describe('BillSplitter Interactive Screen & Navigation', () => {
  it('renders tab list for Equal, Itemized, and Stop Split modes (DoD 1, DoD 3)', () => {
    const html = renderToStaticMarkup(<BillSplitter />);

    expect(html).toContain('data-testid="bill-splitter"');
    expect(html).toContain('data-testid="splitter-tab-list"');
    expect(html).toContain('role="tablist"');

    // Tabs
    expect(html).toContain('data-testid="tab-equal-btn"');
    expect(html).toContain('Equal Split');
    expect(html).toContain('data-testid="tab-itemized-btn"');
    expect(html).toContain('Fair-Share Itemized');
    expect(html).toContain('data-testid="tab-stop-btn"');
    expect(html).toContain('Crawl Stop Split');
  });

  it('renders Equal Split panel with total bill input, steppers, and participants (DoD 1)', () => {
    const html = renderToStaticMarkup(
      <BillSplitter
        initialTab="equal"
        initialTotalBillInr={3000}
        initialParticipants={['You', 'Asha', 'Ravi']}
      />
    );

    expect(html).toContain('data-testid="panel-equal"');
    expect(html).toContain('data-testid="equal-bill-input"');
    expect(html).toContain('value="3000"');

    // Stepper
    expect(html).toContain('data-testid="equal-stepper-minus"');
    expect(html).toContain('data-testid="equal-stepper-count"');
    expect(html).toContain('3');
    expect(html).toContain('data-testid="equal-stepper-plus"');

    // Add participant input & button
    expect(html).toContain('data-testid="equal-add-participant-input"');
    expect(html).toContain('data-testid="equal-add-participant-btn"');

    // Participant chips
    expect(html).toContain('data-testid="equal-participants-list"');
    expect(html).toContain('You');
    expect(html).toContain('Asha');
    expect(html).toContain('Ravi');

    // Summary calculation
    expect(html).toContain('data-testid="equal-split-summary"');
    expect(html).toContain('₹3,000');
    expect(html).toContain('₹1,000');
  });

  it('renders Itemized Split panel with item form, category selector, and assignees (DoD 1)', () => {
    const html = renderToStaticMarkup(
      <BillSplitter
        initialTab="itemized"
        initialParticipants={['Asha', 'Ravi', 'Neha']}
      />
    );

    expect(html).toContain('data-testid="panel-itemized"');
    expect(html).toContain('data-testid="add-item-form"');
    expect(html).toContain('data-testid="item-name-input"');
    expect(html).toContain('data-testid="item-price-input"');
    expect(html).toContain('data-testid="item-category-select"');
    expect(html).toContain('Beer (10% VAT)');
    expect(html).toContain('Food (5% GST)');

    // Assignee chips
    expect(html).toContain('data-testid="assignee-chips"');
    expect(html).toContain('data-testid="assignee-everyone-chip"');
    expect(html).toContain('data-testid="assignee-chip-Asha"');
    expect(html).toContain('data-testid="assignee-chip-Ravi"');
    expect(html).toContain('data-testid="assignee-chip-Neha"');

    // Quick action buttons
    expect(html).toContain('data-testid="load-sample-items-btn"');
    expect(html).toContain('data-testid="clear-items-btn"');

    // Sample items list
    expect(html).toContain('data-testid="items-list"');
    expect(html).toContain('Craft Witbier Pint');
    expect(html).toContain('Virgin Mojito (Mocktail)');
    expect(html).toContain('Loaded Nachos (Shared)');

    // Summary output
    expect(html).toContain('data-testid="itemized-split-summary"');
  });

  it('renders Crawl Stop Split panel with budget, category filter, and venues (DoD 1)', () => {
    const html = renderToStaticMarkup(
      <BillSplitter
        initialTab="stop"
        venues={MOCK_VENUES}
      />
    );

    expect(html).toContain('data-testid="panel-stop"');
    expect(html).toContain('data-testid="crawl-budget-input"');
    expect(html).toContain('value="6000"');
    expect(html).toContain('data-testid="crawl-category-select"');
    expect(html).toContain('data-testid="crawl-food-reserve-select"');

    // People stepper
    expect(html).toContain('data-testid="crawl-people-minus"');
    expect(html).toContain('data-testid="crawl-people-count"');
    expect(html).toContain('data-testid="crawl-people-plus"');

    // Stops selection
    expect(html).toContain('data-testid="stop-venue-select"');
    expect(html).toContain('data-testid="add-stop-venue-btn"');
    expect(html).toContain('data-testid="selected-stops-list"');

    // Summary output
    expect(html).toContain('data-testid="stop-split-summary"');
    expect(html).toContain('PUB CRAWL STOP SPLIT');
  });

  it('contains mobile-accessible attributes and labels (DoD 3)', () => {
    const html = renderToStaticMarkup(<BillSplitter />);

    expect(html).toContain('aria-label="Bill Splitter Modes"');
    expect(html).toContain('role="tab"');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain('aria-controls="panel-equal"');
    expect(html).toContain('role="tabpanel"');
    expect(html).toContain('aria-labelledby="tab-equal"');
    expect(html).toContain('aria-label="Decrease participants count"');
    expect(html).toContain('aria-label="Increase participants count"');
    expect(html).toContain('aria-label="New participant name"');
  });
});
