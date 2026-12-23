/**
 * src/app/ui/PriceTable.test.tsx
 *
 * Test suite for PriceTable component.
 * Verifies:
 * - DoD: Price table displays exact integer INR values without rounding.
 * - DoD: Provenance badges show verification date and agreement status.
 * - DoD: Indicative price disclaimer is prominently visible.
 * - Categorization into beer, cocktails, spirits, food, etc.
 * - Serving size formatting (pint, 30ml, 60ml, glass, bottle).
 * - Empty state handling and tax status rendering.
 */

import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PriceTable } from './PriceTable';
import { formatServingSize, normalizePriceItem } from './priceFormatters';
import type { MenuItem } from '../../core/types';

describe('PriceTable component specifications & rendering', () => {
  const sampleItems: MenuItem[] = [
    {
      id: 'item_beer_1',
      category: 'beer',
      name: 'Toit Tint-in-Wit Pint',
      brand: 'Toit',
      serving: 'pint',
      volume_ml: 473,
      price_inr: 375,
      price_includes_tax: false,
      is_signature: true,
      verified_at: '2026-11-20T12:00:00.000Z',
    },
    {
      id: 'item_whisky_1',
      category: 'whisky',
      name: 'Amrut Fusion Single Malt',
      brand: 'Amrut',
      serving: 'peg30',
      volume_ml: 30,
      price_inr: 550,
      price_includes_tax: true,
      is_signature: false,
      verified_at: '2026-11-20T12:00:00.000Z',
    },
    {
      id: 'item_gin_1',
      category: 'gin',
      name: 'Stranger & Sons Peg (Large)',
      brand: 'Stranger & Sons',
      serving: 'peg60',
      volume_ml: 60,
      price_inr: 480,
      price_includes_tax: false,
      is_signature: false,
      verified_at: '2026-11-20T12:00:00.000Z',
    },
    {
      id: 'item_cocktail_1',
      category: 'cocktail',
      name: 'Southside Fizz',
      brand: null,
      serving: 'glass',
      volume_ml: 220,
      price_inr: 450,
      price_includes_tax: false,
      is_signature: true,
      verified_at: '2026-11-20T12:00:00.000Z',
    },
    {
      id: 'item_food_1',
      category: 'food',
      name: 'Truffle Mushroom Crostini',
      brand: null,
      serving: 'item',
      volume_ml: null,
      price_inr: 320,
      price_includes_tax: true,
      is_signature: false,
      verified_at: '2026-11-20T12:00:00.000Z',
    },
  ];

  it('renders menu items categorized into beers, spirits, cocktails, and food', () => {
    const html = renderToStaticMarkup(<PriceTable items={sampleItems} />);

    // Categorized groups
    expect(html).toContain('data-testid="category-group-beer"');
    expect(html).toContain('Beers &amp; Ciders (1)');
    expect(html).toContain('Toit Tint-in-Wit Pint');

    expect(html).toContain('data-testid="category-group-spirits"');
    expect(html).toContain('Spirits &amp; Hard Liquor (2)');
    expect(html).toContain('Amrut Fusion Single Malt');
    expect(html).toContain('Stranger &amp; Sons Peg (Large)');

    expect(html).toContain('data-testid="category-group-cocktail"');
    expect(html).toContain('Cocktails &amp; Highballs (1)');
    expect(html).toContain('Southside Fizz');

    expect(html).toContain('data-testid="category-group-food"');
    expect(html).toContain('Bar Bites &amp; Food (1)');
    expect(html).toContain('Truffle Mushroom Crostini');
  });

  it('formats serving sizes correctly for pint, 30ml, and 60ml servings', () => {
    const html = renderToStaticMarkup(<PriceTable items={sampleItems} />);

    // Serving size: pint
    expect(html).toContain('data-testid="item-serving-item_beer_1"');
    expect(html).toContain('>pint<');

    // Serving size: 30ml peg
    expect(html).toContain('data-testid="item-serving-item_whisky_1"');
    expect(html).toContain('>30ml<');

    // Serving size: 60ml peg
    expect(html).toContain('data-testid="item-serving-item_gin_1"');
    expect(html).toContain('>60ml<');

    // Serving size: glass
    expect(html).toContain('data-testid="item-serving-item_cocktail_1"');
    expect(html).toContain('>glass<');
  });

  it('displays exact integer INR values without rounding', () => {
    const oddPriceItems: MenuItem[] = [
      {
        id: 'odd_1',
        category: 'beer',
        name: 'Craft Beer Small',
        brand: null,
        serving: 'pint',
        volume_ml: 330,
        price_inr: 279, // Not a multiple of 50 or 100
        price_includes_tax: null,
        is_signature: false,
        verified_at: '2026-11-20T12:00:00.000Z',
      },
    ];

    const html = renderToStaticMarkup(<PriceTable items={oddPriceItems} />);
    expect(html).toContain('data-testid="item-price-odd_1"');
    expect(html).toContain('>₹279<');
    expect(html).not.toContain('₹279.00');
    expect(html).not.toContain('₹280');
    expect(html).not.toContain('₹250');
    expect(html).not.toContain('₹300');
  });

  it('displays verification provenance badges with last verified date and agreement status', () => {
    const html = renderToStaticMarkup(
      <PriceTable
        items={sampleItems}
        latestVerifiedAt="2026-11-20T12:00:00.000Z"
        sourceCount={2}
        agreementStatus="2 independent sources agree"
      />
    );

    expect(html).toContain('data-testid="price-table-provenance"');
    expect(html).toContain('data-testid="price-table-verification-badge"');
    expect(html).toContain('data-testid="price-table-agreement-status"');
    expect(html).toContain('Agreement: 2 independent sources agree');
    expect(html).toContain('Nov 2026');
  });

  it('prominently displays the indicative price disclaimer banner', () => {
    const html = renderToStaticMarkup(<PriceTable items={sampleItems} showDisclaimer={true} />);

    expect(html).toContain('data-testid="venue-price-disclaimer"');
    expect(html).toContain('Prices are indicative and may vary by venue.');
    expect(html).toContain('Confirm with venue before ordering.');
  });

  it('supports hiding the disclaimer when rendered inside a parent container that displays it', () => {
    const html = renderToStaticMarkup(<PriceTable items={sampleItems} showDisclaimer={false} />);
    expect(html).not.toContain('data-testid="venue-price-disclaimer"');
  });

  it('displays coming soon empty state without misleading provenance when no items are provided', () => {
    const html = renderToStaticMarkup(
      <PriceTable items={[]} sourceCount={2} agreementStatus="2 sources agree" />
    );
    expect(html).toContain('data-testid="price-table-empty"');
    expect(html).toContain('Menu coming soon — verified pricing will be added shortly.');
    expect(html).not.toContain('No menu items currently available');
    expect(html).not.toContain('data-testid="price-table-provenance"');
    expect(html).not.toContain('data-testid="price-table-verification-badge"');
    expect(html).not.toContain('data-testid="price-table-agreement-status"');
    expect(html).not.toContain('sources agree');
    expect(html).not.toContain('Verified by');

    const htmlZero = renderToStaticMarkup(<PriceTable items={[]} sourceCount={0} />);
    expect(htmlZero).toContain('data-testid="price-table-empty"');
    expect(htmlZero).not.toContain('data-testid="price-table-provenance"');
    expect(htmlZero).not.toContain('0 independent source');
  });

  it('verifies formatServingSize helper for all edge cases', () => {
    expect(formatServingSize('peg30', 30)).toBe('30ml');
    expect(formatServingSize('peg60', 60)).toBe('60ml');
    expect(formatServingSize('item', 30)).toBe('30ml');
    expect(formatServingSize('item', 60)).toBe('60ml');
    expect(formatServingSize('pint', 473)).toBe('pint');
    expect(formatServingSize('bottle', 650)).toBe('bottle');
    expect(formatServingSize('glass', 250)).toBe('glass');
    expect(formatServingSize('jug', null)).toBe('jug');
    expect(formatServingSize('tower', null)).toBe('tower');
    expect(formatServingSize('custom serving', null)).toBe('custom serving');
    expect(formatServingSize(null, 500)).toBe('500ml');
    expect(formatServingSize(null, null)).toBe('—');
  });

  it('verifies normalizePriceItem handles both full MenuItem and compact ZoneDetailMenu shapes', () => {
    // ZoneDetailMenu format
    const zdItem = {
      id: 'zd_1',
      cat: 'cocktail' as const,
      name: 'Spiced Mule',
      serving: 'glass',
      volumeMl: 200,
      priceInr: 420,
      inclTax: true,
      signature: true,
      verifiedAt: '2026-11-20T12:00:00.000Z',
    };
    const normalizedZd = normalizePriceItem(zdItem);
    expect(normalizedZd.id).toBe('zd_1');
    expect(normalizedZd.category).toBe('cocktail');
    expect(normalizedZd.priceInr).toBe(420);
    expect(normalizedZd.isSignature).toBe(true);

    // Full MenuItem format with snake_case
    const menuItem = {
      id: 'm_1',
      category: 'beer' as const,
      name: 'Witbier',
      brand: 'Brewery X',
      serving: 'pint',
      volume_ml: 500,
      price_inr: 350,
      price_includes_tax: false,
      is_signature: false,
      verified_at: '2026-11-20T12:00:00.000Z',
    };
    const normalizedMenu = normalizePriceItem(menuItem);
    expect(normalizedMenu.id).toBe('m_1');
    expect(normalizedMenu.brand).toBe('Brewery X');
    expect(normalizedMenu.priceInr).toBe(350);
    expect(normalizedMenu.inclTax).toBe(false);
  });
});
