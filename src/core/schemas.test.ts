import { describe, it, expect } from 'vitest';
import {
  zoneStatusSchema,
  venueTypeSchema,
  taxProfileSchema,
  priceBandSchema,
  categorySchema,
  servingSchema,
  servingTypeSchema,
  publicationStatusSchema,
  recordStatusSchema,
  happyRuleTypeSchema,
  tagKindSchema,
  dryDayScopeSchema,
  correctionStatusSchema,
  inrPriceSchema,
  openMinSchema,
  closeMinSchema,
  dowSchema,
  dowMaskSchema,
  isoUtcTimestampSchema,
  dateStringSchema,
  flatPriceRuleSchema,
  percentOffRuleSchema,
  bogoRuleSchema,
  infoOnlyRuleSchema,
  happyRuleSchema,
  tagSchema,
  zoneSchema,
  venueHoursBlockSchema,
  menuItemSchema,
  happyHourSchema,
  venueSchema,
  indexHourIntervalSchema,
  indexVenueHoursSchema,
  indexVenueSchema,
  indexResponseSchema,
  zoneDetailMenuSchema,
  zoneDetailHappyHourSchema,
  zoneDetailVenueSchema,
  zoneResponseSchema,
  dryDayItemSchema,
  dryDaysResponseSchema,
  metaResponseSchema,
  correctionSchema,
  parseIndexResponse,
  safeParseIndexResponse,
  parseZoneResponse,
  safeParseZoneResponse,
  parseDryDaysResponse,
  safeParseDryDaysResponse,
  parseMetaResponse,
  safeParseMetaResponse,
  parseVenue,
  safeParseVenue,
  parseMenuItem,
  safeParseMenuItem,
  parseHappyHour,
  safeParseHappyHour,
  parseVenueHoursBlock,
  safeParseVenueHoursBlock,
  parseZone,
  safeParseZone,
  parseHappyRule,
  safeParseHappyRule,
  parseHappyRuleJson,
  safeParseHappyRuleJson,
  parseCorrection,
  safeParseCorrection,
  correctionFieldSchema,
  correctionSubmissionSchema,
  correctionResponseSchema,
  parseCorrectionSubmission,
  safeParseCorrectionSubmission,
  parseCorrectionResponse,
  safeParseCorrectionResponse,
} from './schemas';
import {
  MOCK_ZONES,
  MOCK_VENUES,
  getMockIndexResponse,
  getMockZoneResponse,
  getMockDryDaysResponse,
} from '../../fixtures/index';

describe('Zod Validation Schemas (v0.3.0)', () => {
  describe('Enumerations & Primitive Schemas', () => {
    it('validates zoneStatusSchema', () => {
      expect(zoneStatusSchema.safeParse('live').success).toBe(true);
      expect(zoneStatusSchema.safeParse('planned').success).toBe(true);
      expect(zoneStatusSchema.safeParse('closed').success).toBe(false);
      expect(zoneStatusSchema.safeParse('').success).toBe(false);
      expect(zoneStatusSchema.safeParse(null).success).toBe(false);
    });

    it('validates venueTypeSchema for all 6 canonical types', () => {
      const types = ['bar', 'pub', 'brewery', 'lounge', 'club', 'shop'];
      types.forEach((t) => {
        expect(venueTypeSchema.safeParse(t).success).toBe(true);
      });
      expect(venueTypeSchema.safeParse('restaurant').success).toBe(false);
      expect(venueTypeSchema.safeParse('cafe').success).toBe(false);
      expect(venueTypeSchema.safeParse('disco').success).toBe(false);
    });

    it('validates taxProfileSchema', () => {
      expect(taxProfileSchema.safeParse('standalone').success).toBe(true);
      expect(taxProfileSchema.safeParse('star_hotel').success).toBe(true);
      expect(taxProfileSchema.safeParse('unknown').success).toBe(true);
      expect(taxProfileSchema.safeParse('five_star').success).toBe(false);
      expect(taxProfileSchema.safeParse('other').success).toBe(false);
    });

    it('validates priceBandSchema (1 to 4)', () => {
      expect(priceBandSchema.safeParse(1).success).toBe(true);
      expect(priceBandSchema.safeParse(2).success).toBe(true);
      expect(priceBandSchema.safeParse(3).success).toBe(true);
      expect(priceBandSchema.safeParse(4).success).toBe(true);
      expect(priceBandSchema.safeParse(0).success).toBe(false);
      expect(priceBandSchema.safeParse(5).success).toBe(false);
      expect(priceBandSchema.safeParse(-1).success).toBe(false);
      expect(priceBandSchema.safeParse(2.5).success).toBe(false);
      expect(priceBandSchema.safeParse('1').success).toBe(false);
    });

    it('validates categorySchema for all 11 drink and food categories', () => {
      const categories = [
        'beer',
        'whisky',
        'vodka',
        'rum',
        'gin',
        'tequila',
        'wine',
        'cocktail',
        'mocktail',
        'food',
        'other',
      ];
      categories.forEach((cat) => {
        expect(categorySchema.safeParse(cat).success).toBe(true);
      });
      expect(categorySchema.safeParse('soda').success).toBe(false);
      expect(categorySchema.safeParse('cider').success).toBe(false);
      expect(categorySchema.safeParse('champagne').success).toBe(false);
      expect(categorySchema.safeParse('').success).toBe(false);
    });

    it('validates servingSchema and servingTypeSchema alias', () => {
      const servings = [
        'pint',
        'bottle',
        'peg30',
        'peg60',
        'glass',
        'jug',
        'tower',
        'item',
      ];
      servings.forEach((s) => {
        expect(servingSchema.safeParse(s).success).toBe(true);
        expect(servingTypeSchema.safeParse(s).success).toBe(true);
      });
      expect(servingSchema.safeParse('can').success).toBe(false);
      expect(servingSchema.safeParse('shot').success).toBe(false);
      expect(servingSchema.safeParse('').success).toBe(false);
    });

    it('validates publicationStatusSchema', () => {
      expect(publicationStatusSchema.safeParse('published').success).toBe(true);
      expect(publicationStatusSchema.safeParse('draft').success).toBe(true);
      expect(publicationStatusSchema.safeParse('hidden').success).toBe(true);
      expect(publicationStatusSchema.safeParse('closed').success).toBe(true);
      expect(publicationStatusSchema.safeParse('active').success).toBe(false);
      expect(publicationStatusSchema.safeParse('archived').success).toBe(false);
    });

    it('validates recordStatusSchema', () => {
      expect(recordStatusSchema.safeParse('draft').success).toBe(true);
      expect(recordStatusSchema.safeParse('verified').success).toBe(true);
      expect(recordStatusSchema.safeParse('stale').success).toBe(true);
      expect(recordStatusSchema.safeParse('rejected').success).toBe(true);
      expect(recordStatusSchema.safeParse('pending').success).toBe(false);
    });

    it('validates happyRuleTypeSchema', () => {
      expect(happyRuleTypeSchema.safeParse('flat_price').success).toBe(true);
      expect(happyRuleTypeSchema.safeParse('percent_off').success).toBe(true);
      expect(happyRuleTypeSchema.safeParse('bogo').success).toBe(true);
      expect(happyRuleTypeSchema.safeParse('info_only').success).toBe(true);
      expect(happyRuleTypeSchema.safeParse('discount').success).toBe(false);
    });

    it('validates tagKindSchema', () => {
      expect(tagKindSchema.safeParse('vibe').success).toBe(true);
      expect(tagKindSchema.safeParse('feature').success).toBe(true);
      expect(tagKindSchema.safeParse('music').success).toBe(true);
      expect(tagKindSchema.safeParse('crowd').success).toBe(true);
      expect(tagKindSchema.safeParse('offer').success).toBe(true);
      expect(tagKindSchema.safeParse('drink').success).toBe(false);
    });

    it('validates dryDayScopeSchema', () => {
      expect(dryDayScopeSchema.safeParse('mumbai').success).toBe(true);
      expect(dryDayScopeSchema.safeParse('maharashtra').success).toBe(true);
      expect(dryDayScopeSchema.safeParse('india').success).toBe(false);
    });

    it('validates correctionStatusSchema', () => {
      expect(correctionStatusSchema.safeParse('pending').success).toBe(true);
      expect(correctionStatusSchema.safeParse('accepted').success).toBe(true);
      expect(correctionStatusSchema.safeParse('rejected').success).toBe(true);
      expect(correctionStatusSchema.safeParse('spam').success).toBe(true);
      expect(correctionStatusSchema.safeParse('approved').success).toBe(false);
    });
  });

  describe('Numeric Constraints & Currency (Rule G8)', () => {
    it('validates inrPriceSchema: accepts non-negative integers, rejects negatives and floats', () => {
      expect(inrPriceSchema.safeParse(0).success).toBe(true);
      expect(inrPriceSchema.safeParse(150).success).toBe(true);
      expect(inrPriceSchema.safeParse(2500).success).toBe(true);
      expect(inrPriceSchema.safeParse(-1).success).toBe(false);
      expect(inrPriceSchema.safeParse(-150).success).toBe(false);
      expect(inrPriceSchema.safeParse(99.99).success).toBe(false);
      expect(inrPriceSchema.safeParse('150').success).toBe(false);
      expect(inrPriceSchema.safeParse(null).success).toBe(false);
      expect(inrPriceSchema.safeParse(NaN).success).toBe(false);
      expect(inrPriceSchema.safeParse(Infinity).success).toBe(false);
    });

    it('validates openMinSchema: accepts 0 <= open_min < 1440', () => {
      expect(openMinSchema.safeParse(0).success).toBe(true);
      expect(openMinSchema.safeParse(720).success).toBe(true);
      expect(openMinSchema.safeParse(1439).success).toBe(true);
      expect(openMinSchema.safeParse(-1).success).toBe(false);
      expect(openMinSchema.safeParse(1440).success).toBe(false);
      expect(openMinSchema.safeParse(1530).success).toBe(false);
      expect(openMinSchema.safeParse(720.5).success).toBe(false);
      expect(openMinSchema.safeParse('720').success).toBe(false);
    });

    it('validates closeMinSchema: accepts close_min >= 0 including past midnight', () => {
      expect(closeMinSchema.safeParse(0).success).toBe(true);
      expect(closeMinSchema.safeParse(1439).success).toBe(true);
      expect(closeMinSchema.safeParse(1440).success).toBe(true);
      expect(closeMinSchema.safeParse(1530).success).toBe(true); // 01:30 AM
      expect(closeMinSchema.safeParse(1680).success).toBe(true); // 04:00 AM
      expect(closeMinSchema.safeParse(-1).success).toBe(false);
      expect(closeMinSchema.safeParse(1530.5).success).toBe(false);
      expect(closeMinSchema.safeParse('1530').success).toBe(false);
    });

    it('validates dowSchema: accepts integer 0..6', () => {
      for (let i = 0; i <= 6; i++) {
        expect(dowSchema.safeParse(i).success).toBe(true);
      }
      expect(dowSchema.safeParse(-1).success).toBe(false);
      expect(dowSchema.safeParse(7).success).toBe(false);
      expect(dowSchema.safeParse(3.5).success).toBe(false);
      expect(dowSchema.safeParse('0').success).toBe(false);
    });

    it('validates dowMaskSchema: accepts integer 1..127', () => {
      expect(dowMaskSchema.safeParse(1).success).toBe(true);
      expect(dowMaskSchema.safeParse(31).success).toBe(true); // Mon-Fri
      expect(dowMaskSchema.safeParse(96).success).toBe(true); // Sat-Sun
      expect(dowMaskSchema.safeParse(127).success).toBe(true); // All 7 days
      expect(dowMaskSchema.safeParse(0).success).toBe(false);
      expect(dowMaskSchema.safeParse(-1).success).toBe(false);
      expect(dowMaskSchema.safeParse(128).success).toBe(false);
      expect(dowMaskSchema.safeParse(255).success).toBe(false);
      expect(dowMaskSchema.safeParse(31.5).success).toBe(false);
    });
  });

  describe('Timestamps & Dates (Rule G8)', () => {
    it('validates isoUtcTimestampSchema: accepts UTC ISO 8601 strings, rejects non-UTC offsets and invalid dates', () => {
      expect(isoUtcTimestampSchema.safeParse('2026-11-20T12:00:00Z').success).toBe(true);
      expect(isoUtcTimestampSchema.safeParse('2026-11-20T12:00:00.000Z').success).toBe(true);
      expect(isoUtcTimestampSchema.safeParse('2026-11-20T12:00:00.123456Z').success).toBe(true);
      expect(isoUtcTimestampSchema.safeParse('2026-11-20T12:00:00+00:00').success).toBe(true);
      expect(isoUtcTimestampSchema.safeParse('2024-02-29T23:59:59Z').success).toBe(true); // Leap year

      // Rejects non-UTC offsets
      expect(isoUtcTimestampSchema.safeParse('2026-11-20T12:00:00+05:30').success).toBe(false);
      expect(isoUtcTimestampSchema.safeParse('2026-11-20T12:00:00-05:00').success).toBe(false);

      // Rejects rollover/invalid calendar dates
      expect(isoUtcTimestampSchema.safeParse('2026-02-30T12:00:00Z').success).toBe(false);
      expect(isoUtcTimestampSchema.safeParse('2025-02-29T12:00:00Z').success).toBe(false);
      expect(isoUtcTimestampSchema.safeParse('2026-13-01T12:00:00Z').success).toBe(false);

      // Rejects malformed strings
      expect(isoUtcTimestampSchema.safeParse('2026-11-20').success).toBe(false);
      expect(isoUtcTimestampSchema.safeParse('not-a-timestamp').success).toBe(false);
      expect(isoUtcTimestampSchema.safeParse('').success).toBe(false);
      expect(isoUtcTimestampSchema.safeParse(null).success).toBe(false);
    });

    it('validates dateStringSchema: accepts YYYY-MM-DD calendar dates', () => {
      expect(dateStringSchema.safeParse('2026-11-20').success).toBe(true);
      expect(dateStringSchema.safeParse('2024-02-29').success).toBe(true);
      expect(dateStringSchema.safeParse('2026-01-01').success).toBe(true);

      // Rejects invalid dates
      expect(dateStringSchema.safeParse('2026-02-30').success).toBe(false);
      expect(dateStringSchema.safeParse('2025-02-29').success).toBe(false);
      expect(dateStringSchema.safeParse('2026-13-01').success).toBe(false);
      expect(dateStringSchema.safeParse('2026-00-10').success).toBe(false);
      expect(dateStringSchema.safeParse('2026/11/20').success).toBe(false);
      expect(dateStringSchema.safeParse('20-11-2026').success).toBe(false);
      expect(dateStringSchema.safeParse('not-a-date').success).toBe(false);
    });
  });

  describe('Happy Hour Rule Schemas', () => {
    it('validates flatPriceRuleSchema', () => {
      expect(flatPriceRuleSchema.safeParse({ type: 'flat_price', price_inr: 199 }).success).toBe(true);
      expect(flatPriceRuleSchema.safeParse({ type: 'flat_price', price_inr: 0 }).success).toBe(true);
      expect(flatPriceRuleSchema.safeParse({ type: 'flat_price', price_inr: -10 }).success).toBe(false);
      expect(flatPriceRuleSchema.safeParse({ type: 'flat_price', price_inr: 199.5 }).success).toBe(false);
    });

    it('validates percentOffRuleSchema', () => {
      expect(percentOffRuleSchema.safeParse({ type: 'percent_off', percent: 20 }).success).toBe(true);
      expect(percentOffRuleSchema.safeParse({ type: 'percent_off', percent: 0 }).success).toBe(true);
      expect(percentOffRuleSchema.safeParse({ type: 'percent_off', percent: 100 }).success).toBe(true);
      expect(percentOffRuleSchema.safeParse({ type: 'percent_off', percent: -5 }).success).toBe(false);
      expect(percentOffRuleSchema.safeParse({ type: 'percent_off', percent: 105 }).success).toBe(false);
    });

    it('validates bogoRuleSchema', () => {
      expect(bogoRuleSchema.safeParse({ type: 'bogo' }).success).toBe(true);
      expect(bogoRuleSchema.safeParse({ type: 'other' }).success).toBe(false);
    });

    it('validates infoOnlyRuleSchema', () => {
      expect(infoOnlyRuleSchema.safeParse({ type: 'info_only', description: 'See board' }).success).toBe(true);
      expect(infoOnlyRuleSchema.safeParse({ type: 'info_only' }).success).toBe(true);
      expect(infoOnlyRuleSchema.safeParse({ type: 'bogo' }).success).toBe(false);
    });

    it('validates happyRuleSchema discriminated union', () => {
      expect(happyRuleSchema.safeParse({ type: 'flat_price', price_inr: 299 }).success).toBe(true);
      expect(happyRuleSchema.safeParse({ type: 'percent_off', percent: 50 }).success).toBe(true);
      expect(happyRuleSchema.safeParse({ type: 'bogo' }).success).toBe(true);
      expect(happyRuleSchema.safeParse({ type: 'info_only' }).success).toBe(true);
      expect(happyRuleSchema.safeParse({ type: 'unsupported' }).success).toBe(false);
    });

    it('validates parseHappyRule and safeParseHappyRule', () => {
      const parsed = parseHappyRule({ type: 'bogo' });
      expect(parsed.type).toBe('bogo');

      const safeOk = safeParseHappyRule({ type: 'flat_price', price_inr: 150 });
      expect(safeOk.success).toBe(true);

      const safeErr = safeParseHappyRule({ type: 'flat_price', price_inr: -50 });
      expect(safeErr.success).toBe(false);
    });

    it('validates parseHappyRuleJson and safeParseHappyRuleJson', () => {
      const jsonStr = JSON.stringify({ type: 'percent_off', percent: 25 });
      const parsed = parseHappyRuleJson(jsonStr);
      expect(parsed.type).toBe('percent_off');

      const safeOk = safeParseHappyRuleJson(jsonStr);
      expect(safeOk.success).toBe(true);

      const malformedJson = safeParseHappyRuleJson('{invalid');
      expect(malformedJson.success).toBe(false);

      const invalidSchemaJson = safeParseHappyRuleJson(JSON.stringify({ type: 'invalid_type' }));
      expect(invalidSchemaJson.success).toBe(false);
    });
  });

  describe('Tags & Zones Schemas', () => {
    it('validates tagSchema', () => {
      expect(tagSchema.safeParse({ id: 'craft_beer', label: 'Craft Beer', kind: 'offer' }).success).toBe(true);
      expect(tagSchema.safeParse({ id: 'rooftop', label: 'Rooftop' }).success).toBe(true);
      expect(tagSchema.safeParse({ id: '', label: 'Label' }).success).toBe(false);
      expect(tagSchema.safeParse({ id: 'tag', label: '' }).success).toBe(false);
      expect(tagSchema.safeParse({ id: 'tag', label: 'Label', kind: 'invalid' }).success).toBe(false);
    });

    it('validates zoneSchema', () => {
      const validZone = {
        id: 'bandra',
        name: 'Bandra',
        grp: 'Western Suburbs',
        center_lat: 19.0596,
        center_lng: 72.8295,
        status: 'live',
        polygon_geojson: null,
      };
      expect(zoneSchema.safeParse(validZone).success).toBe(true);
      expect(zoneSchema.safeParse({ ...validZone, center_lat: 95 }).success).toBe(false);
      expect(zoneSchema.safeParse({ ...validZone, center_lng: -185 }).success).toBe(false);
      expect(zoneSchema.safeParse({ ...validZone, status: 'unknown' }).success).toBe(false);
      expect(zoneSchema.safeParse({ ...validZone, id: '' }).success).toBe(false);
    });

    it('validates parseZone and safeParseZone with mock zones', () => {
      expect(MOCK_ZONES.length).toBe(16);
      MOCK_ZONES.forEach((z) => {
        const parsed = parseZone(z);
        expect(parsed.id).toBe(z.id);
        expect(safeParseZone(z).success).toBe(true);
      });
    });
  });

  describe('Hours, Menu Items & Happy Hours', () => {
    it('validates venueHoursBlockSchema', () => {
      const validBlock = {
        dow: 0,
        open_min: 720,
        close_min: 1530,
        source_type: 'test',
        verified_at: '2026-11-20T12:00:00.000Z',
      };
      expect(venueHoursBlockSchema.safeParse(validBlock).success).toBe(true);
      expect(parseVenueHoursBlock(validBlock).dow).toBe(0);
      expect(safeParseVenueHoursBlock(validBlock).success).toBe(true);

      expect(venueHoursBlockSchema.safeParse({ ...validBlock, dow: 7 }).success).toBe(false);
      expect(venueHoursBlockSchema.safeParse({ ...validBlock, open_min: 1440 }).success).toBe(false);
      expect(venueHoursBlockSchema.safeParse({ ...validBlock, close_min: -1 }).success).toBe(false);
      expect(venueHoursBlockSchema.safeParse({ ...validBlock, verified_at: 'bad-date' }).success).toBe(false);
    });

    it('validates menuItemSchema with boolean and numeric tax inclusion flags', () => {
      const validItem = {
        id: 'item_1',
        category: 'beer',
        name: 'Craft IPA Pint',
        brand: 'Brewery',
        serving: 'pint',
        volume_ml: 473,
        price_inr: 450,
        price_includes_tax: false,
        is_signature: true,
        verified_at: '2026-11-20T12:00:00.000Z',
      };
      expect(menuItemSchema.safeParse(validItem).success).toBe(true);
      expect(parseMenuItem(validItem).id).toBe('item_1');
      expect(safeParseMenuItem(validItem).success).toBe(true);

      // Coerces 0 and 1 integer flags to boolean
      const parsedWithInts = menuItemSchema.parse({
        ...validItem,
        price_includes_tax: 1,
        is_signature: 0,
      });
      expect(parsedWithInts.price_includes_tax).toBe(true);
      expect(parsedWithInts.is_signature).toBe(false);

      // Rejects invalid values
      expect(menuItemSchema.safeParse({ ...validItem, price_inr: -50 }).success).toBe(false);
      expect(menuItemSchema.safeParse({ ...validItem, category: 'champagne' }).success).toBe(false);
      expect(menuItemSchema.safeParse({ ...validItem, name: '' }).success).toBe(false);
      expect(menuItemSchema.safeParse({ ...validItem, confidence: 1.5 }).success).toBe(false);
      expect(menuItemSchema.safeParse({ ...validItem, volume_ml: -100 }).success).toBe(false);
    });

    it('validates happyHourSchema', () => {
      const validHh = {
        id: 'hh_1',
        dow_mask: 31,
        start_min: 960,
        end_min: 1200,
        rule_type: 'bogo',
        rule_json: '{"type":"bogo"}',
        summary: 'BOGO on all craft drafts Mon-Fri',
        applies_category: 'beer',
        verified_at: '2026-11-20T12:00:00.000Z',
      };
      expect(happyHourSchema.safeParse(validHh).success).toBe(true);
      expect(parseHappyHour(validHh).id).toBe('hh_1');
      expect(safeParseHappyHour(validHh).success).toBe(true);

      expect(happyHourSchema.safeParse({ ...validHh, dow_mask: 0 }).success).toBe(false);
      expect(happyHourSchema.safeParse({ ...validHh, dow_mask: 128 }).success).toBe(false);
      expect(happyHourSchema.safeParse({ ...validHh, start_min: 1440 }).success).toBe(false);
      expect(happyHourSchema.safeParse({ ...validHh, end_min: -1 }).success).toBe(false);
      expect(happyHourSchema.safeParse({ ...validHh, rule_type: 'bad_rule' }).success).toBe(false);
      expect(happyHourSchema.safeParse({ ...validHh, summary: '' }).success).toBe(false);
    });
  });

  describe('Full Venue Entity & Fixtures Validation', () => {
    it('validates venueSchema and parses all 25 mock venues in fixtures/venues.json', () => {
      expect(MOCK_VENUES.length).toBe(25);
      MOCK_VENUES.forEach((v) => {
        const parsed = parseVenue(v);
        expect(parsed.id).toBe(v.id);
        expect(parsed.name).toBe(v.name);
        expect(safeParseVenue(v).success).toBe(true);
      });
    });

    it('rejects venueSchema with invalid fields', () => {
      const sample = MOCK_VENUES[0];
      expect(venueSchema.safeParse({ ...sample, lat: 95 }).success).toBe(false);
      expect(venueSchema.safeParse({ ...sample, lng: -185 }).success).toBe(false);
      expect(venueSchema.safeParse({ ...sample, price_band: 5 }).success).toBe(false);
      expect(venueSchema.safeParse({ ...sample, cost_for_two_inr: -100 }).success).toBe(false);
      expect(venueSchema.safeParse({ ...sample, status: 'archived' }).success).toBe(false);
      expect(venueSchema.safeParse({ ...sample, tax_profile: 'unsupported' }).success).toBe(false);
      expect(venueSchema.safeParse({ ...sample, type: 'disco' }).success).toBe(false);
      expect(venueSchema.safeParse({ ...sample, id: '' }).success).toBe(false);
    });
  });

  describe('API Contracts & Response Schemas (Roadmap §6.1)', () => {
    describe('IndexResponse Contract (GET /api/index)', () => {
      it('validates indexHourIntervalSchema and indexVenueHoursSchema', () => {
        expect(indexHourIntervalSchema.safeParse([720, 1530]).success).toBe(true);
        expect(indexHourIntervalSchema.safeParse([-1, 1530]).success).toBe(false);
        expect(indexHourIntervalSchema.safeParse([1440, 1530]).success).toBe(false);
        expect(indexHourIntervalSchema.safeParse([720, -1]).success).toBe(false);

        // Exactly 7 days for DOW 0..6
        const validHours = [[], [[720, 1530]], [], [], [], [], []];
        expect(indexVenueHoursSchema.safeParse(validHours).success).toBe(true);
        expect(indexVenueHoursSchema.safeParse(null).success).toBe(true);

        // Rejects arrays with length != 7
        expect(indexVenueHoursSchema.safeParse([[], [], [], [], [], []]).success).toBe(false);
        expect(indexVenueHoursSchema.safeParse([[], [], [], [], [], [], [], []]).success).toBe(false);
      });

      it('validates indexVenueSchema', () => {
        const sampleIndex = getMockIndexResponse().venues[0];
        expect(indexVenueSchema.safeParse(sampleIndex).success).toBe(true);

        expect(indexVenueSchema.safeParse({ ...sampleIndex, pb: 5 }).success).toBe(false);
        expect(indexVenueSchema.safeParse({ ...sampleIndex, vd: 'not-utc' }).success).toBe(false);
        expect(indexVenueSchema.safeParse({ ...sampleIndex, t: 'unsupported' }).success).toBe(false);
      });

      it('validates parseIndexResponse and safeParseIndexResponse with mock index', () => {
        const mockIndex = getMockIndexResponse();
        expect(indexResponseSchema.safeParse(mockIndex).success).toBe(true);
        const parsed = parseIndexResponse(mockIndex);
        expect(parsed.dataVersion).toBe(mockIndex.dataVersion);
        expect(parsed.zones.length).toBe(16);
        expect(parsed.venues.length).toBe(25);

        const safeRes = safeParseIndexResponse(mockIndex);
        expect(safeRes.success).toBe(true);

        const safeErr = safeParseIndexResponse({ ...mockIndex, dataVersion: 0 });
        expect(safeErr.success).toBe(false);
      });
    });

    describe('ZoneResponse Contract (GET /api/zones/:id)', () => {
      it('validates zoneDetailMenuSchema', () => {
        const validMenu = {
          id: 'menu_1',
          cat: 'beer',
          name: 'Pint',
          serving: 'pint',
          volumeMl: 500,
          priceInr: 350,
          inclTax: false,
          signature: true,
          verifiedAt: '2026-11-20T12:00:00.000Z',
        };
        expect(zoneDetailMenuSchema.safeParse(validMenu).success).toBe(true);

        // Coerces 0/1 integers
        const coerced = zoneDetailMenuSchema.parse({
          ...validMenu,
          inclTax: 1,
          signature: 0,
        });
        expect(coerced.inclTax).toBe(true);
        expect(coerced.signature).toBe(false);

        expect(zoneDetailMenuSchema.safeParse({ ...validMenu, priceInr: -1 }).success).toBe(false);
        expect(zoneDetailMenuSchema.safeParse({ ...validMenu, cat: 'invalid' }).success).toBe(false);
      });

      it('validates zoneDetailHappyHourSchema', () => {
        const validHh = {
          dowMask: 31,
          start: 960,
          end: 1200,
          rule: { type: 'bogo' as const },
          summary: 'BOGO Happy Hour',
        };
        expect(zoneDetailHappyHourSchema.safeParse(validHh).success).toBe(true);
        expect(zoneDetailHappyHourSchema.safeParse({ ...validHh, dowMask: 0 }).success).toBe(false);
        expect(zoneDetailHappyHourSchema.safeParse({ ...validHh, summary: '' }).success).toBe(false);
      });

      it('validates zoneDetailVenueSchema', () => {
        const mockZone = getMockZoneResponse('bandra');
        expect(mockZone).not.toBeNull();
        const sampleVenue = mockZone!.venues[0];
        expect(zoneDetailVenueSchema.safeParse(sampleVenue).success).toBe(true);
        expect(zoneDetailVenueSchema.safeParse({ ...sampleVenue, costForTwoInr: -50 }).success).toBe(false);
      });

      it('validates parseZoneResponse and safeParseZoneResponse with mock zone data', () => {
        const mockZone = getMockZoneResponse('bandra');
        expect(mockZone).not.toBeNull();
        expect(zoneResponseSchema.safeParse(mockZone!).success).toBe(true);
        const parsed = parseZoneResponse(mockZone!);
        expect(parsed.zoneId).toBe('bandra');
        expect(parsed.venues.length).toBeGreaterThan(0);

        const safeRes = safeParseZoneResponse(mockZone!);
        expect(safeRes.success).toBe(true);

        const safeErr = safeParseZoneResponse({ ...mockZone!, zoneId: '' });
        expect(safeErr.success).toBe(false);
      });
    });

    describe('DryDaysResponse Contract (GET /api/dry-days)', () => {
      it('validates dryDayItemSchema', () => {
        const validDay = {
          date: '2026-01-26',
          scope: 'maharashtra',
          note: 'Republic Day',
          sourceUrl: 'https://state.gov.in/dry-days',
        };
        expect(dryDayItemSchema.safeParse(validDay).success).toBe(true);
        expect(dryDayItemSchema.safeParse({ ...validDay, date: 'bad-date' }).success).toBe(false);
        expect(dryDayItemSchema.safeParse({ ...validDay, scope: 'delhi' }).success).toBe(false);
      });

      it('validates parseDryDaysResponse and safeParseDryDaysResponse', () => {
        const mockDryDays = getMockDryDaysResponse();
        expect(dryDaysResponseSchema.safeParse(mockDryDays).success).toBe(true);
        const parsed = parseDryDaysResponse(mockDryDays);
        expect(parsed.dataVersion).toBe(mockDryDays.dataVersion);
        expect(parsed.dryDays.length).toBeGreaterThan(0);

        const safeRes = safeParseDryDaysResponse(mockDryDays);
        expect(safeRes.success).toBe(true);

        const safeErr = safeParseDryDaysResponse({ ...mockDryDays, dataVersion: -1 });
        expect(safeErr.success).toBe(false);
      });
    });

    describe('MetaResponse Contract (GET /api/meta)', () => {
      it('validates metaResponseSchema with minimal and extended metadata', () => {
        const minimal = {
          dataVersion: 1,
          builtAt: '2026-11-20T12:00:00.000Z',
        };
        expect(metaResponseSchema.safeParse(minimal).success).toBe(true);

        const extended = {
          dataVersion: 2,
          builtAt: '2026-11-20T12:00:00.000Z',
          zonesCount: 16,
          venuesCount: 25,
          sha: 'a1b2c3d4e5f6',
        };
        expect(metaResponseSchema.safeParse(extended).success).toBe(true);

        expect(metaResponseSchema.safeParse({ ...minimal, dataVersion: 0 }).success).toBe(false);
        expect(metaResponseSchema.safeParse({ ...minimal, builtAt: 'not-utc' }).success).toBe(false);
      });

      it('validates parseMetaResponse and safeParseMetaResponse', () => {
        const validMeta = {
          dataVersion: 1,
          builtAt: '2026-11-20T12:00:00.000Z',
          zonesCount: 16,
          venuesCount: 25,
        };
        const parsed = parseMetaResponse(validMeta);
        expect(parsed.dataVersion).toBe(1);
        expect(parsed.zonesCount).toBe(16);

        expect(safeParseMetaResponse(validMeta).success).toBe(true);
        expect(safeParseMetaResponse({ ...validMeta, dataVersion: -1 }).success).toBe(false);
      });
    });

    describe('Community Corrections Schema', () => {
      it('validates correctionSchema', () => {
        const validCorrection = {
          venue_id: 'mock_v_b01',
          field: 'cost_for_two_inr',
          proposed_json: '{"value": 1800}',
          note: 'Menu prices updated last week',
          contact: 'user@example.com',
          status: 'pending',
          created_at: '2026-11-20T12:00:00.000Z',
          ip_hash: 'hash123',
        };
        expect(correctionSchema.safeParse(validCorrection).success).toBe(true);
        const parsed = parseCorrection(validCorrection);
        expect(parsed.venue_id).toBe('mock_v_b01');
        expect(safeParseCorrection(validCorrection).success).toBe(true);

        expect(correctionSchema.safeParse({ ...validCorrection, venue_id: '' }).success).toBe(false);
        expect(correctionSchema.safeParse({ ...validCorrection, field: '' }).success).toBe(false);
        expect(correctionSchema.safeParse({ ...validCorrection, proposed_json: '' }).success).toBe(false);
        expect(correctionSchema.safeParse({ ...validCorrection, status: 'invalid' }).success).toBe(false);
        expect(safeParseCorrection({ ...validCorrection, venue_id: '' }).success).toBe(false);
      });

      it('validates correctionFieldSchema', () => {
        expect(correctionFieldSchema.safeParse('price').success).toBe(true);
        expect(correctionFieldSchema.safeParse('hours').success).toBe(true);
        expect(correctionFieldSchema.safeParse('closed').success).toBe(true);
        expect(correctionFieldSchema.safeParse('happy_hour').success).toBe(true);
        expect(correctionFieldSchema.safeParse('other').success).toBe(true);
        expect(correctionFieldSchema.safeParse('invalid_field').success).toBe(false);
      });

      it('validates correctionSubmissionSchema with camelCase and snake_case', () => {
        const validCamel = {
          venueId: 'v1',
          field: 'price',
          proposedValue: '₹300',
          turnstileToken: 'token123',
          note: 'Saw menu yesterday',
          contact: 'user@example.com',
        };
        expect(correctionSubmissionSchema.safeParse(validCamel).success).toBe(true);
        const parsed = parseCorrectionSubmission(validCamel);
        expect(parsed.venueId).toBe('v1');
        expect(safeParseCorrectionSubmission(validCamel).success).toBe(true);

        const validSnake = {
          venue_id: 'v2',
          field: 'hours',
          proposed_json: '{"open": 720}',
          'cf-turnstile-response': 'token456',
        };
        expect(correctionSubmissionSchema.safeParse(validSnake).success).toBe(true);

        // Rejections
        expect(correctionSubmissionSchema.safeParse({ ...validCamel, venueId: undefined }).success).toBe(false);
        expect(correctionSubmissionSchema.safeParse({ ...validCamel, field: '' }).success).toBe(false);
        expect(correctionSubmissionSchema.safeParse({ ...validCamel, proposedValue: undefined }).success).toBe(false);
        expect(correctionSubmissionSchema.safeParse({ ...validCamel, turnstileToken: undefined }).success).toBe(false);
        expect(correctionSubmissionSchema.safeParse({ ...validCamel, note: 'a'.repeat(1001) }).success).toBe(false);
      });

      it('validates correctionResponseSchema', () => {
        const validResponse = {
          success: true,
          id: 'corr_123',
          status: 'pending',
          message: 'Correction submitted',
        };
        expect(correctionResponseSchema.safeParse(validResponse).success).toBe(true);
        const parsed = parseCorrectionResponse(validResponse);
        expect(parsed.id).toBe('corr_123');
        expect(safeParseCorrectionResponse(validResponse).success).toBe(true);

        expect(correctionResponseSchema.safeParse({ ...validResponse, status: 'approved' }).success).toBe(false);
        expect(correctionResponseSchema.safeParse({ ...validResponse, id: '' }).success).toBe(false);
      });
    });
  });
});
