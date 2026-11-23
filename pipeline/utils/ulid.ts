/**
 * pipeline/utils/ulid.ts
 *
 * Zero-dependency, pure TypeScript implementation of ULID
 * (Universally Unique Lexicographically Sortable Identifier).
 * Spec: https://github.com/ulid/spec
 *
 * 26 characters in Crockford's Base32:
 * - 10 characters: 48-bit UNIX timestamp (ms)
 * - 16 characters: 80-bit randomness
 */

import crypto from 'node:crypto';

const CROCKFORD_BASE32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const ENCODING_LEN = 32;
const TIME_LEN = 10;
const RANDOM_LEN = 16;
const ULID_LEN = 26;

const ULID_REGEX = /^[0-9A-HJKMNP-TV-Z]{26}$/;

/**
 * Encodes the 48-bit timestamp into 10 Crockford Base32 characters.
 */
function encodeTime(now: number, len = TIME_LEN): string {
  let str = '';
  let time = Math.floor(now);
  for (let i = len - 1; i >= 0; i--) {
    const mod = time % ENCODING_LEN;
    str = CROCKFORD_BASE32.charAt(mod) + str;
    time = (time - mod) / ENCODING_LEN;
  }
  return str;
}

/**
 * Encodes 80 bits (10 bytes) of random data into 16 Crockford Base32 characters.
 */
function encodeRandom(randomBytes: Uint8Array, len = RANDOM_LEN): string {
  let str = '';
  // 16 chars * 5 bits = 80 bits = 10 bytes
  let buffer = 0;
  let bitsInBuffer = 0;
  let byteIndex = 0;

  for (let i = 0; i < len; i++) {
    while (bitsInBuffer < 5) {
      const nextByte = byteIndex < randomBytes.length ? randomBytes[byteIndex++] : 0;
      buffer = (buffer << 8) | nextByte;
      bitsInBuffer += 8;
    }
    const shift = bitsInBuffer - 5;
    const value = (buffer >> shift) & 0x1f;
    str += CROCKFORD_BASE32.charAt(value);
    buffer = buffer & ((1 << shift) - 1);
    bitsInBuffer -= 5;
  }

  return str;
}

export interface UlidOptions {
  timestamp?: number;
  randomBytes?: Uint8Array;
}

/**
 * Generates a valid 26-character Crockford Base32 ULID.
 */
export function generateUlid(options: UlidOptions = {}): string {
  const time = options.timestamp ?? Date.now();
  let rand = options.randomBytes;
  if (!rand || rand.length < 10) {
    rand = new Uint8Array(10);
    crypto.getRandomValues(rand);
  }
  return encodeTime(time, TIME_LEN) + encodeRandom(rand, RANDOM_LEN);
}

/**
 * Generates a deterministic ULID derived from a stable seed string (e.g. "osm:node/123456").
 * Ensures reproducible pipeline runs while generating canonical 26-character ULID strings.
 */
export function generateDeterministicUlid(seed: string, timestamp = 1732360000000): string {
  const hash = crypto.createHash('sha256').update(seed).digest();
  const randBytes = new Uint8Array(hash.buffer, hash.byteOffset, 10);
  return generateUlid({ timestamp, randomBytes: randBytes });
}

/**
 * Validates whether a string is a well-formed 26-character Crockford Base32 ULID.
 */
export function isValidUlid(id: string): boolean {
  if (typeof id !== 'string' || id.length !== ULID_LEN) {
    return false;
  }
  return ULID_REGEX.test(id);
}
