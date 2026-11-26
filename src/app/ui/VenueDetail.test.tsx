import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { VenueDetail } from './VenueDetail';
import { MOCK_VENUES } from '../../../fixtures';

describe('VenueDetail modal component specifications & rendering', () => {
  const sampleVenue = MOCK_VENUES[0]; // Taproom with beer, whisky, cocktail, food, happy hour, website, instagram

  it('renders nothing when isOpen is false or venue is null', () => {
    const onClose = vi.fn();
    const htmlClosed = renderToStaticMarkup(
      <VenueDetail venue={sampleVenue} isOpen={false} onClose={onClose} />
    );
    expect(htmlClosed).toBe('');

    const htmlNull = renderToStaticMarkup(
      <VenueDetail venue={null} isOpen={true} onClose={onClose} />
    );
    expect(htmlNull).toBe('');
  });

  it('renders accessible dialog container and close button with touch target attributes', () => {
    const onClose = vi.fn();
    const html = renderToStaticMarkup(
      <VenueDetail venue={sampleVenue} isOpen={true} onClose={onClose} />
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('data-testid="venue-detail-dialog"');
    expect(html).toContain('data-testid="venue-detail-close-btn"');
    expect(html).toContain('aria-label="Close venue details"');
    expect(html).toContain(sampleVenue.name);
  });

  it('prominently displays the soft indicative price disclaimer banner', () => {
    const onClose = vi.fn();
    const html = renderToStaticMarkup(
      <VenueDetail venue={sampleVenue} isOpen={true} onClose={onClose} />
    );

    expect(html).toContain('data-testid="venue-price-disclaimer"');
    expect(html).toContain('Prices are indicative and may vary by venue.');
    expect(html).toContain(
      'Timings and dry days can change. Please confirm with the venue. Drink responsibly; never drink and drive.'
    );
    expect(html).toContain(
      'Indicative prices from public sources. Confirm with venue before ordering.'
    );
  });

  it('displays itemized drink price table categorized by beer, cocktails, spirits, wine, and food', () => {
    const onClose = vi.fn();
    const html = renderToStaticMarkup(
      <VenueDetail venue={sampleVenue} isOpen={true} onClose={onClose} />
    );

    // Menu section container
    expect(html).toContain('data-testid="venue-menu-section"');

    // Categorized groups and tables
    expect(html).toContain('data-testid="category-group-beer"');
    expect(html).toContain('data-testid="price-table-beer"');
    expect(html).toContain('Beers &amp; Ciders');
    expect(html).toContain('Mock Bandra Blonde Ale Pint');
    expect(html).toContain('₹350');
    expect(html).toContain('Signature');

    // Spirits table (whisky)
    expect(html).toContain('data-testid="category-group-spirits"');
    expect(html).toContain('data-testid="price-table-spirits"');
    expect(html).toContain('Mock Single Malt 12YO Peg');
    expect(html).toContain('₹550');

    // Cocktails table
    expect(html).toContain('data-testid="category-group-cocktail"');
    expect(html).toContain('data-testid="price-table-cocktail"');
    expect(html).toContain('Mock Smoked Kokum Highball');
    expect(html).toContain('₹450');

    // Food table
    expect(html).toContain('data-testid="category-group-food"');
    expect(html).toContain('Mock Truffle Fries');
    expect(html).toContain('₹250');
  });

  it('renders happy hour cards and active alert card when inside happy hour window', () => {
    const onClose = vi.fn();

    // Monday 17:30 IST (dow 0, minutes 1050) -> Inside Mon-Fri 16:00-20:00 happy hour
    const activeHhTime = { dow: 0, minutes: 1050 };

    const htmlActive = renderToStaticMarkup(
      <VenueDetail
        venue={sampleVenue}
        isOpen={true}
        onClose={onClose}
        referenceDate={activeHhTime as unknown as Date}
      />
    );

    expect(htmlActive).toContain('data-testid="venue-happy-hour-section"');
    expect(htmlActive).toContain('data-testid="happy-hour-active-alert"');
    expect(htmlActive).toContain('Happy Hour Active');
    expect(htmlActive).toContain('<svg');
    expect(htmlActive).toContain('data-testid="venue-happy-hour-card"');
    expect(htmlActive).toContain('Buy 1 Get 1 on all craft draft beers Mon-Fri 16:00-20:00');
  });

  it('renders action links with Open in Google Maps, website, Instagram, and Report a correction', () => {
    const onClose = vi.fn();
    const onReportCorrection = vi.fn();
    const html = renderToStaticMarkup(
      <VenueDetail
        venue={sampleVenue}
        isOpen={true}
        onClose={onClose}
        onReportCorrection={onReportCorrection}
      />
    );

    expect(html).toContain('data-testid="venue-detail-actions"');

    // Google Maps link with valid search deep-link protocol (DoD)
    expect(html).toContain('data-testid="venue-google-maps-link"');
    expect(html).toContain('https://www.google.com/maps/search/?api=1&amp;query=');
    expect(html).toContain('Open in Google Maps');

    // Website link
    expect(html).toContain('data-testid="venue-website-link"');
    expect(html).toContain(sampleVenue.website);

    // Instagram link
    expect(html).toContain('data-testid="venue-instagram-link"');
    expect(html).toContain(sampleVenue.instagram);

    // Report a correction action button (Step 4)
    expect(html).toContain('data-testid="venue-report-correction-btn"');
    expect(html).toContain('Report a correction');
  });

  it('renders verification badge and provenance agreement in venue header and price table', () => {
    const onClose = vi.fn();
    const html = renderToStaticMarkup(
      <VenueDetail venue={sampleVenue} isOpen={true} onClose={onClose} />
    );

    expect(html).toContain('data-testid="venue-detail-verification-badge"');
    expect(html).toContain('data-testid="price-table-verification-badge"');
    expect(html).toContain('data-testid="price-table-agreement-status"');
    expect(html).toContain('Agreement: 2 sources agree');
  });

  it('indicates closed status due to dry day on active dry day', () => {
    const onClose = vi.fn();
    const dryDayDate = new Date('2026-01-26T09:30:00.000Z');
    const html = renderToStaticMarkup(
      <VenueDetail venue={sampleVenue} isOpen={true} onClose={onClose} referenceDate={dryDayDate} />
    );

    expect(html).toContain('data-testid="venue-detail-timing"');
    expect(html).toContain('Dry day: licensed venues closed');
  });
});
