/**
 * src/app/ui/priceFormatters.ts
 *
 * Pure formatting and normalization utilities for menu items, prices, and serving sizes.
 * Isolated from React component files to satisfy react-refresh/only-export-components.
 */

import type { Category, MenuItem, Serving, ZoneDetailMenu } from '../../core/types';
import type { NormalizedPriceItem, PriceTableItemInput } from './PriceTable';

/**
 * Standard category display groups and order
 */
export const CATEGORY_ORDER: { key: string; label: string; match: (cat: Category) => boolean }[] = [
  { key: 'beer', label: 'Beers & Ciders', match: (cat) => cat === 'beer' },
  { key: 'cocktail', label: 'Cocktails & Highballs', match: (cat) => cat === 'cocktail' },
  {
    key: 'spirits',
    label: 'Spirits & Hard Liquor',
    match: (cat) => ['whisky', 'vodka', 'rum', 'gin', 'tequila'].includes(cat),
  },
  { key: 'wine', label: 'Wines & Sparklings', match: (cat) => cat === 'wine' },
  { key: 'food', label: 'Bar Bites & Food', match: (cat) => cat === 'food' },
  { key: 'other', label: 'Other Beverages & Mocktails', match: (cat) => cat === 'mocktail' || cat === 'other' },
];

/**
 * Formats serving sizes with standard Indian bar terms (pint, 30ml, 60ml).
 */
export function formatServingSize(
  serving: Serving | string | null | undefined,
  volumeMl: number | null | undefined
): string {
  if (serving === 'peg30' || (volumeMl === 30 && (!serving || serving === 'item'))) {
    return '30ml';
  }
  if (serving === 'peg60' || (volumeMl === 60 && (!serving || serving === 'item'))) {
    return '60ml';
  }
  if (serving === 'pint') {
    return 'pint';
  }
  if (serving === '30ml' || serving === '60ml') {
    return serving;
  }
  if (serving === 'bottle') {
    return 'bottle';
  }
  if (serving === 'glass') {
    return 'glass';
  }
  if (serving === 'jug') {
    return 'jug';
  }
  if (serving === 'tower') {
    return 'tower';
  }
  if (typeof serving === 'string' && serving.trim().length > 0) {
    if (serving === 'item') {
      return volumeMl ? `${volumeMl}ml` : '—';
    }
    return serving;
  }
  if (volumeMl) {
    return `${volumeMl}ml`;
  }
  return '—';
}

/**
 * Normalizes varied menu item shapes (full MenuItem, compact ZoneDetailMenu, or raw object)
 * into a unified NormalizedPriceItem with exact integer INR price.
 */
export function normalizePriceItem(raw: PriceTableItemInput, index = 0): NormalizedPriceItem {
  if ('cat' in raw) {
    const zd = raw as ZoneDetailMenu;
    return {
      id: zd.id || `menu_${index}`,
      category: zd.cat,
      name: zd.name,
      brand: null,
      serving: zd.serving,
      volumeMl: zd.volumeMl,
      priceInr: Math.round(Number(zd.priceInr) || 0),
      inclTax: zd.inclTax !== undefined ? zd.inclTax : null,
      isSignature: Boolean(zd.signature),
      verifiedAt: zd.verifiedAt,
    };
  }

  const m = raw as MenuItem & Record<string, unknown>;
  const rawPrice = m.price_inr !== undefined ? m.price_inr : m.priceInr;
  const priceInr = Math.round(Number(rawPrice) || 0);

  const rawTax = m.price_includes_tax !== undefined ? m.price_includes_tax : m.inclTax;
  const inclTax = rawTax !== null && rawTax !== undefined ? Boolean(rawTax) : null;

  return {
    id: (m.id as string) || `menu_${index}`,
    category: (m.category as Category) || 'other',
    name: (m.name as string) || 'Unnamed Item',
    brand: (m.brand as string) || null,
    serving: typeof m.serving === 'string' ? m.serving : null,
    volumeMl: (m.volume_ml as number) ?? (m.volumeMl as number) ?? null,
    priceInr,
    inclTax,
    isSignature: Boolean(m.is_signature || m.isSignature || m.signature),
    verifiedAt: (m.verified_at as string) ?? (m.verifiedAt as string) ?? null,
    sourceCount: (m.sourceCount as number) ?? 2,
  };
}
