import { describe, it, expect } from 'vitest';
import { boundedDamerauLevenshtein, scoreLiquorMatch } from './liquorsApi';
import type { LiquorItem } from '../../src/core/types';

const sampleItems: LiquorItem[] = [
  {
    slug: 'jack-daniels-tennessee-honey-750ml',
    name: 'Jack Daniels Tennessee Honey',
    brand_name: 'Jack Daniels',
    brand_slug: 'jack-daniels',
    category_name: 'World Whisky',
    category_slug: 'world-whisky',
    type_label: 'Tennessee',
    price_inr: 3800,
    volume_ml: 750,
    tasting_notes: 'Sweet aromas of honey, caramel, and toasted oak.',
    base_product_slug: 'jack-daniels-tennessee-honey',
  },
  {
    slug: 'don-julio-reposado-750ml',
    name: 'Don Julio Reposado',
    brand_name: 'Don Julio',
    brand_slug: 'don-julio',
    category_name: 'Tequila',
    category_slug: 'tequila',
    type_label: 'Reposado',
    price_inr: 9200,
    volume_ml: 750,
    tasting_notes: 'Cooked agave, golden honey, dark chocolate.',
    base_product_slug: 'don-julio-reposado',
  },
  {
    slug: 'the-glenfiddich-12-yrs-700ml',
    name: 'The Glenfiddich 12 Yrs',
    brand_name: 'Glenfiddich',
    brand_slug: 'glenfiddich',
    category_name: 'Single Malts',
    category_slug: 'single-malts',
    type_label: 'Single Malt',
    price_inr: 6600,
    volume_ml: 700,
    tasting_notes: 'Fresh pear and subtle oak.',
    base_product_slug: 'the-glenfiddich-12-yrs',
  },
];

describe('liquorsApi fuzzy similarity search', () => {
  it('computes bounded Damerau-Levenshtein distance with transpositions', () => {
    expect(boundedDamerauLevenshtein('glenfiddich', 'glenfddich', 2)).toBe(1);
    expect(boundedDamerauLevenshtein('don', 'dno', 1)).toBe(1);
    expect(boundedDamerauLevenshtein('daniels', 'danels', 2)).toBe(1);
    expect(boundedDamerauLevenshtein('kingfisher', 'kingfiser', 2)).toBe(1);
    expect(boundedDamerauLevenshtein('vodka', 'whisky', 2)).toBeGreaterThan(2);
  });

  it('matches 1-2 character typos across multi-token queries', () => {
    const score = (item: LiquorItem, q: string) =>
      scoreLiquorMatch(item, q.toLowerCase(), q.toLowerCase().split(/\s+/));

    expect(score(sampleItems[0], 'jack danel')).toBeGreaterThan(0);
    expect(score(sampleItems[0], 'jak daniels hony')).toBeGreaterThan(0);
    expect(score(sampleItems[1], 'don julo reposdo')).toBeGreaterThan(0);
    expect(score(sampleItems[2], 'glenfddich')).toBeGreaterThan(0);
    expect(score(sampleItems[2], 'glenfidih')).toBeGreaterThan(0);

    // Unrelated query does not match
    expect(score(sampleItems[0], 'kingfisher')).toBe(0);
    expect(score(sampleItems[1], 'tequla')).toBeGreaterThan(0);
  });

  it('ranks exact matches above fuzzy matches', () => {
    const exact = scoreLiquorMatch(sampleItems[2], 'glenfiddich', ['glenfiddich']);
    const fuzzy = scoreLiquorMatch(sampleItems[2], 'glenfddich', ['glenfddich']);
    expect(exact).toBeGreaterThan(fuzzy);
  });
});
