import fs from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { BudgetControls } from './BudgetControls';

describe('BudgetControls component specifications & rendering', () => {
  const defaultProps = {
    amountInr: 2000,
    onAmountChange: vi.fn(),
    mode: 'total' as const,
    onModeChange: vi.fn(),
    people: 2,
    onPeopleChange: vi.fn(),
    foodReservePct: 0,
    onFoodReserveChange: vi.fn(),
    serviceChargePercent: 0,
    onServiceChargeChange: vi.fn(),
    selectedPresetId: 'tier_2000' as const,
    onPresetSelect: vi.fn(),
    preferenceProfileId: 'all',
    onPreferenceProfileChange: vi.fn(),
    includeOpeningSoon: true,
    onIncludeOpeningSoonChange: vi.fn(),
  };

  it('renders all budget preset chips with labels, titles, and active state', () => {
    const html = renderToStaticMarkup(<BudgetControls {...defaultProps} />);

    expect(html).toContain('data-testid="preset-chip-tier_1000"');
    expect(html).toContain('data-testid="preset-chip-tier_2000"');
    expect(html).toContain('data-testid="preset-chip-tier_3000"');
    expect(html).toContain('data-testid="preset-chip-custom"');

    expect(html).toContain('₹1,000');
    expect(html).toContain('Pocket Friendly');
    expect(html).toContain('₹2,000');
    expect(html).toContain('Regular Night Out');
    expect(html).toContain('₹3,000');
    expect(html).toContain('Party &amp; Celebration');

    // Active tier (tier_2000) has aria-checked="true"
    expect(html).toMatch(/data-testid="preset-chip-tier_2000"[^>]*aria-checked="true"/);
  });

  it('renders mode switcher tabs with appropriate selection states', () => {
    const htmlTotal = renderToStaticMarkup(
      <BudgetControls {...defaultProps} mode="total" />
    );
    expect(htmlTotal).toContain('data-testid="mode-total-btn"');
    expect(htmlTotal).toContain('data-testid="mode-per-person-btn"');
    expect(htmlTotal).toMatch(/data-testid="mode-total-btn"[^>]*aria-selected="true"/);
    expect(htmlTotal).toMatch(/data-testid="mode-per-person-btn"[^>]*aria-selected="false"/);

    const htmlPerPerson = renderToStaticMarkup(
      <BudgetControls {...defaultProps} mode="perPerson" />
    );
    expect(htmlPerPerson).toMatch(/data-testid="mode-per-person-btn"[^>]*aria-selected="true"/);
    expect(htmlPerPerson).toMatch(/data-testid="mode-total-btn"[^>]*aria-selected="false"/);
  });

  it('renders group stepper and disables decrement button when people is 1', () => {
    const htmlTwo = renderToStaticMarkup(
      <BudgetControls {...defaultProps} people={2} />
    );
    expect(htmlTwo).toContain('data-testid="group-stepper"');
    expect(htmlTwo).toContain('2 people');
    expect(htmlTwo).not.toMatch(/data-testid="stepper-decrement-btn"[^>]*disabled=""/);

    const htmlOne = renderToStaticMarkup(
      <BudgetControls {...defaultProps} people={1} />
    );
    expect(htmlOne).toContain('1 person');
    expect(htmlOne).toMatch(/data-testid="stepper-decrement-btn"[^>]*disabled=""/);
  });

  it('renders range slider with accessible attributes and current amount display', () => {
    const html = renderToStaticMarkup(
      <BudgetControls {...defaultProps} amountInr={2500} mode="total" people={2} />
    );

    expect(html).toContain('data-testid="budget-slider"');
    expect(html).toContain('type="range"');
    expect(html).toContain('aria-label="Budget slider"');
    expect(html).toContain('value="2500"');
    expect(html).toContain('data-testid="budget-amount-display"');
    expect(html).toContain('₹2,500');
    expect(html).toContain('₹1,250 per person');
  });

  it('renders drink category preference chips with active selection', () => {
    const html = renderToStaticMarkup(
      <BudgetControls {...defaultProps} preferenceProfileId="beer_only" />
    );

    expect(html).toContain('data-testid="pref-chip-all"');
    expect(html).toContain('data-testid="pref-chip-beer_only"');
    expect(html).toContain('data-testid="pref-chip-cocktails_preferred"');
    expect(html).toContain('data-testid="pref-chip-no_whisky"');

    expect(html).toMatch(/data-testid="pref-chip-beer_only"[^>]*aria-checked="true"/);
    expect(html).toMatch(/data-testid="pref-chip-all"[^>]*aria-checked="false"/);
  });

  it('renders food reserve and service charge options', () => {
    const html = renderToStaticMarkup(
      <BudgetControls
        {...defaultProps}
        foodReservePct={0.2}
        serviceChargePercent={10}
      />
    );

    expect(html).toContain('data-testid="food-reserve-20"');
    expect(html).toMatch(/data-testid="food-reserve-20"[^>]*aria-checked="true"/);
    expect(html).toContain('data-testid="service-charge-10"');
    expect(html).toMatch(/data-testid="service-charge-10"[^>]*aria-checked="true"/);
  });

  it('renders opening soon toggle checkbox', () => {
    const html = renderToStaticMarkup(
      <BudgetControls {...defaultProps} includeOpeningSoon={true} />
    );

    expect(html).toContain('data-testid="opening-soon-toggle"');
    expect(html).toContain('checked=""');
  });
});

describe('BudgetControls CSS styling specifications', () => {
  const css = fs.readFileSync('src/app/ui/BudgetControls.module.css', 'utf-8');

  it('enforces touch target standards of at least 44px', () => {
    expect(css).toContain('min-height: var(--touch-min, 44px);');
  });

  it('uses design system tokens and zero Tailwind CSS', () => {
    expect(css).toContain('var(--app-surface');
    expect(css).toContain('var(--acid');
    expect(css).not.toContain('@tailwind');
    expect(css).not.toContain('@apply');
  });
});
