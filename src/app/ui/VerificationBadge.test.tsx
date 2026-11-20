import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { VerificationBadge } from './VerificationBadge';
import { formatVerificationDate } from './venueFormatters';

describe('VerificationBadge provenance indicator specifications & rendering', () => {
  it('formats ISO timestamps to "Mon YYYY" correctly', () => {
    expect(formatVerificationDate('2026-11-20T12:00:00.000Z')).toBe('Nov 2026');
    expect(formatVerificationDate('2026-01-15T00:00:00.000Z')).toBe('Jan 2026');
    expect(formatVerificationDate(null)).toBeNull();
    expect(formatVerificationDate('invalid-date')).toBeNull();
  });

  it('renders verified badge with status, source count, and verification date', () => {
    const html = renderToStaticMarkup(
      <VerificationBadge
        status="verified"
        verifiedAt="2026-11-20T12:00:00.000Z"
        sourceCount={2}
      />
    );

    expect(html).toContain('data-testid="verification-badge"');
    expect(html).toContain('data-status="verified"');
    expect(html).toContain('Verified • 2 sources • Nov 2026');
    expect(html).toContain('<svg');
  });

  it('handles singular source count formatting (1 source)', () => {
    const html = renderToStaticMarkup(
      <VerificationBadge
        status="verified"
        verifiedAt="2026-11-20T12:00:00.000Z"
        sourceCount={1}
      />
    );

    expect(html).toContain('Verified • 1 source • Nov 2026');
  });

  it('renders in compact mode omitting source count', () => {
    const html = renderToStaticMarkup(
      <VerificationBadge
        status="verified"
        verifiedAt="2026-11-20T12:00:00.000Z"
        sourceCount={2}
        compact
      />
    );

    expect(html).toContain('Verified • Nov 2026');
  });

  it('renders unverified and stale status states cleanly', () => {
    // 1. Unverified
    const htmlUnverified = renderToStaticMarkup(
      <VerificationBadge status="unverified" />
    );
    expect(htmlUnverified).toContain('Unverified');
    expect(htmlUnverified).toContain('data-status="unverified"');

    // 2. Stale
    const htmlStale = renderToStaticMarkup(
      <VerificationBadge status="stale" verifiedAt="2025-05-10T00:00:00.000Z" />
    );
    expect(htmlStale).toContain('Stale • May 2025');
    expect(htmlStale).toContain('data-status="stale"');
  });
});
