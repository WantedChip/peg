/// <reference types="@cloudflare/workers-types" />
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  handleCorrections,
  hashIp,
  verifyTurnstileToken,
  checkRateLimit,
  CORRECTION_RATE_LIMIT_PER_HOUR,
} from './corrections';
import type { Env } from '../index';

interface PreparedMock {
  bind: ReturnType<typeof vi.fn>;
  all: ReturnType<typeof vi.fn>;
  first: ReturnType<typeof vi.fn>;
  run: ReturnType<typeof vi.fn>;
}

function createMockD1(options?: {
  existingCount?: number;
  insertError?: Error;
}): { db: D1Database; prepared: PreparedMock } {
  const prepared: PreparedMock = {
    bind: vi.fn().mockReturnThis(),
    all: vi.fn().mockResolvedValue({ results: [], success: true, meta: {} }),
    first: vi.fn().mockImplementation(async () => {
      return { count: options?.existingCount ?? 0 };
    }),
    run: vi.fn().mockImplementation(async () => {
      if (options?.insertError) {
        throw options.insertError;
      }
      return { success: true, meta: { changes: 1 } };
    }),
  };

  const db = {
    prepare: vi.fn().mockReturnValue(prepared),
  } as unknown as D1Database;

  return { db, prepared };
}

describe('worker/routes/corrections endpoint', () => {
  const dummyPassToken = 'dummy-turnstile-token-pass';
  const dummySiteKey = '1x00000000000000000000AA';
  const dummySecretKey = '1x0000000000000000000000000000000AA';

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('Method and payload limits', () => {
    it('rejects GET, PUT, DELETE with 405 Method Not Allowed and Allow: POST header', async () => {
      const { db } = createMockD1();
      const env: Env = {
        DB: db,
        ASSETS: {} as Fetcher,
        TURNSTILE_SITE_KEY: dummySiteKey,
        TURNSTILE_SECRET_KEY: dummySecretKey,
      };

      for (const method of ['GET', 'PUT', 'DELETE', 'PATCH']) {
        const req = new Request('http://localhost:8787/api/corrections', { method });
        const res = await handleCorrections(req, env);
        expect(res.status).toBe(405);
        expect(res.headers.get('Allow')).toBe('POST');
        const json = await res.json();
        expect(json).toEqual({ error: 'Method Not Allowed' });
      }
    });

    it('rejects payload larger than 16KB via Content-Length header with 413 Payload Too Large', async () => {
      const { db } = createMockD1();
      const env: Env = {
        DB: db,
        ASSETS: {} as Fetcher,
        TURNSTILE_SITE_KEY: dummySiteKey,
        TURNSTILE_SECRET_KEY: dummySecretKey,
      };

      const req = new Request('http://localhost:8787/api/corrections', {
        method: 'POST',
        headers: {
          'Content-Length': '20000',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ field: 'price' }),
      });

      const res = await handleCorrections(req, env);
      expect(res.status).toBe(413);
      const json = await res.json();
      expect(json).toHaveProperty('error', 'Payload Too Large');
    });

    it('rejects payload body exceeding 16KB text limit with 413 Payload Too Large', async () => {
      const { db } = createMockD1();
      const env: Env = {
        DB: db,
        ASSETS: {} as Fetcher,
        TURNSTILE_SITE_KEY: dummySiteKey,
        TURNSTILE_SECRET_KEY: dummySecretKey,
      };

      const hugeNote = 'x'.repeat(17000);
      const req = new Request('http://localhost:8787/api/corrections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          venueId: 'v1',
          field: 'price',
          proposedValue: '₹300',
          note: hugeNote,
          turnstileToken: dummyPassToken,
        }),
      });

      const res = await handleCorrections(req, env);
      expect(res.status).toBe(413);
      const json = await res.json();
      expect(json).toHaveProperty('error', 'Payload Too Large');
    });

    it('rejects malformed non-JSON payload with 400 Bad Request', async () => {
      const { db } = createMockD1();
      const env: Env = {
        DB: db,
        ASSETS: {} as Fetcher,
        TURNSTILE_SITE_KEY: dummySiteKey,
        TURNSTILE_SECRET_KEY: dummySecretKey,
      };

      const req = new Request('http://localhost:8787/api/corrections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: 'invalid-json-text{{{',
      });

      const res = await handleCorrections(req, env);
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json).toHaveProperty('error', 'Bad Request');
    });
  });

  describe('Payload validation via Zod', () => {
    it('rejects submission missing venueId or venue_id with 400 Bad Request', async () => {
      const { db } = createMockD1();
      const env: Env = {
        DB: db,
        ASSETS: {} as Fetcher,
        TURNSTILE_SITE_KEY: dummySiteKey,
        TURNSTILE_SECRET_KEY: dummySecretKey,
      };

      const req = new Request('http://localhost:8787/api/corrections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          field: 'price',
          proposedValue: '₹250',
          turnstileToken: dummyPassToken,
        }),
      });

      const res = await handleCorrections(req, env);
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json).toHaveProperty('error', 'Validation failed');
    });

    it('rejects submission missing field with 400 Bad Request', async () => {
      const { db } = createMockD1();
      const env: Env = {
        DB: db,
        ASSETS: {} as Fetcher,
        TURNSTILE_SITE_KEY: dummySiteKey,
        TURNSTILE_SECRET_KEY: dummySecretKey,
      };

      const req = new Request('http://localhost:8787/api/corrections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          venueId: 'v_bandra_01',
          proposedValue: '₹250',
          turnstileToken: dummyPassToken,
        }),
      });

      const res = await handleCorrections(req, env);
      expect(res.status).toBe(400);
    });

    it('rejects submission missing proposedValue and proposed_json with 400 Bad Request', async () => {
      const { db } = createMockD1();
      const env: Env = {
        DB: db,
        ASSETS: {} as Fetcher,
        TURNSTILE_SITE_KEY: dummySiteKey,
        TURNSTILE_SECRET_KEY: dummySecretKey,
      };

      const req = new Request('http://localhost:8787/api/corrections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          venueId: 'v_bandra_01',
          field: 'price',
          turnstileToken: dummyPassToken,
        }),
      });

      const res = await handleCorrections(req, env);
      expect(res.status).toBe(400);
    });

    it('rejects submission missing Turnstile token with 400 Bad Request', async () => {
      const { db } = createMockD1();
      const env: Env = {
        DB: db,
        ASSETS: {} as Fetcher,
        TURNSTILE_SITE_KEY: dummySiteKey,
        TURNSTILE_SECRET_KEY: dummySecretKey,
      };

      const req = new Request('http://localhost:8787/api/corrections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          venueId: 'v_bandra_01',
          field: 'price',
          proposedValue: '₹250',
        }),
      });

      const res = await handleCorrections(req, env);
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json).toHaveProperty('error', 'Validation failed');
    });
  });

  describe('Turnstile Token Verification & Anti-Spam', () => {
    it('rejects failed Turnstile verification with 403 Forbidden', async () => {
      const { db } = createMockD1();
      const env: Env = {
        DB: db,
        ASSETS: {} as Fetcher,
        TURNSTILE_SITE_KEY: dummySiteKey,
        TURNSTILE_SECRET_KEY: '2x0000000000000000000000000000000AB', // Always fail dummy secret
      };

      const req = new Request('http://localhost:8787/api/corrections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          venueId: 'v_bandra_01',
          field: 'price',
          proposedValue: '₹250',
          turnstileToken: 'invalid-token-123',
        }),
      });

      const res = await handleCorrections(req, env);
      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json).toHaveProperty('error', 'Turnstile verification failed');
      expect(res.headers.get('Cache-Control')).toBe('no-store, no-cache, must-revalidate');
    });

    it('rejects failed Turnstile verification when Cloudflare siteverify API returns success: false', async () => {
      const { db } = createMockD1();
      const env: Env = {
        DB: db,
        ASSETS: {} as Fetcher,
        TURNSTILE_SITE_KEY: 'custom-site-key',
        TURNSTILE_SECRET_KEY: 'custom-secret-key',
      };

      // Mock global fetch to return Turnstile failure
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      const req = new Request('http://localhost:8787/api/corrections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          venueId: 'v_bandra_01',
          field: 'hours',
          proposedValue: '12:00 - 01:30',
          turnstileToken: 'bad-token',
        }),
      });

      const res = await handleCorrections(req, env);
      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json).toHaveProperty('error', 'Turnstile verification failed');
    });
  });

  describe('IP Rate Limiting', () => {
    it('hashes client IP using SHA-256 via Web Crypto API', async () => {
      const hash1 = await hashIp('192.168.1.1');
      const hash2 = await hashIp('192.168.1.1');
      const hash3 = await hashIp('192.168.1.2');

      expect(typeof hash1).toBe('string');
      expect(hash1.length).toBe(64); // SHA-256 hex string length
      expect(hash1).toBe(hash2);
      expect(hash1).not.toBe(hash3);
    });

    it('validates checkRateLimit helper under and over limit', async () => {
      const { db: dbUnder } = createMockD1({ existingCount: 5 });
      const underRes = await checkRateLimit(dbUnder, 'hash_abc');
      expect(underRes.allowed).toBe(true);
      expect(underRes.currentCount).toBe(5);

      const { db: dbOver } = createMockD1({ existingCount: CORRECTION_RATE_LIMIT_PER_HOUR });
      const overRes = await checkRateLimit(dbOver, 'hash_abc');
      expect(overRes.allowed).toBe(false);
      expect(overRes.currentCount).toBe(CORRECTION_RATE_LIMIT_PER_HOUR);
    });

    it('rejects submission with 429 Too Many Requests when IP rate limit is exceeded', async () => {
      const { db } = createMockD1({ existingCount: CORRECTION_RATE_LIMIT_PER_HOUR });
      const env: Env = {
        DB: db,
        ASSETS: {} as Fetcher,
        TURNSTILE_SITE_KEY: dummySiteKey,
        TURNSTILE_SECRET_KEY: dummySecretKey,
      };

      const req = new Request('http://localhost:8787/api/corrections', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '103.21.244.2',
        },
        body: JSON.stringify({
          venueId: 'v_bandra_01',
          field: 'price',
          proposedValue: '₹350',
          turnstileToken: dummyPassToken,
        }),
      });

      const res = await handleCorrections(req, env);
      expect(res.status).toBe(429);
      expect(res.headers.get('Retry-After')).toBe('3600');
      const json = await res.json();
      expect(json).toHaveProperty('error', 'Rate limit exceeded');
    });
  });

  describe('Successful submission and D1 insertion', () => {
    it('accepts valid correction, stores in corrections table with status pending, and returns 201 Created', async () => {
      const { db, prepared } = createMockD1({ existingCount: 0 });
      const env: Env = {
        DB: db,
        ASSETS: {} as Fetcher,
        TURNSTILE_SITE_KEY: dummySiteKey,
        TURNSTILE_SECRET_KEY: dummySecretKey,
      };

      const req = new Request('http://localhost:8787/api/corrections', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '103.21.244.10',
        },
        body: JSON.stringify({
          venueId: 'v_bandra_01',
          field: 'price',
          proposedValue: { item: 'Kingfisher Pint', price_inr: 280 },
          note: 'Checked paper menu yesterday',
          contact: 'user@example.com',
          turnstileToken: dummyPassToken,
        }),
      });

      const res = await handleCorrections(req, env);
      expect(res.status).toBe(201);
      expect(res.headers.get('Cache-Control')).toBe('no-store, no-cache, must-revalidate');

      const json = (await res.json()) as { success: boolean; status: string; id: string };
      expect(json).toHaveProperty('success', true);
      expect(json).toHaveProperty('status', 'pending');
      expect(json.id).toMatch(/^corr_/);

      // Verify D1 insertion call
      expect(db.prepare).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO corrections')
      );
      expect(prepared.bind).toHaveBeenCalledWith(
        json.id,
        'v_bandra_01',
        'price',
        JSON.stringify({ item: 'Kingfisher Pint', price_inr: 280 }),
        'Checked paper menu yesterday',
        'user@example.com',
        expect.any(String), // ISO UTC timestamp
        expect.any(String)  // IP hash
      );
      expect(prepared.run).toHaveBeenCalled();
    });

    it('accepts snake_case fields (venue_id, proposed_json, cf-turnstile-response)', async () => {
      const { db, prepared } = createMockD1({ existingCount: 0 });
      const env: Env = {
        DB: db,
        ASSETS: {} as Fetcher,
        TURNSTILE_SITE_KEY: dummySiteKey,
        TURNSTILE_SECRET_KEY: dummySecretKey,
      };

      const req = new Request('http://localhost:8787/api/corrections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          venue_id: 'v_bandra_02',
          field: 'closed',
          proposed_json: JSON.stringify({ closed: true, reason: 'renovation' }),
          'cf-turnstile-response': dummyPassToken,
        }),
      });

      const res = await handleCorrections(req, env);
      expect(res.status).toBe(201);
      const json = (await res.json()) as { status: string; id: string };
      expect(json.status).toBe('pending');
      expect(prepared.bind).toHaveBeenCalledWith(
        json.id,
        'v_bandra_02',
        'closed',
        JSON.stringify({ closed: true, reason: 'renovation' }),
        null,
        null,
        expect.any(String),
        expect.any(String)
      );
    });

    it('handles D1 execution failure with 500 Internal Server Error', async () => {
      const { db } = createMockD1({
        existingCount: 0,
        insertError: new Error('D1 write constraint violation'),
      });
      const env: Env = {
        DB: db,
        ASSETS: {} as Fetcher,
        TURNSTILE_SITE_KEY: dummySiteKey,
        TURNSTILE_SECRET_KEY: dummySecretKey,
      };

      const req = new Request('http://localhost:8787/api/corrections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          venueId: 'v_bandra_01',
          field: 'hours',
          proposedValue: '17:00 - 01:30',
          turnstileToken: dummyPassToken,
        }),
      });

      const res = await handleCorrections(req, env);
      expect(res.status).toBe(500);
      const json = await res.json();
      expect(json).toHaveProperty('error', 'Database Error');
      expect(json).not.toHaveProperty('details');
    });
  });

  describe('Turnstile verification helper unit tests', () => {
    it('returns false for empty or missing token', async () => {
      const res1 = await verifyTurnstileToken('', dummySecretKey);
      expect(res1.success).toBe(false);
      expect(res1.errorCodes).toContain('missing-input-response');

      const res2 = await verifyTurnstileToken('   ', dummySecretKey);
      expect(res2.success).toBe(false);
    });

    it('returns false for dummy fail secret or dummy-fail-token', async () => {
      const res = await verifyTurnstileToken('dummy-fail-token', dummySecretKey);
      expect(res.success).toBe(false);
      expect(res.errorCodes).toContain('invalid-input-response');
    });

    it('falls back to true when offline with official dummy test secret', async () => {
      vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Network offline'));
      const res = await verifyTurnstileToken('any-token', dummySecretKey);
      expect(res.success).toBe(true);
    });

    it('returns error when offline with non-dummy secret', async () => {
      vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Network offline'));
      const res = await verifyTurnstileToken('any-token', 'live-secret-key-12345');
      expect(res.success).toBe(false);
      expect(res.errorCodes).toContain('network-error');
    });
  });
});
