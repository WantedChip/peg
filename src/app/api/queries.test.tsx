import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  fetchMeta,
  fetchVenueIndex,
  fetchZoneDetail,
  fetchDryDays,
  submitCorrection,
  fetchHopRoute,
  getFallbackHopRoute,
  ApiError,
  getMockMetaResponse,
} from './client';
import {
  createQueryClient,
  DEFAULT_STALE_TIME,
  DEFAULT_GC_TIME,
} from './queryClient';
import {
  queryKeys,
  useMeta,
  useVenueIndex,
  useZoneDetail,
  useDryDays,
  useSubmitCorrection,
  useHopRoute,
  mergeIndexAndZoneVenues,
  INDEX_STALE_TIME,
  ZONE_STALE_TIME,
  DRY_DAYS_STALE_TIME,
  META_STALE_TIME,
  HOP_ROUTE_STALE_TIME,
} from './queries';
import {
  getMockIndexResponse,
  getMockZoneResponse,
  getMockDryDaysResponse,
  MOCK_VENUES,
} from '../../../fixtures';

describe('client.ts API fetchers', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  describe('fetchMeta', () => {
    it('returns parsed meta response on HTTP 200', async () => {
      const mockMeta = {
        dataVersion: 3,
        builtAt: '2026-11-20T12:00:00.000Z',
        zonesCount: 16,
        venuesCount: 42,
        sha: 'abc1234',
      };

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => mockMeta,
      });

      const result = await fetchMeta({ fallbackOnNetworkError: false });
      expect(result).toEqual(mockMeta);
      expect(globalThis.fetch).toHaveBeenCalledWith(
        '/api/meta',
        expect.objectContaining({ method: 'GET' })
      );
    });

    it('falls back to mock meta response on network failure when fallbackOnNetworkError is true', async () => {
      globalThis.fetch = vi.fn().mockRejectedValue(new Error('Failed to fetch'));

      const result = await fetchMeta({ fallbackOnNetworkError: true });
      expect(result).toEqual(getMockMetaResponse());
    });

    it('throws ApiError on HTTP 500 when fallbackOnNetworkError is false', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        json: async () => ({ error: 'Database error' }),
      });

      await expect(fetchMeta({ fallbackOnNetworkError: false })).rejects.toThrow(
        'Database error'
      );
    });

    it('throws ApiError on schema mismatch when fallbackOnNetworkError is false', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => ({ invalid: 'payload' }),
      });

      await expect(fetchMeta({ fallbackOnNetworkError: false })).rejects.toThrow(
        'Invalid meta response contract schema'
      );
    });
  });

  describe('fetchVenueIndex', () => {
    it('appends ?v= dataVersion query param when provided', async () => {
      const mockIndex = getMockIndexResponse();
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => mockIndex,
      });

      const result = await fetchVenueIndex({ dataVersion: 5 });
      expect(result).toEqual(mockIndex);
      expect(globalThis.fetch).toHaveBeenCalledWith(
        '/api/index?v=5',
        expect.objectContaining({ method: 'GET' })
      );
    });

    it('falls back to mock index response on network error', async () => {
      globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Network connection lost'));

      const result = await fetchVenueIndex({ fallbackOnNetworkError: true });
      expect(result.dataVersion).toBe(getMockIndexResponse().dataVersion);
      expect(result.venues.length).toBeGreaterThan(0);
    });

    it('throws ApiError on 500 when fallbackOnNetworkError is false', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        statusText: 'Server Error',
        json: async () => ({ error: 'D1 unavailable' }),
      });

      await expect(
        fetchVenueIndex({ fallbackOnNetworkError: false })
      ).rejects.toThrow('D1 unavailable');
    });
  });

  describe('fetchZoneDetail', () => {
    it('rejects with ApiError when zoneId is empty or whitespace', async () => {
      await expect(fetchZoneDetail('')).rejects.toThrow('zoneId must not be empty');
      await expect(fetchZoneDetail('   ')).rejects.toThrow('zoneId must not be empty');
    });

    it('fetches zone detail for valid zone and returns parsed payload', async () => {
      const mockZone = getMockZoneResponse('bandra');
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => mockZone,
      });

      const result = await fetchZoneDetail('bandra', { dataVersion: 2 });
      expect(result.zoneId).toBe('bandra');
      expect(result.dataVersion).toBe(mockZone?.dataVersion);
      expect(result.venues.length).toBe(mockZone?.venues.length);
      expect(result.venues[0].id).toBe(mockZone?.venues[0].id);
      expect(result.venues[0].menu[0].name).toBe(mockZone?.venues[0].menu[0].name);
      expect(typeof result.venues[0].menu[0].inclTax).toBe('boolean');
      expect(globalThis.fetch).toHaveBeenCalledWith(
        '/api/zones/bandra?v=2',
        expect.objectContaining({ method: 'GET' })
      );
    });

    it('throws ApiError 404 for non-existent zone when fallback does not contain zone', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        statusText: 'Not Found',
        json: async () => ({ error: 'Zone not found' }),
      });

      await expect(
        fetchZoneDetail('non-existent-zone', { fallbackOnNetworkError: true })
      ).rejects.toThrow('Zone not found');
    });

    it('returns mock zone on network failure when zone exists in mock fixtures', async () => {
      globalThis.fetch = vi.fn().mockRejectedValue(new Error('Connection timed out'));

      const result = await fetchZoneDetail('bandra', {
        fallbackOnNetworkError: true,
      });
      expect(result.zoneId).toBe('bandra');
      expect(result.venues.length).toBeGreaterThan(0);
    });
  });

  describe('fetchDryDays', () => {
    it('fetches dry days and validates response schema', async () => {
      const mockDryDays = getMockDryDaysResponse();
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => mockDryDays,
      });

      const result = await fetchDryDays();
      expect(result).toEqual(mockDryDays);
      expect(globalThis.fetch).toHaveBeenCalledWith(
        '/api/dry-days',
        expect.objectContaining({ method: 'GET' })
      );
    });

    it('falls back to mock dry days on network failure', async () => {
      globalThis.fetch = vi.fn().mockRejectedValue(new Error('Offline'));

      const result = await fetchDryDays({ fallbackOnNetworkError: true });
      expect(result).toEqual(getMockDryDaysResponse());
    });
  });
});

describe('queryClient configuration & caching policies', () => {
  it('creates QueryClient with default staleTime and gcTime', () => {
    const client = createQueryClient();
    const defaults = client.getDefaultOptions().queries;

    expect(defaults?.staleTime).toBe(DEFAULT_STALE_TIME); // 5 minutes
    expect(defaults?.gcTime).toBe(DEFAULT_GC_TIME); // 24 hours
    expect(defaults?.refetchOnWindowFocus).toBe(false);
  });

  it('configures retry policy to suppress retries on 404 Not Found', () => {
    const client = createQueryClient();
    const retryFn = client.getDefaultOptions().queries?.retry;

    expect(typeof retryFn).toBe('function');
    if (typeof retryFn === 'function') {
      const notFoundError = new ApiError('Not found', 404);
      expect(retryFn(0, notFoundError)).toBe(false);

      const serverError = new ApiError('Internal Error', 500);
      expect(retryFn(0, serverError)).toBe(true);
      expect(retryFn(1, serverError)).toBe(true);
      expect(retryFn(2, serverError)).toBe(false);
    }
  });

  it('exposes cache time constants for index, zones, dry days, and meta', () => {
    expect(META_STALE_TIME).toBe(5 * 60 * 1000); // 5 minutes
    expect(INDEX_STALE_TIME).toBe(5 * 60 * 1000); // 5 minutes
    expect(ZONE_STALE_TIME).toBe(10 * 60 * 1000); // 10 minutes
    expect(DRY_DAYS_STALE_TIME).toBe(60 * 60 * 1000); // 1 hour
  });

  it('builds versioned query keys correctly', () => {
    expect(queryKeys.meta()).toEqual(['meta']);
    expect(queryKeys.index()).toEqual(['index']);
    expect(queryKeys.index(3)).toEqual(['index', 3]);
    expect(queryKeys.zone('bandra-west')).toEqual(['zone', 'bandra-west']);
    expect(queryKeys.zone('bandra-west', 2)).toEqual(['zone', 'bandra-west', 2]);
    expect(queryKeys.dryDays()).toEqual(['dry-days']);
    expect(queryKeys.dryDays(4)).toEqual(['dry-days', 4]);
  });
});

describe('TanStack Query caching, deduplication, and hooks', () => {
  let client: ReturnType<typeof createQueryClient>;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    client = createQueryClient({
      defaultOptions: {
        queries: {
          retry: false,
        },
      },
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    client.clear();
    vi.restoreAllMocks();
  });

  it('caches query result and serves subsequent requests from cache without refetching', async () => {
    const mockIndex = getMockIndexResponse();
    let networkCalls = 0;

    globalThis.fetch = vi.fn().mockImplementation(async () => {
      networkCalls += 1;
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => mockIndex,
      };
    });

    // First fetch populates cache
    const firstResult = await client.fetchQuery({
      queryKey: queryKeys.index(1),
      queryFn: ({ signal }) => fetchVenueIndex({ signal, dataVersion: 1 }),
      staleTime: INDEX_STALE_TIME,
    });
    expect(firstResult.dataVersion).toBe(mockIndex.dataVersion);
    expect(networkCalls).toBe(1);

    // Second fetch within staleTime hits cache immediately
    const secondResult = await client.fetchQuery({
      queryKey: queryKeys.index(1),
      queryFn: ({ signal }) => fetchVenueIndex({ signal, dataVersion: 1 }),
      staleTime: INDEX_STALE_TIME,
    });
    expect(secondResult).toEqual(firstResult);
    expect(networkCalls).toBe(1); // Zero redundant network fetch
  });

  it('deduplicates simultaneous in-flight queries for the same queryKey', async () => {
    const mockMeta = getMockMetaResponse();
    let networkCalls = 0;

    globalThis.fetch = vi.fn().mockImplementation(async () => {
      networkCalls += 1;
      // Simulate minor latency
      await new Promise((r) => setTimeout(r, 20));
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => mockMeta,
      };
    });

    // Launch two parallel fetchQuery promises with identical key
    const [res1, res2] = await Promise.all([
      client.fetchQuery({
        queryKey: queryKeys.meta(),
        queryFn: ({ signal }) => fetchMeta({ signal }),
      }),
      client.fetchQuery({
        queryKey: queryKeys.meta(),
        queryFn: ({ signal }) => fetchMeta({ signal }),
      }),
    ]);

    expect(res1).toEqual(mockMeta);
    expect(res2).toEqual(mockMeta);
    expect(networkCalls).toBe(1); // Deduplicated to single fetch
  });

  it('renders useMeta hook in React component cleanly', async () => {
    const mockMeta = getMockMetaResponse();
    client.setQueryData(queryKeys.meta(), mockMeta);

    const TestComponent: React.FC = () => {
      const { data, isLoading } = useMeta({ client });
      if (isLoading) return <div>Loading meta...</div>;
      return <div data-testid="meta-version">{data?.dataVersion}</div>;
    };

    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <TestComponent />
      </QueryClientProvider>
    );

    expect(html).toContain('data-testid="meta-version"');
    expect(html).toContain(String(mockMeta.dataVersion));
  });

  it('renders useVenueIndex hook in React component cleanly', async () => {
    const mockIndex = getMockIndexResponse();
    client.setQueryData(queryKeys.index(1), mockIndex);

    const TestComponent: React.FC = () => {
      const { data } = useVenueIndex({ dataVersion: 1, client });
      return <div data-testid="venues-count">{data?.venues.length}</div>;
    };

    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <TestComponent />
      </QueryClientProvider>
    );

    expect(html).toContain('data-testid="venues-count"');
    expect(html).toContain(String(mockIndex.venues.length));
  });

  it('disables useZoneDetail when zoneId is null or empty', () => {
    const TestComponent: React.FC = () => {
      const { fetchStatus } = useZoneDetail(null, { client });
      return <div data-testid="zone-status">{fetchStatus}</div>;
    };

    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <TestComponent />
      </QueryClientProvider>
    );

    // Disabled query has fetchStatus = idle
    expect(html).toContain('data-testid="zone-status"');
    expect(html).toContain('idle');
  });

  it('renders useZoneDetail with cached zone data', () => {
    const mockZone = getMockZoneResponse('bandra');
    if (!mockZone) throw new Error('Missing mock zone');
    client.setQueryData(queryKeys.zone('bandra', 1), mockZone);

    const TestComponent: React.FC = () => {
      const { data } = useZoneDetail('bandra', { dataVersion: 1, client });
      return <div data-testid="zone-venues">{data?.venues.length}</div>;
    };

    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <TestComponent />
      </QueryClientProvider>
    );

    expect(html).toContain('data-testid="zone-venues"');
    expect(html).toContain(String(mockZone.venues.length));
  });

  it('renders useDryDays hook with cached dry days', () => {
    const mockDryDays = getMockDryDaysResponse();
    client.setQueryData(queryKeys.dryDays(1), mockDryDays);

    const TestComponent: React.FC = () => {
      const { data } = useDryDays({ dataVersion: 1, client });
      return <div data-testid="dry-days-count">{data?.dryDays.length}</div>;
    };

    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <TestComponent />
      </QueryClientProvider>
    );

    expect(html).toContain('data-testid="dry-days-count"');
    expect(html).toContain(String(mockDryDays.dryDays.length));
  });

  describe('submitCorrection and useSubmitCorrection', () => {
    it('submits correction to /api/corrections and returns parsed response', async () => {
      const mockResult = {
        success: true,
        id: 'corr_xyz',
        status: 'pending' as const,
        message: 'Correction submitted',
      };

      globalThis.fetch = vi.fn().mockResolvedValueOnce({
        ok: true,
        status: 201,
        statusText: 'Created',
        json: async () => mockResult,
      });

      const res = await submitCorrection({
        venueId: 'v1',
        field: 'price',
        proposedValue: '₹300',
        turnstileToken: 'token123',
      });

      expect(res).toEqual(mockResult);
      expect(globalThis.fetch).toHaveBeenCalledWith(
        '/api/corrections',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            'Content-Type': 'application/json; charset=utf-8',
          }),
        })
      );
    });

    it('throws ApiError with server error message on failure', async () => {
      globalThis.fetch = vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 403,
        statusText: 'Forbidden',
        json: async () => ({ error: 'Turnstile verification failed' }),
      });

      await expect(
        submitCorrection({
          venueId: 'v1',
          field: 'price',
          proposedValue: '₹300',
          turnstileToken: 'bad-token',
        })
      ).rejects.toThrow('Turnstile verification failed');
    });

    it('renders useSubmitCorrection hook and exposes mutation status', () => {
      const TestComponent: React.FC = () => {
        const mutation = useSubmitCorrection({ client });
        return (
          <div>
            <span data-testid="mutation-status">{mutation.status}</span>
          </div>
        );
      };

      const html = renderToStaticMarkup(
        <QueryClientProvider client={client}>
          <TestComponent />
        </QueryClientProvider>
      );

      expect(html).toContain('data-testid="mutation-status"');
      expect(html).toContain('idle');
    });
  });

  describe('mergeIndexAndZoneVenues', () => {
    it('falls back to fallbackVenues when indexVenues is empty or undefined', () => {
      expect(mergeIndexAndZoneVenues(undefined, undefined, MOCK_VENUES)).toEqual(MOCK_VENUES);
      expect(mergeIndexAndZoneVenues([], undefined, MOCK_VENUES)).toEqual(MOCK_VENUES);
    });

    it('merges live IndexVenue with ZoneDetailVenue menus, happy hours, and metadata', () => {
      const merged = mergeIndexAndZoneVenues(
        [
          {
            id: 'live_v1',
            z: 'bandra',
            n: 'Live Taproom',
            t: 'brewery',
            lat: 19.055,
            lng: 72.836,
            pb: 2,
            h: [
              [[720, 1440]],
              [],
              [],
              [],
              [],
              [],
              [],
            ],
            hh: true,
            tg: ['craft_beer'],
            vd: '2026-11-25T10:00:00.000Z',
          },
        ],
        [
          {
            id: 'live_v1',
            address: '14th Road, Bandra West',
            website: 'https://live.example.com',
            instagram: null,
            costForTwoInr: 1800,
            menu: [
              {
                id: 'm1',
                cat: 'beer',
                name: 'House Lager',
                serving: 'pint',
                volumeMl: 330,
                priceInr: 300,
                inclTax: false,
                signature: true,
                verifiedAt: '2026-11-25T10:00:00.000Z',
              },
            ],
            happyHours: [
              {
                dowMask: 31,
                start: 960,
                end: 1140,
                rule: { type: 'bogo' },
                summary: 'BOGO Pints',
              },
            ],
            tags: [{ id: 'craft_beer', label: 'Craft Beer' }],
          },
        ]
      );

      expect(merged).toHaveLength(1);
      expect(merged[0].id).toBe('live_v1');
      expect(merged[0].name).toBe('Live Taproom');
      expect(merged[0].address).toBe('14th Road, Bandra West');
      expect(merged[0].cost_for_two_inr).toBe(1800);
      expect(merged[0].hours).toEqual([
        { dow: 0, open_min: 720, close_min: 1440, verified_at: '2026-11-25T10:00:00.000Z' },
      ]);
      expect(merged[0].menu).toHaveLength(1);
      expect(merged[0].menu[0].price_inr).toBe(300);
      expect(merged[0].happy_hours).toHaveLength(1);
      expect(merged[0].happy_hours[0].summary).toBe('BOGO Pints');
      expect(merged[0].tags).toEqual([{ id: 'craft_beer', label: 'Craft Beer' }]);
    });
  });

  describe('fetchHopRoute & useHopRoute', () => {
    it('fetches and parses road-following /api/route JSON on HTTP 200', async () => {
      const mockRoute = {
        geometry: {
          type: 'LineString' as const,
          coordinates: [
            [72.828, 18.918],
            [72.83, 18.995],
          ],
        },
        distanceMeters: 9100,
        durationSeconds: 1200,
        legs: [{ distanceMeters: 9100, durationSeconds: 1200 }],
        fallback: false,
      };

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => mockRoute,
      });

      const stops = [
        { lat: 18.918, lng: 72.828 },
        { lat: 18.995, lng: 72.83 },
      ];
      const result = await fetchHopRoute(stops, 'driving', { fallbackOnNetworkError: false });
      expect(result).toEqual(mockRoute);
      expect(globalThis.fetch).toHaveBeenCalledWith(
        '/api/route?coords=72.828%2C18.918%3B72.83%2C18.995&profile=driving',
        expect.objectContaining({ method: 'GET' })
      );
    });

    it('falls back to straight-line Haversine RouteResponse on network error', async () => {
      globalThis.fetch = vi.fn().mockRejectedValue(new Error('Network offline'));
      const stops = [
        { lat: 19.055, lng: 72.83 },
        { lat: 19.065, lng: 72.84 },
      ];

      const res = await fetchHopRoute(stops, 'foot');
      expect(res.fallback).toBe(true);
      expect(res.geometry.type).toBe('LineString');
      expect(res.geometry.coordinates).toHaveLength(2);
      expect(res.legs).toHaveLength(1);
      expect(res).toEqual(getFallbackHopRoute(stops, 'foot'));
    });

    it('exposes HOP_ROUTE_STALE_TIME and renders useHopRoute without throwing', () => {
      expect(HOP_ROUTE_STALE_TIME).toBe(10 * 60 * 1000);
      expect(queryKeys.hopRoute('72.8300,19.0550;72.8400,19.0650', 'foot')).toEqual([
        'hop-route',
        'foot',
        '72.8300,19.0550;72.8400,19.0650',
      ]);

      const qc = createQueryClient();
      const TestHopRoute: React.FC = () => {
        const q = useHopRoute(
          [
            { lat: 19.055, lng: 72.83 },
            { lat: 19.065, lng: 72.84 },
          ],
          'driving'
        );
        return <div data-testid="hop-route-status">{q.status}</div>;
      };
      const html = renderToStaticMarkup(
        <QueryClientProvider client={qc}>
          <TestHopRoute />
        </QueryClientProvider>
      );
      expect(html).toContain('data-testid="hop-route-status"');
    });
  });
});
