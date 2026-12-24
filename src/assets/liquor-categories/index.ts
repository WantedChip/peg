/**
 * Extracted liquor category SVG assets for reuse across PEG.
 * Source: .agents/references/peg_mumbai_liquor_index.html
 */

import beersSvg from './beers.svg';
import beerCanSvg from './beer-can.svg';
import blendedScotchSvg from './blended-scotch.svg';
import brandySvg from './brandy.svg';
import champagneSvg from './champagne.svg';
import ginSvg from './gin.svg';
import liqueursSvg from './liqueurs.svg';
import madeInIndiaWhiskySvg from './made-in-india-whisky.svg';
import readyToDrinkSvg from './ready-to-drink.svg';
import redWineSvg from './red-wine.svg';
import roseWineSvg from './rose-wine.svg';
import rumSvg from './rum.svg';
import sakeSvg from './sake.svg';
import singleMaltsSvg from './single-malts.svg';
import sparklingWineSvg from './sparkling-wine.svg';
import tequilaSvg from './tequila.svg';
import vodkaSvg from './vodka.svg';
import whiteWineSvg from './white-wine.svg';
import worldWhiskySvg from './world-whisky.svg';

export const LIQUOR_CATEGORY_SVGS: Record<string, string> = {
  beers: beersSvg,
  'beer-can': beerCanSvg,
  'blended-scotch': blendedScotchSvg,
  brandy: brandySvg,
  champagne: champagneSvg,
  gin: ginSvg,
  liqueurs: liqueursSvg,
  'made-in-india-whisky': madeInIndiaWhiskySvg,
  'ready-to-drink': readyToDrinkSvg,
  'red-wine': redWineSvg,
  'rose-wine': roseWineSvg,
  rum: rumSvg,
  sake: sakeSvg,
  'single-malts': singleMaltsSvg,
  'sparkling-wine': sparklingWineSvg,
  tequila: tequilaSvg,
  vodka: vodkaSvg,
  'white-wine': whiteWineSvg,
  'world-whisky': worldWhiskySvg,
};

/**
 * Returns the asset URL for a liquor category SVG, falling back to beer-can for canned beers
 * or world-whisky when an unknown slug is passed.
 */
export function getLiquorCategorySvg(categorySlug: string, name?: string, typeLabel?: string): string {
  if (categorySlug === 'beers') {
    const hay = `${name ?? ''} ${typeLabel ?? ''}`.toLowerCase();
    if (/\b(can|cans|tallboy|pint can|tin)\b/.test(hay)) {
      return beerCanSvg;
    }
  }
  return LIQUOR_CATEGORY_SVGS[categorySlug] ?? madeInIndiaWhiskySvg;
}
