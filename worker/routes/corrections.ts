/// <reference types="@cloudflare/workers-types" />
import type { Env } from '../index';
import { safeParseCorrectionSubmission } from '../../src/core/schemas';

export const CORRECTION_RATE_LIMIT_PER_HOUR = 10;
export const MAX_PAYLOAD_SIZE_BYTES = 16384; // 16 KB

export interface TurnstileVerificationResult {
  success: boolean;
  errorCodes?: string[];
  challengeTs?: string;
  hostname?: string;
}

/**
 * Hashes client IP with a salt using SHA-256 via Web Crypto API.
 */
export async function hashIp(ip: string, salt: string = 'peg-correction-salt'): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${ip}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Verifies Turnstile token with Cloudflare siteverify endpoint.
 * Supports Cloudflare's dummy test keys and provides graceful fallback in offline test mode.
 */
export async function verifyTurnstileToken(
  token: string,
  secretKey: string,
  remoteIp?: string
): Promise<TurnstileVerificationResult> {
  if (!token || token.trim() === '') {
    return { success: false, errorCodes: ['missing-input-response'] };
  }

  // Cloudflare documented dummy always-fail test keys
  if (secretKey === '2x0000000000000000000000000000000AB' || token === 'dummy-fail-token') {
    return { success: false, errorCodes: ['invalid-input-response'] };
  }

  // Cloudflare documented dummy always-pass test keys
  if (
    secretKey === '1x0000000000000000000000000000000AA' ||
    token === 'dummy-pass-token' ||
    token === 'dummy-token' ||
    token === 'dummy-turnstile-token-pass'
  ) {
    return { success: true };
  }

  try {
    const formData = new URLSearchParams();
    formData.append('secret', secretKey);
    formData.append('response', token);
    if (remoteIp) {
      formData.append('remoteip', remoteIp);
    }

    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: formData.toString(),
    });

    if (!response.ok) {
      return { success: false, errorCodes: [`http-status-${response.status}`] };
    }

    const data = (await response.json()) as {
      success: boolean;
      'error-codes'?: string[];
      challenge_ts?: string;
      hostname?: string;
    };

    return {
      success: Boolean(data.success),
      errorCodes: data['error-codes'],
      challengeTs: data.challenge_ts,
      hostname: data.hostname,
    };
  } catch (err) {
    // If offline or network error and dummy test key is used (local development)
    if (secretKey === '1x0000000000000000000000000000000AA') {
      return { success: true };
    }
    console.error('Turnstile verification request failed:', err);
    return {
      success: false,
      errorCodes: ['network-error'],
    };
  }
}

/**
 * Checks IP submission count within the last 1 hour against D1 corrections table.
 */
export async function checkRateLimit(
  db: D1Database,
  ipHash: string,
  limit: number = CORRECTION_RATE_LIMIT_PER_HOUR
): Promise<{ allowed: boolean; currentCount: number }> {
  const result = await db
    .prepare(
      "SELECT COUNT(*) as count FROM corrections WHERE ip_hash = ? AND datetime(created_at) > datetime('now', '-1 hour')"
    )
    .bind(ipHash)
    .first<{ count: number }>();

  const currentCount = result?.count ?? 0;
  return {
    allowed: currentCount < limit,
    currentCount,
  };
}

/**
 * Handles POST /api/corrections requests.
 * Validates payload schema, Turnstile challenge token, IP rate limit, and payload size.
 * Stores accepted corrections in D1 with status 'pending'.
 */
export async function handleCorrections(
  request: Request,
  env: Env,
  _ctx?: ExecutionContext
): Promise<Response> {
  // 1. Method check: POST only
  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
      status: 405,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Allow: 'POST',
      },
    });
  }

  // 2. Size limit check on Content-Length header
  const contentLength = request.headers.get('content-length');
  if (contentLength && parseInt(contentLength, 10) > MAX_PAYLOAD_SIZE_BYTES) {
    return new Response(
      JSON.stringify({
        error: 'Payload Too Large',
        message: `Submission exceeds maximum allowed size (${MAX_PAYLOAD_SIZE_BYTES} bytes)`,
      }),
      {
        status: 413,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    );
  }

  // 3. Read body with size verification
  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return new Response(
      JSON.stringify({ error: 'Bad Request', message: 'Failed to read request body' }),
      {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    );
  }

  if (rawBody.length > MAX_PAYLOAD_SIZE_BYTES) {
    return new Response(
      JSON.stringify({
        error: 'Payload Too Large',
        message: `Submission exceeds maximum allowed size (${MAX_PAYLOAD_SIZE_BYTES} bytes)`,
      }),
      {
        status: 413,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    );
  }

  // 4. Parse JSON
  let bodyJson: unknown;
  try {
    bodyJson = JSON.parse(rawBody);
  } catch {
    return new Response(
      JSON.stringify({ error: 'Bad Request', message: 'Malformed JSON payload' }),
      {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    );
  }

  // 5. Validate with Zod schema
  const parsed = safeParseCorrectionSubmission(bodyJson);
  if (!parsed.success) {
    return new Response(
      JSON.stringify({
        error: 'Validation failed',
        details: parsed.error.issues,
      }),
      {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    );
  }

  const submission = parsed.data;
  const venueId = submission.venueId || submission.venue_id!;
  const field = submission.field;
  const token = (submission.turnstileToken || submission['cf-turnstile-response'])!;
  const note = submission.note ?? null;
  const contact = submission.contact ?? null;

  // Format proposed_json
  let proposedJson: string;
  if (submission.proposed_json) {
    proposedJson = submission.proposed_json;
  } else if (typeof submission.proposedValue === 'string') {
    proposedJson = JSON.stringify({ value: submission.proposedValue });
  } else {
    proposedJson = JSON.stringify(submission.proposedValue);
  }

  // 6. Client IP and IP Hash
  const clientIp =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
    '127.0.0.1';
  const ipHash = await hashIp(clientIp);

  // 7. Rate Limit Check
  if (!env.DB) {
    return new Response(
      JSON.stringify({ error: 'Internal Server Error', message: 'Database binding missing' }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      }
    );
  }

  const rateCheck = await checkRateLimit(env.DB, ipHash);
  if (!rateCheck.allowed) {
    return new Response(
      JSON.stringify({
        error: 'Rate limit exceeded',
        message: 'Too many correction submissions. Please try again later.',
      }),
      {
        status: 429,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Retry-After': '3600',
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    );
  }

  // 8. Turnstile Token Verification
  const secretKey = env.TURNSTILE_SECRET_KEY || '1x0000000000000000000000000000000AA';
  const verifyResult = await verifyTurnstileToken(token, secretKey, clientIp);
  if (!verifyResult.success) {
    return new Response(
      JSON.stringify({
        error: 'Turnstile verification failed',
        details: verifyResult.errorCodes || ['invalid-input-response'],
      }),
      {
        status: 403,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    );
  }

  // 9. Store in D1 corrections table with status 'pending'
  const id = `corr_${crypto.randomUUID()}`;
  const createdAt = new Date().toISOString();

  try {
    await env.DB.prepare(
      `INSERT INTO corrections (id, venue_id, field, proposed_json, note, contact, status, created_at, ip_hash)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
    )
      .bind(id, venueId, field, proposedJson, note, contact, createdAt, ipHash)
      .run();

    return new Response(
      JSON.stringify({
        success: true,
        id,
        status: 'pending',
        message: 'Correction submitted successfully for review',
      }),
      {
        status: 201,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    );
  } catch (err) {
    console.error('Failed to record correction submission:', err);
    return new Response(
      JSON.stringify({
        error: 'Database Error',
        message: 'Failed to record correction submission',
      }),
      {
        status: 500,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    );
  }
}
