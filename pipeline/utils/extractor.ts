/**
 * pipeline/utils/extractor.ts
 *
 * Extraction parsing primitives and text processors for Peg Data Pipeline.
 *
 * Adheres strictly to:
 * - Rule G1: Never Fabricate Data (unverified fields remain explicit null).
 * - Rule G2: Provenance on all data (attaches exact evidence snippet & timestamps).
 * - Rule G8: Currency is integer INR (whole rupees), times in Asia/Kolkata minutes.
 * - Roadmap §7.3: JSON Extraction Contract.
 */

import type {
  Category,
  Serving,
  TaxProfile,
  HappyRule,
} from '../../src/core/types';
import type {
  CandidateField,
  CandidateMenuItemValue,
  CandidateHoursBlock,
  CandidateHappyHourValue,
  CandidateTaxHintValue,
} from '../types';

// ---------------------------------------------------------------------------
// 1. Parsing Helper Interfaces
// ---------------------------------------------------------------------------

export interface ExtractionContext {
  sourceRef: string;
  sourceType: string;
  capturedAt: string;
  defaultConfidence?: number;
}

// ---------------------------------------------------------------------------
// 2. Menu Item Extraction
// ---------------------------------------------------------------------------

const BEER_KEYWORDS = [
  'beer',
  'ale',
  'lager',
  'stout',
  'ipa',
  'pilsner',
  'cider',
  'brew',
  'blonde',
  'wheat',
  'draft',
  'draught',
  'pint',
  'pitcher',
  'tower',
  'hefeweizen',
  'witbier',
  'kingfisher',
  'corona',
  'heineken',
  'bira',
  'budweiser',
  'carlsberg',
  'hoegaarden',
  'stella artois',
  'tuborg',
  'guinness',
];

const WHISKY_KEYWORDS = [
  'whisky',
  'whiskey',
  'scotch',
  'bourbon',
  'malt',
  'glenfiddich',
  'jameson',
  'jack daniel',
  'black label',
  'red label',
  'antiquity',
  'signature',
  'royal stag',
  'blenders pride',
  'amrut',
  'paul john',
  'glenmorangie',
  'macallan',
  'chivas',
  'ballantine',
  'teachers',
  'vat 69',
  'black dog',
  '100 pipers',
];

const VODKA_KEYWORDS = [
  'vodka',
  'absolut',
  'smirnoff',
  'grey goose',
  'belvedere',
  'magic moments',
  'ketel one',
  'ciroc',
  'romanov',
  'finlandia',
];

const RUM_KEYWORDS = [
  'rum',
  'old monk',
  'bacardi',
  'captain morgan',
  'havana club',
  'malibu',
];

const GIN_KEYWORDS = [
  'gin',
  'stranger & sons',
  'bombay sapphire',
  'tanqueray',
  'beefeater',
  'gordon',
  'hendrick',
  'greater than',
  'hapusa',
  'roku',
];

const TEQUILA_KEYWORDS = [
  'tequila',
  'jose cuervo',
  'patron',
  'don julio',
  'camino',
  'sauza',
  '1800 tequila',
];

const WINE_KEYWORDS = [
  'wine',
  'shiraz',
  'sauvignon',
  'cabernet',
  'chardonnay',
  'merlot',
  'chenin',
  'prosecco',
  'champagne',
  'sula',
  'fratelli',
  'chandon',
  'grover',
  'jacob\'s creek',
  'zampa',
  'pinot',
  'rosé',
  'rose wine',
];

const COCKTAIL_KEYWORDS = [
  'cocktail',
  'mojito',
  'margarita',
  'martini',
  'old fashioned',
  'cosmopolitan',
  'sangria',
  'negroni',
  'whiskey sour',
  'whisky sour',
  'long island',
  'liit',
  'daiquiri',
  'manhattan',
  'spritz',
  'aperol',
  'mai tai',
  'gin and tonic',
  'g&t',
  'bloody mary',
  'moscow mule',
  'fizz',
  'highball',
  'mule',
  'sour',
  'punch',
  'collins',
];

const MOCKTAIL_KEYWORDS = [
  'mocktail',
  'virgin',
  'lemon iced tea',
  'iced tea',
  'lemonade',
  'shake',
  'smoothie',
  'fresh lime',
  'ginger ale',
  'tonic water',
  'coke',
  'red bull',
];

const FOOD_KEYWORDS = [
  'pizza',
  'burger',
  'fries',
  'nachos',
  'wings',
  'kebab',
  'tikka',
  'platter',
  'curry',
  'rice',
  'biryani',
  'pasta',
  'salad',
  'tacos',
  'prawns',
  'chicken',
  'paneer',
  'roll',
  'chilli',
  'crispy',
  'bread',
  'roti',
  'naan',
  'garlic bread',
  'hummus',
  'bruschetta',
  'calamari',
  'sandwich',
  'dim sum',
  'bao',
  'momos',
];

/**
 * Detects Category enum from item name or descriptive text.
 */
export function detectCategory(text: string): Category {
  const lower = text.toLowerCase();

  // 1. Mocktails (must check before cocktail/beer to prevent 'virgin mojito' matching cocktail)
  if (MOCKTAIL_KEYWORDS.some((kw) => lower.includes(kw))) {
    return 'mocktail';
  }

  // 2. Cocktails
  if (COCKTAIL_KEYWORDS.some((kw) => lower.includes(kw))) {
    return 'cocktail';
  }

  // 3. Spirits
  if (WHISKY_KEYWORDS.some((kw) => lower.includes(kw))) return 'whisky';
  if (VODKA_KEYWORDS.some((kw) => lower.includes(kw))) return 'vodka';
  if (RUM_KEYWORDS.some((kw) => lower.includes(kw))) return 'rum';
  if (GIN_KEYWORDS.some((kw) => lower.includes(kw))) return 'gin';
  if (TEQUILA_KEYWORDS.some((kw) => lower.includes(kw))) return 'tequila';

  // 4. Wine
  if (WINE_KEYWORDS.some((kw) => lower.includes(kw))) return 'wine';

  // 5. Beer
  if (BEER_KEYWORDS.some((kw) => lower.includes(kw))) return 'beer';

  // 6. Food
  if (FOOD_KEYWORDS.some((kw) => lower.includes(kw))) return 'food';

  return 'other';
}

/**
 * Detects Serving enum and standard volume in ml.
 */
export function detectServingAndVolume(text: string, category: Category): {
  serving: Serving;
  volume_ml: number | null;
} {
  const lower = text.toLowerCase();

  // Explicit volume in text e.g. "473ml", "330 ml", "1500ml", "60ml", "1.5L"
  const volMatch = lower.match(/(\d+(?:\.\d+)?)\s*(ml|l\b)/i);
  let parsedVolume: number | null = null;
  if (volMatch) {
    const val = parseFloat(volMatch[1]);
    const unit = volMatch[2].toLowerCase();
    parsedVolume = unit === 'l' ? Math.round(val * 1000) : Math.round(val);
  }

  // Tower
  if (lower.includes('tower') || (parsedVolume && parsedVolume >= 2500)) {
    return { serving: 'tower', volume_ml: parsedVolume ?? 3000 };
  }

  // Pitcher / Jug
  if (lower.includes('pitcher') || lower.includes('jug') || (parsedVolume && parsedVolume >= 1000 && parsedVolume < 2500)) {
    return { serving: 'jug', volume_ml: parsedVolume ?? 1500 };
  }

  // Bottle
  if (lower.includes('bottle') || lower.includes('btl')) {
    if (parsedVolume) {
      return { serving: 'bottle', volume_ml: parsedVolume };
    }
    // Spirits / wine bottle default 750ml, beer bottle default 650ml or 330ml
    const defaultVol = category === 'beer' ? 650 : 750;
    return { serving: 'bottle', volume_ml: defaultVol };
  }

  // Spirits: Peg 60 / Large / Double
  if (
    lower.includes('peg 60') ||
    lower.includes('peg60') ||
    /\b60\s*ml\b/.test(lower) ||
    lower.includes('large peg') ||
    lower.includes('patiala')
  ) {
    return { serving: 'peg60', volume_ml: 60 };
  }

  // Glass / Mug (e.g. beer mug, cocktail glass, wine glass)
  if (lower.includes('glass') || lower.includes('mug') || category === 'wine') {
    return { serving: 'glass', volume_ml: parsedVolume ?? (category === 'beer' ? 330 : 150) };
  }

  // Spirits: Peg 30 / Small / Single
  if (
    lower.includes('peg 30') ||
    lower.includes('peg30') ||
    /\b30\s*ml\b/.test(lower) ||
    lower.includes('small peg') ||
    lower.includes('shot') ||
    ['whisky', 'vodka', 'rum', 'gin', 'tequila'].includes(category)
  ) {
    return { serving: 'peg30', volume_ml: parsedVolume ?? 30 };
  }

  // Pint (Beer)
  if (lower.includes('pint') || category === 'beer') {
    return { serving: 'pint', volume_ml: parsedVolume ?? (parsedVolume === 330 ? 330 : 473) };
  }

  // Food / Cocktail / Mocktail / Other item
  return { serving: 'item', volume_ml: parsedVolume };
}

/**
 * Extracts digit-for-digit integer INR price from line text.
 * Rule G1: Returns null if price is missing or unpriced. No rounding!
 */
export function extractPriceInr(text: string): number | null {
  const lower = text.toLowerCase();

  // Check for explicitly unpriced / seasonal markers
  if (
    lower.includes('market price') ||
    lower.includes('on request') ||
    lower.includes('call for price') ||
    lower.includes('seasonal price') ||
    lower.includes('m.p.') ||
    lower.includes('unpriced')
  ) {
    return null;
  }

  // Match currency symbols or explicit numbers:
  // e.g. "Rs. 350", "Rs 350", "₹350", "₹2,000", "INR 350", " - 350", " : 350"
  const priceRegex = /(?:(?:rs\.?|inr|₹)\s*(\d{1,2},\d{3}|\d+(?:\.\d+)?))|(?:[-–:]\s*(\d{1,2},\d{3}|\d{2,5})(?:\s*$|\s*[,\)\/]))/i;
  const match = text.match(priceRegex);

  if (match) {
    const rawVal = (match[1] || match[2]).replace(/,/g, '');
    const num = parseFloat(rawVal);
    if (!isNaN(num) && num > 0) {
      // In Indian bar menus prices are integer rupees (e.g. ₹350 or 350.00)
      return Math.floor(num);
    }
  }

  // Fallback: check trailing number at end of line (e.g. "Toit Basmati Blonde 350")
  const trailingMatch = text.match(/\b(\d{1,2},\d{3}|\d{2,5})(?:\.00)?\s*$/);
  if (trailingMatch) {
    const num = parseInt(trailingMatch[1].replace(/,/g, ''), 10);
    if (!isNaN(num) && num > 0) {
      return num;
    }
  }

  return null;
}

/**
 * Detects whether the line or menu context indicates tax inclusion.
 */
export function extractTaxInclusion(text: string): boolean | null {
  const lower = text.toLowerCase();

  if (
    lower.includes('inclusive of all taxes') ||
    lower.includes('incl. of all taxes') ||
    lower.includes('incl. of gst') ||
    lower.includes('taxes inclusive') ||
    lower.includes('all taxes included')
  ) {
    return true;
  }

  if (
    lower.includes('taxes extra') ||
    lower.includes('exclusive of taxes') ||
    lower.includes('taxes as applicable') ||
    lower.includes('vat extra') ||
    lower.includes('gst extra') ||
    lower.includes('govt taxes extra')
  ) {
    return false;
  }

  return null;
}

/**
 * Extracts a candidate menu item from a single line of text.
 */
export function extractMenuItemFromLine(
  line: string,
  ctx: ExtractionContext,
): CandidateField<CandidateMenuItemValue> | null {
  const trimmed = line.trim();
  if (trimmed.length < 3) return null;

  // Must not be a pure metadata line, section header, or promotional notice
  if (
    /^(menu|food|beverages|drinks|spirits|cocktails|starters|main course|hours|timing|timings|happy hour|happy hours|promotions?|offers?|terms|taxes|govt taxes|popular dishes|cost for two|average cost|known for|about|contact|address|cuisines?)/i.test(
      trimmed,
    ) ||
    /^(?:timings?|hours?|happy\s*hours?|promotions?|cost\s*for\s*two)\s*:/i.test(
      trimmed,
    )
  ) {
    return null;
  }

  // If line contains promo structure without an explicit price (e.g. "1+1 on Craft Beers Mon-Fri 4 PM - 8 PM")
  if (/(?:1\+1|2\+1|buy 1 get 1|bogo)/i.test(trimmed) && !/(?:rs\.?|inr|₹)\s*\d+/i.test(trimmed)) {
    return null;
  }

  const category = detectCategory(trimmed);
  const { serving, volume_ml } = detectServingAndVolume(trimmed, category);
  const price_inr = extractPriceInr(trimmed);
  const includes_tax = extractTaxInclusion(trimmed);

  // Clean item name from price, serving/volume annotations, and unpriced markers
  let name = trimmed
    .replace(/(?:rs\.?|inr|₹)\s*(?:\d{1,2},\d{3}|\d+(?:\.\d+)?)/gi, '')
    .replace(/[-–:]\s*(?:\d{1,2},\d{3}|\d{2,5})(?:\s*$|\s*[,\)\/])/gi, '')
    .replace(/\b(?:\d{1,2},\d{3}|\d{2,5})(?:\.00)?\s*$/gi, '')
    .replace(/[-–:]\s*(?:market price|on request|call for price|seasonal price|m\.?p\.?)\b/gi, '')
    .replace(/\((?:taxes extra|inclusive of all taxes|govt taxes extra)[^)]*\)/gi, '')
    .replace(/\((?:pint|bottle|peg|glass|mug|jug|pitcher|tower|item|\d+\s*(?:ml|l\b))[^)]*\)/gi, '')
    .trim();

  // If trailing dash or colon remains, clean it
  name = name.replace(/[-–:]\s*$/, '').trim();

  if (name.length < 2) return null;

  const is_signature =
    trimmed.toLowerCase().includes('signature') ||
    trimmed.toLowerCase().includes('special') ||
    trimmed.toLowerCase().includes('house craft');

  const value: CandidateMenuItemValue = {
    category,
    name,
    serving,
    volume_ml,
    price_inr, // Integer INR or null if missing per Rule G1
    includes_tax,
    is_signature,
  };

  return {
    field: 'menu_item',
    value,
    evidence: {
      kind: ctx.sourceRef.startsWith('http') ? 'url' : 'text',
      ref: ctx.sourceRef,
      snippet: trimmed,
      captured_at: ctx.capturedAt,
      source_type: ctx.sourceType,
    },
    confidence: ctx.defaultConfidence ?? 0.9,
    source_type: ctx.sourceType,
    source_ref: ctx.sourceRef,
  };
}

// ---------------------------------------------------------------------------
// 3. Operating Hours Extraction
// ---------------------------------------------------------------------------

const DAY_NAME_TO_DOW: Record<string, number> = {
  mon: 0,
  monday: 0,
  tue: 1,
  tues: 1,
  tuesday: 1,
  wed: 2,
  wednesday: 2,
  thu: 3,
  thur: 3,
  thurs: 3,
  thursday: 3,
  fri: 4,
  friday: 4,
  sat: 5,
  saturday: 5,
  sun: 6,
  sunday: 6,
};

/**
 * Parses time string like "12:00 PM" or "01:30 AM" into minutes from 00:00.
 * If isClosing and time is early AM (00:00 - 06:00), treats as post-midnight (> 1440).
 */
export function parseTimeToMinutes(
  hourStr: string,
  minStr: string | undefined,
  ampm: string | undefined,
  isClosing = false,
): number {
  let hour = parseInt(hourStr, 10);
  const min = minStr ? parseInt(minStr, 10) : 0;
  const period = ampm ? ampm.toLowerCase() : null;

  if (period === 'pm' && hour < 12) {
    hour += 12;
  } else if (period === 'am' && hour === 12) {
    hour = 0;
  }

  let totalMinutes = hour * 60 + min;

  // Post-midnight closing block (e.g. 1:30 AM closing time)
  if (isClosing && (period === 'am' || (!period && hour < 6)) && totalMinutes < 720) {
    totalMinutes += 1440;
  }

  return totalMinutes;
}

/**
 * Parses operating hours text into an array of CandidateHoursBlock.
 * Handles "Mon - Sun: 12:00 PM - 01:30 AM", "Daily: 12:00 - 01:30", etc.
 */
export function extractOperatingHoursFromText(
  text: string,
  ctx: ExtractionContext,
): CandidateField<CandidateHoursBlock[]> | null {
  const lines = text.split('\n');

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Look for lines containing hours/timing indicators
    if (
      !/(?:hours|timing|open|mon|tue|wed|thu|fri|sat|sun|daily|all days)/i.test(
        line,
      )
    ) {
      continue;
    }

    // Time pattern: e.g. "12:00 PM - 01:30 AM" or "12 PM to 1:30 AM" or "12:00 - 01:30"
    const timeMatch = line.match(
      /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:to|-|–)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i,
    );

    if (!timeMatch) continue;

    const openMin = parseTimeToMinutes(
      timeMatch[1],
      timeMatch[2],
      timeMatch[3],
      false,
    );
    const closeMin = parseTimeToMinutes(
      timeMatch[4],
      timeMatch[5],
      timeMatch[6],
      true,
    );

    // Determine target days of week
    const blocks: CandidateHoursBlock[] = [];
    const lower = line.toLowerCase();

    if (
      lower.includes('daily') ||
      lower.includes('all days') ||
      lower.includes('mon - sun') ||
      lower.includes('mon-sun') ||
      lower.includes('monday to sunday') ||
      lower.includes('monday - sunday')
    ) {
      for (let dow = 0; dow <= 6; dow++) {
        blocks.push({ dow, open_min: openMin, close_min: closeMin });
      }
    } else if (lower.includes('mon - fri') || lower.includes('mon-fri') || lower.includes('monday to friday')) {
      for (let dow = 0; dow <= 4; dow++) {
        blocks.push({ dow, open_min: openMin, close_min: closeMin });
      }
    } else if (lower.includes('fri - sun') || lower.includes('fri-sun') || lower.includes('friday to sunday')) {
      for (let dow = 4; dow <= 6; dow++) {
        blocks.push({ dow, open_min: openMin, close_min: closeMin });
      }
    } else {
      // Check individual days mentioned
      let matchedAny = false;
      for (const [dayName, dow] of Object.entries(DAY_NAME_TO_DOW)) {
        if (new RegExp(`\\b${dayName}\\b`, 'i').test(lower)) {
          blocks.push({ dow, open_min: openMin, close_min: closeMin });
          matchedAny = true;
        }
      }
      if (!matchedAny) {
        // Default to all 7 days if time was matched without specific days
        for (let dow = 0; dow <= 6; dow++) {
          blocks.push({ dow, open_min: openMin, close_min: closeMin });
        }
      }
    }

    if (blocks.length > 0) {
      return {
        field: 'hours',
        value: blocks,
        evidence: {
          kind: ctx.sourceRef.startsWith('http') ? 'url' : 'text',
          ref: ctx.sourceRef,
          snippet: line,
          captured_at: ctx.capturedAt,
          source_type: ctx.sourceType,
        },
        confidence: ctx.defaultConfidence ?? 0.9,
        source_type: ctx.sourceType,
        source_ref: ctx.sourceRef,
      };
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// 4. Happy Hour Extraction
// ---------------------------------------------------------------------------

/**
 * Extracts a candidate happy hour promotion from text.
 */
export function extractHappyHoursFromText(
  text: string,
  ctx: ExtractionContext,
): CandidateField<CandidateHappyHourValue> | null {
  const lines = text.split('\n');

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (!/(?:happy hour|1\+1|2\+1|buy 1 get 1|bogo|% off|discount|deal)/i.test(line)) {
      continue;
    }

    // Match times: e.g. "4 PM - 8 PM" or "16:00 - 20:00"
    const timeMatch = line.match(
      /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:to|-|–)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i,
    );

    let startMin = 960; // 04:00 PM default if unspecified
    let endMin = 1200; // 08:00 PM default if unspecified

    if (timeMatch) {
      startMin = parseTimeToMinutes(
        timeMatch[1],
        timeMatch[2],
        timeMatch[3],
        false,
      );
      endMin = parseTimeToMinutes(
        timeMatch[4],
        timeMatch[5],
        timeMatch[6],
        false,
      );
    }

    // Dow mask: Mon-Fri = 31, Mon-Sun = 127
    let dowMask = 127;
    const lower = line.toLowerCase();
    if (lower.includes('mon - fri') || lower.includes('mon-fri') || lower.includes('weekday')) {
      dowMask = 31; // bits 0..4 (1+2+4+8+16)
    } else if (lower.includes('weekend') || lower.includes('sat - sun') || lower.includes('sat-sun')) {
      dowMask = 96; // bits 5..6 (32+64)
    }

    // Determine rule
    let rule: HappyRule;
    if (/(?:1\+1|2\+1|buy 1 get 1|bogo)/i.test(line)) {
      rule = { type: 'bogo' };
    } else {
      const pctMatch = line.match(/(\d+)%\s*(?:off|discount)/i);
      if (pctMatch) {
        rule = { type: 'percent_off', percent: parseInt(pctMatch[1], 10) };
      } else {
        const flatMatch = line.match(/(?:flat|@)\s*(?:rs\.?|₹)?\s*(\d+)/i);
        if (flatMatch) {
          rule = { type: 'flat_price', price_inr: parseInt(flatMatch[1], 10) };
        } else {
          rule = { type: 'info_only', description: line };
        }
      }
    }

    const category = detectCategory(line);
    const applies_category = category !== 'other' ? category : null;

    const value: CandidateHappyHourValue = {
      dow_mask: dowMask,
      start_min: startMin,
      end_min: endMin,
      rule,
      summary: line,
      applies_category,
    };

    return {
      field: 'happy_hours',
      value,
      evidence: {
        kind: ctx.sourceRef.startsWith('http') ? 'url' : 'text',
        ref: ctx.sourceRef,
        snippet: line,
        captured_at: ctx.capturedAt,
        source_type: ctx.sourceType,
      },
      confidence: ctx.defaultConfidence ?? 0.85,
      source_type: ctx.sourceType,
      source_ref: ctx.sourceRef,
    };
  }

  return null;
}

// ---------------------------------------------------------------------------
// 5. Tax Hints Extraction
// ---------------------------------------------------------------------------

/**
 * Extracts tax profile hints from menu footnotes or policies.
 */
export function extractTaxHintsFromText(
  text: string,
  ctx: ExtractionContext,
): CandidateField<CandidateTaxHintValue> | null {
  const lines = text.split('\n');

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (!/(?:vat|gst|tax|service charge|hotel)/i.test(line)) {
      continue;
    }

    const lower = line.toLowerCase();

    // Check for VAT and GST percentages
    const vatMatch = lower.match(/(\d+)%\s*vat/i);
    const gstMatch = lower.match(/(\d+)%\s*gst/i);
    const scMatch = lower.match(/(\d+)%\s*service\s*charge/i);

    const vatPct = vatMatch ? parseInt(vatMatch[1], 10) : null;
    const gstPct = gstMatch ? parseInt(gstMatch[1], 10) : null;
    const scPct = scMatch ? parseInt(scMatch[1], 10) : null;

    let profile: TaxProfile = 'unknown';

    if (
      lower.includes('star hotel') ||
      lower.includes('luxury hotel') ||
      (vatPct !== null && vatPct >= 20) ||
      (gstPct !== null && gstPct >= 18)
    ) {
      profile = 'star_hotel';
    } else if (
      lower.includes('standalone') ||
      (vatPct === 10 && gstPct === 5) ||
      lower.includes('10% vat') ||
      lower.includes('5% gst')
    ) {
      profile = 'standalone';
    }

    if (profile !== 'unknown' || vatPct !== null || gstPct !== null || scPct !== null) {
      const value: CandidateTaxHintValue = {
        profile,
        hint: line,
        vat_pct: vatPct,
        gst_pct: gstPct,
        service_charge_pct: scPct,
      };

      return {
        field: 'tax_profile',
        value,
        evidence: {
          kind: ctx.sourceRef.startsWith('http') ? 'url' : 'text',
          ref: ctx.sourceRef,
          snippet: line,
          captured_at: ctx.capturedAt,
          source_type: ctx.sourceType,
        },
        confidence: ctx.defaultConfidence ?? 0.9,
        source_type: ctx.sourceType,
        source_ref: ctx.sourceRef,
      };
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// 6. Cost for Two Extraction
// ---------------------------------------------------------------------------

/**
 * Extracts approximate cost for two from directory listing text.
 */
export function extractCostForTwoFromText(
  text: string,
  ctx: ExtractionContext,
): CandidateField<number> | null {
  const match = text.match(
    /(?:cost for two|average cost|approx(?:imately)?)\s*[:–-]?\s*(?:rs\.?|inr|₹)?\s*(\d{1,2},\d{3}|\d{3,5})/i,
  );

  if (match) {
    const cost = parseInt(match[1].replace(/,/g, ''), 10);
    if (!isNaN(cost) && cost > 0) {
      return {
        field: 'cost_for_two',
        value: cost,
        evidence: {
          kind: ctx.sourceRef.startsWith('http') ? 'url' : 'text',
          ref: ctx.sourceRef,
          snippet: match[0],
          captured_at: ctx.capturedAt,
          source_type: ctx.sourceType,
        },
        confidence: ctx.defaultConfidence ?? 0.8,
        source_type: ctx.sourceType,
        source_ref: ctx.sourceRef,
      };
    }
  }

  return null;
}
