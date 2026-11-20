import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  Skeleton,
  VenueCardSkeleton,
  ChipSkeleton,
  VenueListSkeleton,
  MapSkeletonOverlay,
} from './Skeleton';

describe('Skeleton primitive component specifications', () => {
  it('renders default rect variant with pulse animation and aria-hidden', () => {
    const html = renderToStaticMarkup(<Skeleton />);
    expect(html).toContain('data-testid="skeleton"');
    expect(html).toContain('data-variant="rect"');
    expect(html).toContain('aria-hidden="true"');
  });

  it('supports variants: text, rect, circle, and pill', () => {
    const textHtml = renderToStaticMarkup(<Skeleton variant="text" />);
    expect(textHtml).toContain('data-variant="text"');

    const circleHtml = renderToStaticMarkup(<Skeleton variant="circle" />);
    expect(circleHtml).toContain('data-variant="circle"');

    const pillHtml = renderToStaticMarkup(<Skeleton variant="pill" />);
    expect(pillHtml).toContain('data-variant="pill"');
  });

  it('applies custom dimensions and inline styles cleanly', () => {
    const html = renderToStaticMarkup(
      <Skeleton width={120} height={24} borderRadius={8} className="custom-skeleton" />
    );
    expect(html).toContain('width:120px');
    expect(html).toContain('height:24px');
    expect(html).toContain('border-radius:8px');
    expect(html).toContain('custom-skeleton');
  });

  it('exposes accessible status announcement when aria-label is supplied', () => {
    const html = renderToStaticMarkup(
      <Skeleton aria-label="Loading pricing breakdown" />
    );
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-label="Loading pricing breakdown"');
    expect(html).not.toContain('aria-hidden="true"');
  });
});

describe('VenueCardSkeleton layout specifications (Zero CLS)', () => {
  it('renders complete placeholder card matching VenueCard geometry', () => {
    const html = renderToStaticMarkup(<VenueCardSkeleton />);

    expect(html).toContain('data-testid="venue-card-skeleton"');
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-label="Loading venue details"');

    // Title and timing badge placeholders
    expect(html).toContain('data-testid="skeleton-title"');
    expect(html).toContain('data-testid="skeleton-timing-badge"');

    // Metadata placeholders
    expect(html).toContain('data-testid="skeleton-zone-tag"');
    expect(html).toContain('data-testid="skeleton-type-tag"');
    expect(html).toContain('data-testid="skeleton-price-band"');

    // Highlights row placeholders
    expect(html).toContain('data-testid="skeleton-hh-badge"');
    expect(html).toContain('data-testid="skeleton-verification"');
  });

  it('accepts custom className and data-testid overrides', () => {
    const html = renderToStaticMarkup(
      <VenueCardSkeleton className="custom-card-skel" data-testid="custom-venue-skel" />
    );
    expect(html).toContain('custom-card-skel');
    expect(html).toContain('data-testid="custom-venue-skel"');
  });
});

describe('ChipSkeleton specifications', () => {
  it('renders category filter chip pill placeholder with 80px default width', () => {
    const html = renderToStaticMarkup(<ChipSkeleton />);
    expect(html).toContain('data-testid="chip-skeleton"');
    expect(html).toContain('width:80px');
    expect(html).toContain('role="status"');
  });

  it('supports custom width overrides for varied chip lengths', () => {
    const html = renderToStaticMarkup(<ChipSkeleton width={110} data-testid="chip-custom" />);
    expect(html).toContain('width:110px');
    expect(html).toContain('data-testid="chip-custom"');
  });
});

describe('VenueListSkeleton feed specifications', () => {
  it('renders search input, filter chips row, and 4 default venue card skeletons', () => {
    const html = renderToStaticMarkup(<VenueListSkeleton />);

    expect(html).toContain('data-testid="venue-list-skeleton"');
    expect(html).toContain('data-testid="skeleton-search-bar"');
    expect(html).toContain('data-testid="skeleton-chips-row"');
    expect(html).toContain('data-testid="skeleton-cards-list"');
    expect(html).toContain('aria-busy="true"');

    // 4 default card skeletons
    expect(html).toContain('data-testid="venue-card-skeleton-0"');
    expect(html).toContain('data-testid="venue-card-skeleton-1"');
    expect(html).toContain('data-testid="venue-card-skeleton-2"');
    expect(html).toContain('data-testid="venue-card-skeleton-3"');
    expect(html).not.toContain('data-testid="venue-card-skeleton-4"');
  });

  it('supports customizable card count', () => {
    const html = renderToStaticMarkup(<VenueListSkeleton cardCount={2} />);
    expect(html).toContain('data-testid="venue-card-skeleton-0"');
    expect(html).toContain('data-testid="venue-card-skeleton-1"');
    expect(html).not.toContain('data-testid="venue-card-skeleton-2"');
  });
});

describe('MapSkeletonOverlay specifications', () => {
  it('renders map overlay placeholder with grid lines and status pill', () => {
    const html = renderToStaticMarkup(<MapSkeletonOverlay />);

    expect(html).toContain('data-testid="map-skeleton-overlay"');
    expect(html).toContain('data-testid="map-skeleton-pill"');
    expect(html).toContain('Loading 16 MMR zones...');
    expect(html).toContain('role="status"');
  });

  it('supports custom loading status message', () => {
    const html = renderToStaticMarkup(
      <MapSkeletonOverlay message="Fetching Bandra West polygon..." />
    );
    expect(html).toContain('Fetching Bandra West polygon...');
  });

  it('returns null and renders nothing when isLoading={false}', () => {
    const html = renderToStaticMarkup(<MapSkeletonOverlay isLoading={false} />);
    expect(html).toBe('');
  });
});

describe('Skeleton CSS styling specifications', () => {
  const css = fs.readFileSync('src/app/ui/Skeleton.module.css', 'utf-8');

  it('implements smooth GPU-accelerated pulsing keyframe animation', () => {
    expect(css).toContain('@keyframes pulse');
    expect(css).toContain('animation: pulse 1.6s ease-in-out infinite;');
  });

  it('respects prefers-reduced-motion media query for accessibility', () => {
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('animation: none;');
  });

  it('matches VenueCard layout metrics (padding 14px 16px, min-height 44px, gap 10px)', () => {
    expect(css).toContain('padding: 14px 16px;');
    expect(css).toContain('min-height: var(--touch-min, 44px);');
    expect(css).toContain('border-radius: var(--app-radius-md);');
    expect(css).toContain('gap: 10px;');
  });

  it('contains strictly zero Tailwind utility classes or directives', () => {
    expect(css).not.toContain('@tailwind');
    expect(css).not.toContain('@apply');
  });
});
