import { describe, it, expect } from 'vitest';
import {
  MOCK_ZONES,
  MOCK_VENUES,
  FIXTURE_DATA_VERSION,
  getMockIndexResponse,
  getMockZoneResponse,
  getAllMockZoneResponses,
  getMockVenueById,
  getMockVenuesByZone,
  getMockZoneById,
  getMockDryDaysResponse,
  parseHappyRule,
} from './index';

describe('Offline Fixtures Dataset (v0.2.3)', () => {
  describe('Zones Fixture (zones.json)', () => {
    it('contains exactly 16 zone metadata entries', () => {
      expect(MOCK_ZONES).toHaveLength(16);
    });

    it('contains all required MMR coverage zones', () => {
      const zoneIds = MOCK_ZONES.map((z) => z.id);
      const expectedZones = [
        'thane',
        'mulund',
        'bhandup',
        'ghatkopar',
        'kurla',
        'vidyavihar',
        'powai',
        'sakinaka',
        'bkc',
        'bandra',
        'andheri',
        'dn-nagar',
        'versova',
        'lower-parel',
        'worli',
        'colaba',
      ];

      for (const expected of expectedZones) {
        expect(zoneIds).toContain(expected);
      }
    });

    it('has unique zone identifiers', () => {
      const ids = MOCK_ZONES.map((z) => z.id);
      const uniqueIds = new Set(ids);
      expect(uniqueIds.size).toBe(ids.length);
    });

    it('has valid coordinates and metadata for each zone', () => {
      for (const zone of MOCK_ZONES) {
        expect(zone.id).toBeTruthy();
        expect(zone.name).toBeTruthy();
        expect(zone.grp).toBeTruthy();
        expect(zone.center_lat).toBeGreaterThanOrEqual(18.8);
        expect(zone.center_lat).toBeLessThanOrEqual(19.4);
        expect(zone.center_lng).toBeGreaterThanOrEqual(72.7);
        expect(zone.center_lng).toBeLessThanOrEqual(73.1);
        expect(zone.status).toBe('live');
      }
    });
  });

  describe('Venues Fixture (venues.json)', () => {
    it('contains at least 20 mock venues', () => {
      expect(MOCK_VENUES.length).toBeGreaterThanOrEqual(20);
    });

    it('covers major nightlife hubs including Bandra, Lower Parel, Andheri, and Powai', () => {
      const coveredZones = new Set(MOCK_VENUES.map((v) => v.zone_id));
      expect(coveredZones.has('bandra')).toBe(true);
      expect(coveredZones.has('lower-parel')).toBe(true);
      expect(coveredZones.has('andheri')).toBe(true);
      expect(coveredZones.has('powai')).toBe(true);
    });

    it('uses obviously fake identifiers and test tags to prevent confusion with scraped data (G1)', () => {
      for (const venue of MOCK_VENUES) {
        expect(venue.id).toMatch(/^mock_v_/);
        expect(venue.name).toMatch(/Mock/i);
        const tagIds = venue.tags.map((t) => t.id);
        expect(tagIds).toContain('mock_test_tag');
        if (venue.website) {
          expect(venue.website).toMatch(/example\.com/);
        }
      }
    });

    it('enforces integer INR currency for all prices and cost for two (G8)', () => {
      for (const venue of MOCK_VENUES) {
        if (venue.cost_for_two_inr !== null) {
          expect(Number.isInteger(venue.cost_for_two_inr)).toBe(true);
          expect(venue.cost_for_two_inr).toBeGreaterThan(0);
        }

        for (const item of venue.menu) {
          expect(Number.isInteger(item.price_inr)).toBe(true);
          expect(item.price_inr).toBeGreaterThan(0);
        }
      }
    });

    it('provides diverse price brackets across the mock dataset', () => {
      const allPrices = MOCK_VENUES.flatMap((v) => v.menu.map((m) => m.price_inr));

      const hasBudget = allPrices.some((p) => p <= 200); // e.g. ₹120, ₹150, ₹180
      const hasMid = allPrices.some((p) => p >= 300 && p <= 500); // e.g. ₹350, ₹420
      const hasPremium = allPrices.some((p) => p >= 600 && p <= 900); // e.g. ₹650, ₹850
      const hasLuxury = allPrices.some((p) => p >= 1000); // e.g. ₹1100, ₹1400

      expect(hasBudget).toBe(true);
      expect(hasMid).toBe(true);
      expect(hasPremium).toBe(true);
      expect(hasLuxury).toBe(true);
    });

    it('features varied tax profiles (standalone, star_hotel, unknown)', () => {
      const profiles = new Set(MOCK_VENUES.map((v) => v.tax_profile));
      expect(profiles.has('standalone')).toBe(true);
      expect(profiles.has('star_hotel')).toBe(true);
      expect(profiles.has('unknown')).toBe(true);
    });

    it('provides diverse test cases including signature drinks', () => {
      const venuesWithSignature = MOCK_VENUES.filter((v) =>
        v.menu.some((m) => m.is_signature),
      );
      expect(venuesWithSignature.length).toBeGreaterThanOrEqual(15);
    });

    it('provides diverse operating hours including after-midnight closes and early closes', () => {
      const allHours = MOCK_VENUES.flatMap((v) => v.hours);
      expect(allHours.length).toBeGreaterThan(0);

      // Check valid minutes from 00:00 (Asia/Kolkata)
      for (const h of allHours) {
        expect(h.open_min).toBeGreaterThanOrEqual(0);
        expect(h.open_min).toBeLessThan(1440);
        expect(h.close_min).toBeGreaterThan(h.open_min);
      }

      // Past-midnight closes (> 1440, e.g. 1530 for 01:30 AM)
      const hasLateNight = allHours.some((h) => h.close_min > 1440);
      expect(hasLateNight).toBe(true);

      // Early close before midnight (<= 1440) for testing closing soon
      const hasEarlyClose = allHours.some((h) => h.close_min <= 1440);
      expect(hasEarlyClose).toBe(true);
    });

    it('provides diverse happy hour rules (bogo, flat_price, percent_off, info_only)', () => {
      const allHH = MOCK_VENUES.flatMap((v) => v.happy_hours);
      expect(allHH.length).toBeGreaterThan(0);

      const ruleTypes = new Set(allHH.map((h) => h.rule_type));
      expect(ruleTypes.has('bogo')).toBe(true);
      expect(ruleTypes.has('flat_price')).toBe(true);
      expect(ruleTypes.has('percent_off')).toBe(true);
      expect(ruleTypes.has('info_only')).toBe(true);

      for (const hh of allHH) {
        expect(hh.dow_mask).toBeGreaterThan(0);
        expect(hh.dow_mask).toBeLessThanOrEqual(127);
        expect(hh.start_min).toBeLessThan(hh.end_min);
        expect(() => JSON.parse(hh.rule_json)).not.toThrow();
      }
    });

    it('contains valid ISO 8601 UTC timestamps on verified facts (G2, G8)', () => {
      for (const venue of MOCK_VENUES) {
        for (const item of venue.menu) {
          expect(new Date(item.verified_at).toISOString()).toBe(item.verified_at);
        }
        for (const hh of venue.happy_hours) {
          expect(new Date(hh.verified_at).toISOString()).toBe(hh.verified_at);
        }
      }
    });
  });

  describe('API Contracts & Helper Functions', () => {
    it('getMockIndexResponse returns conforming IndexResponse', () => {
      const index = getMockIndexResponse();

      expect(index.dataVersion).toBe(FIXTURE_DATA_VERSION);
      expect(new Date(index.builtAt).toISOString()).toBe(index.builtAt);
      expect(index.zones).toHaveLength(16);
      expect(index.venues).toHaveLength(MOCK_VENUES.length);

      const firstVenue = index.venues[0];
      expect(firstVenue).toHaveProperty('id');
      expect(firstVenue).toHaveProperty('z');
      expect(firstVenue).toHaveProperty('n');
      expect(firstVenue).toHaveProperty('t');
      expect(firstVenue).toHaveProperty('lat');
      expect(firstVenue).toHaveProperty('lng');
      expect(firstVenue).toHaveProperty('pb');
      expect(firstVenue).toHaveProperty('h');
      expect(firstVenue).toHaveProperty('hh');
      expect(firstVenue).toHaveProperty('tg');
      expect(firstVenue).toHaveProperty('vd');

      // h should be a 7-element array representing dow 0..6
      if (firstVenue.h) {
        expect(firstVenue.h).toHaveLength(7);
      }
    });

    it('getMockZoneResponse returns conforming ZoneResponse for valid zone', () => {
      const bandraZone = getMockZoneResponse('bandra');
      expect(bandraZone).not.toBeNull();
      if (!bandraZone) return;

      expect(bandraZone.dataVersion).toBe(FIXTURE_DATA_VERSION);
      expect(bandraZone.zoneId).toBe('bandra');
      expect(bandraZone.venues.length).toBeGreaterThan(0);

      const venue = bandraZone.venues[0];
      expect(venue).toHaveProperty('id');
      expect(venue).toHaveProperty('address');
      expect(venue).toHaveProperty('menu');
      expect(venue).toHaveProperty('happyHours');
      expect(venue).toHaveProperty('tags');

      expect(venue.menu.length).toBeGreaterThan(0);
      const menuItem = venue.menu[0];
      expect(menuItem).toHaveProperty('id');
      expect(menuItem).toHaveProperty('cat');
      expect(menuItem).toHaveProperty('name');
      expect(menuItem).toHaveProperty('priceInr');
      expect(menuItem).toHaveProperty('signature');
      expect(typeof menuItem.signature).toBe('boolean');
      expect(menuItem).toHaveProperty('verifiedAt');
    });

    it('getMockZoneResponse returns null for non-existent zone', () => {
      const invalidZone = getMockZoneResponse('unknown-zone-xyz');
      expect(invalidZone).toBeNull();
    });

    it('getAllMockZoneResponses maps all 16 zones', () => {
      const allZones = getAllMockZoneResponses();
      expect(Object.keys(allZones)).toHaveLength(16);
      expect(allZones['bandra']).toBeDefined();
      expect(allZones['lower-parel']).toBeDefined();
      expect(allZones['andheri']).toBeDefined();
      expect(allZones['powai']).toBeDefined();
    });

    it('lookup helpers function properly', () => {
      const v = getMockVenueById('mock_v_bandra_craft_taproom');
      expect(v).toBeDefined();
      expect(v?.name).toContain('Mock Bandra Craft Taproom');

      const nonExistent = getMockVenueById('non_existent');
      expect(nonExistent).toBeUndefined();

      const bandraVenues = getMockVenuesByZone('bandra');
      expect(bandraVenues.length).toBeGreaterThanOrEqual(4);

      const zone = getMockZoneById('bandra');
      expect(zone).toBeDefined();
      expect(zone?.name).toBe('Bandra');
    });

    it('parseHappyRule safely parses valid and invalid JSON rules', () => {
      const bogo = parseHappyRule('{"type":"bogo"}', '1+1');
      expect(bogo).toEqual({ type: 'bogo' });

      const flat = parseHappyRule('{"type":"flat_price","price_inr":199}', '199 flat');
      expect(flat).toEqual({ type: 'flat_price', price_inr: 199 });

      const invalid = parseHappyRule('invalid json string', 'Fall back summary');
      expect(invalid).toEqual({ type: 'info_only', description: 'Fall back summary' });
    });

    it('getMockDryDaysResponse returns valid DryDaysResponse contract', () => {
      const dryDays = getMockDryDaysResponse();
      expect(dryDays.dataVersion).toBe(FIXTURE_DATA_VERSION);
      expect(dryDays.dryDays.length).toBeGreaterThan(0);
      for (const d of dryDays.dryDays) {
        expect(d.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(d.scope).toBe('maharashtra');
        expect(d.note).toBeTruthy();
      }
    });

    it('loads synchronously with zero network overhead in local dev', () => {
      const start = performance.now();
      const index = getMockIndexResponse();
      const duration = performance.now() - start;

      expect(index.venues.length).toBeGreaterThan(0);
      expect(duration).toBeLessThan(50); // Synchronous memory load (< 50ms)
    });
  });
});
