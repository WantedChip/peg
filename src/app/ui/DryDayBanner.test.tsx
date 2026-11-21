import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DryDayBanner } from './DryDayBanner';
import type { DryDayItem, DryDayScope } from '../../core/types';

describe('DryDayBanner warning bar specifications & rendering', () => {
  it('renders attention-grabbing amber warning bar on active dry day', () => {
    // 2026-01-26 is Republic Day in Maharashtra
    const republicDay = new Date('2026-01-26T06:30:00.000Z'); // 12:00 PM IST
    const html = renderToStaticMarkup(
      <DryDayBanner now={republicDay} />
    );

    // 1. Container and semantics
    expect(html).toContain('data-testid="dry-day-banner"');
    expect(html).toContain('data-banner-type="active"');
    expect(html).toContain('role="alert"');
    expect(html).toContain('aria-live="polite"');

    // 2. Badge & headline
    expect(html).toContain('data-testid="dry-day-badge"');
    expect(html).toContain('Dry Day in Effect');
    expect(html).toContain('data-testid="dry-day-headline"');
    expect(html).toContain('Dry Day in Effect — Licensed Venues Closed');

    // 3. Message body
    expect(html).toContain('data-testid="dry-day-message"');
    expect(html).toContain('prohibited from serving alcohol');

    // 4. Regulatory note & source link
    expect(html).toContain('data-testid="dry-day-note"');
    expect(html).toContain('Republic Day (National Holiday)');
    expect(html).toContain('data-testid="dry-day-source-link"');
    expect(html).toContain('Official Notification');
    expect(html).toContain('href="https://state.example.gov/dry-days"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');

    // 5. Dismiss button
    expect(html).toContain('data-testid="dry-day-dismiss-btn"');
    expect(html).toContain('aria-label="Dismiss dry day alert"');
  });

  it('renders advance warning amber bar on imminent dry day (tomorrow)', () => {
    // Jan 25, 2026 (day before Republic Day)
    const dayBefore = new Date('2026-01-25T06:30:00.000Z');
    const html = renderToStaticMarkup(
      <DryDayBanner now={dayBefore} />
    );

    expect(html).toContain('data-testid="dry-day-banner"');
    expect(html).toContain('data-banner-type="imminent"');
    expect(html).toContain('Upcoming Dry Day');
    expect(html).toContain('Upcoming Dry Day: Tomorrow');
    expect(html).toContain('Tomorrow is a scheduled dry day');
    expect(html).toContain('Plan your crawl accordingly!');
  });

  it('renders nothing on regular non-dry days', () => {
    // March 15, 2026 (no scheduled dry day)
    const normalDay = new Date('2026-03-15T06:30:00.000Z');
    const html = renderToStaticMarkup(
      <DryDayBanner now={normalDay} />
    );

    expect(html).toBe('');
    expect(html).not.toContain('data-testid="dry-day-banner"');
  });

  it('respects dismissible={false} and omits dismiss button', () => {
    const republicDay = new Date('2026-01-26T06:30:00.000Z');
    const html = renderToStaticMarkup(
      <DryDayBanner now={republicDay} dismissible={false} />
    );

    expect(html).toContain('data-testid="dry-day-banner"');
    expect(html).not.toContain('data-testid="dry-day-dismiss-btn"');
  });

  it('renders custom dry days list with regulatory note and source URL', () => {
    const customDays: DryDayItem[] = [
      {
        date: '2026-04-14',
        scope: 'maharashtra',
        note: 'Ambedkar Jayanti (State Notification)',
        sourceUrl: 'https://excise.maharashtra.gov.in/orders/2026',
      },
    ];

    const html = renderToStaticMarkup(
      <DryDayBanner now="2026-04-14" dryDays={customDays} />
    );

    expect(html).toContain('data-banner-type="active"');
    expect(html).toContain('Ambedkar Jayanti (State Notification)');
    expect(html).toContain('href="https://excise.maharashtra.gov.in/orders/2026"');
  });

  it('handles dry day without note or source link cleanly without rendering empty row', () => {
    const minimalDays: DryDayItem[] = [
      {
        date: '2026-07-01',
        scope: 'mumbai',
        note: null,
        sourceUrl: null,
      },
    ];

    const html = renderToStaticMarkup(
      <DryDayBanner now="2026-07-01" dryDays={minimalDays} />
    );

    expect(html).toContain('data-banner-type="active"');
    expect(html).not.toContain('data-testid="dry-day-meta-row"');
    expect(html).not.toContain('data-testid="dry-day-source-link"');
    expect(html).not.toContain('data-testid="dry-day-note"');
  });

  it('honors scope filtering', () => {
    const scopedDays: DryDayItem[] = [
      {
        date: '2026-09-01',
        scope: 'mumbai',
        note: 'Local civic dry day',
        sourceUrl: null,
      },
    ];

    // Matches 'mumbai'
    const htmlMumbai = renderToStaticMarkup(
      <DryDayBanner now="2026-09-01" dryDays={scopedDays} scope="mumbai" />
    );
    expect(htmlMumbai).toContain('data-banner-type="active"');

    // Does not match when scope is different and not maharashtra
    const htmlOther = renderToStaticMarkup(
      <DryDayBanner now="2026-09-01" dryDays={scopedDays} scope={'pune' as unknown as DryDayScope} />
    );
    expect(htmlOther).toBe('');
  });
});
