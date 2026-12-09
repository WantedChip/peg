/**
 * src/app/ui/HopPlanner.test.tsx
 *
 * Unit and component tests for HopPlanner (v0.6.3).
 *
 * Adheres to:
 * - G12: Replaceable UI presentation testing using renderToStaticMarkup.
 * - Project convention: Zero Tailwind CSS, standard design token validation.
 */

import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { HopPlanner } from './HopPlanner';
import { MOCK_VENUES } from '../../../fixtures';

describe('HopPlanner component specifications & rendering', () => {
  const venue1 = MOCK_VENUES[0]; // mock_v_bandra_craft_taproom
  const venue2 = MOCK_VENUES[1]; // mock_v_bandra_dive_corner
  const venue3 = MOCK_VENUES[2]; // mock_v_bandra_rooftop_lounge

  it('renders header, preset selector, stops toolbar, timeline, and navigation cards', () => {
    const html = renderToStaticMarkup(
      <HopPlanner
        venues={MOCK_VENUES}
        initialVenueIds={[venue1.id, venue2.id]}
      />
    );

    expect(html).toContain('data-testid="hop-planner"');
    expect(html).toContain('PLAN');
    expect(html).toContain('The Route.');
    expect(html).toContain('03 · CRAWL SOLVER · TRAVEL MATRIX');

    expect(html).toContain('data-testid="presets-section"');
    expect(html).toContain('data-testid="roll-random-btn"');
    expect(html).toContain('data-testid="preset-select"');

    expect(html).toContain('data-testid="stops-toolbar"');
    expect(html).toContain('data-testid="venue-candidate-select"');
    expect(html).toContain('data-testid="add-stop-btn"');
    expect(html).toContain('data-testid="optimize-order-btn"');
    expect(html).toContain('data-testid="clear-crawl-btn"');

    expect(html).toContain('data-testid="planner-timeline"');
    expect(html).toContain('data-testid="maps-action-card"');
  });

  it('renders active "Open in Google Maps" link with all stops preserved when >= 2 stops (DoD 3)', () => {
    const html = renderToStaticMarkup(
      <HopPlanner
        venues={MOCK_VENUES}
        initialVenueIds={[venue1.id, venue2.id, venue3.id]}
        initialTravelMode="walk"
      />
    );

    expect(html).toContain('data-testid="open-google-maps-btn"');
    expect(html).toContain('Open in Google Maps');

    // Extract href attribute
    const match = html.match(/href="([^"]*)"[^>]*data-testid="open-google-maps-btn"/);
    expect(match).not.toBeNull();
    const href = match ? match[1].replace(/&amp;/g, '&') : '';

    expect(href).toContain('https://www.google.com/maps/dir/?api=1');
    expect(href).toContain('origin=');
    expect(href).toContain('destination=');
    expect(href).toContain('waypoints=');
    expect(href).toContain('travelmode=walking');
  });

  it('renders disabled Google Maps button when fewer than 2 stops are picked', () => {
    const htmlEmpty = renderToStaticMarkup(
      <HopPlanner venues={MOCK_VENUES} initialVenueIds={[]} />
    );
    expect(htmlEmpty).toContain('data-testid="open-google-maps-btn-disabled"');
    expect(htmlEmpty).toContain('Pick at least 2 stops to navigate');

    const htmlSingle = renderToStaticMarkup(
      <HopPlanner
        venues={MOCK_VENUES}
        initialVenueIds={[venue1.id]}
      />
    );
    expect(htmlSingle).toContain('data-testid="open-google-maps-btn-disabled"');
  });

  it('renders ride-home handoff section for final stop with Uber and Ola links (v0.6.2)', () => {
    const html = renderToStaticMarkup(
      <HopPlanner
        venues={MOCK_VENUES}
        initialVenueIds={[venue1.id, venue2.id]}
      />
    );

    expect(html).toContain('data-testid="ride-home-card"');
    expect(html).toContain(`Ride Home from ${venue2.name}`);
    expect(html).toContain('data-testid="ride-home-uber-btn"');
    expect(html).toContain('data-testid="ride-home-ola-btn"');
    expect(html).toContain('data-testid="ride-home-maps-btn"');

    // Uber deep link check
    expect(html).toContain('m.uber.com/ul/?action=setPickup');
    // Ola link check
    expect(html).toContain('book.olacabs.com');
  });

  it('renders curated presets in dropdown and displays active preset description', () => {
    const html = renderToStaticMarkup(
      <HopPlanner
        venues={MOCK_VENUES}
        initialPresetId="bandra_craft_sunset"
        initialVenueIds={[
          'mock_v_bandra_craft_taproom',
          'mock_v_bandra_rooftop_lounge',
          'mock_v_bandra_irish_pub',
        ]}
      />
    );

    expect(html).toContain('Bandra Craft &amp; Sunset Cocktails (Bandra West)');
    expect(html).toContain('data-testid="active-preset-desc"');
    expect(html).toContain('fresh microbrew craft drafts');
  });

  it('limits add stop button when 5-stop cap is reached', () => {
    const fiveStops = MOCK_VENUES.slice(0, 5).map((v) => v.id);
    const html = renderToStaticMarkup(
      <HopPlanner venues={MOCK_VENUES} initialVenueIds={fiveStops} />
    );

    expect(html).toContain('Max 5 stops reached');
    const addBtnMatch = html.match(/<button[^>]*data-testid="add-stop-btn"[^>]*>/)?.[0] || '';
    expect(addBtnMatch).toContain('disabled');
  });

  it('renders Optimize Route action and >15% savings suggestion banner on zig-zagging Mumbai stops', () => {
    const html = renderToStaticMarkup(
      <HopPlanner
        venues={MOCK_VENUES}
        initialVenueIds={[
          'mock_v_colaba_heritage_pub',
          'mock_v_bandra_craft_taproom',
          'mock_v_lower_parel_social_loft',
        ]}
      />
    );

    expect(html).toContain('Optimize Route');
    expect(html).toContain('data-testid="optimize-route-suggestion"');
    expect(html).toContain('data-testid="optimize-route-suggestion-btn"');
    expect(html).toContain('Reordering stops saves ~');
    expect(html).toContain('travel distance');
  });
});

describe('HopPlanner.module.css styling specifications', () => {
  const css = fs.readFileSync('src/app/ui/HopPlanner.module.css', 'utf-8');

  it('uses semantic CSS variables from tokens.css and theme.css', () => {
    expect(css).toContain('var(--app-surface');
    expect(css).toContain('var(--app-border');
    expect(css).toContain('var(--acid');
    expect(css).toContain('var(--touch-min, 44px)');
  });

  it('guarantees zero Tailwind CSS directives', () => {
    expect(css).not.toContain('@tailwind');
    expect(css).not.toContain('@apply');
  });
});
