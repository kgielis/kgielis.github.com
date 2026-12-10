/**
 * Client-side SHA-256 passcode gate helpers for /derbomonadmin.
 * Stores only the expected SHA-256 hex digest (never the plaintext passcode).
 */

export const EXPECTED_PASSCODE_HASH =
  '5796b871a3012f291e43d5c98f8f12e5b7342c5a99424a76d970acceb5e91397';

export const UNLOCK_STORAGE_KEY = 'derbomon_admin_unlock_v1';

const SHA256_INIT = Object.freeze([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);

const SHA256_K = Object.freeze([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function encodeUtf8(str) {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }

  const encoded = unescape(encodeURIComponent(str));
  const bytes = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i += 1) {
    bytes[i] = encoded.charCodeAt(i);
  }
  return bytes;
}

function rotr(value, bits) {
  return (value >>> bits) | (value << (32 - bits));
}

function bytesToHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

/**
 * Pure-JS FIPS 180-4 SHA-256 fallback for non-secure contexts (e.g., LAN HTTP previews)
 * where `crypto.subtle` is unavailable.
 *
 * @param {string} input
 * @returns {string} Lowercase 64-character hex digest
 */
export function sha256FallbackHex(input) {
  const bytes = encodeUtf8(String(input ?? ''));
  const len = bytes.length;
  const paddedLen = Math.ceil((len + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[len] = 0x80;

  const view = new DataView(padded.buffer);
  const bitLenHigh = Math.floor(len / 0x20000000);
  const bitLenLow = (len << 3) >>> 0;
  view.setUint32(paddedLen - 8, bitLenHigh, false);
  view.setUint32(paddedLen - 4, bitLenLow, false);

  let [h0, h1, h2, h3, h4, h5, h6, h7] = SHA256_INIT;
  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }

    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((word) => word.toString(16).padStart(8, '0'))
    .join('');
}

/**
 * Compute lowercase SHA-256 hex digest using Web Crypto when available,
 * falling back to pure-JS SHA-256 otherwise.
 *
 * @param {string} input
 * @returns {Promise<string>}
 */
export async function sha256Hex(input) {
  const text = String(input ?? '');
  const subtle = globalThis.crypto?.subtle;
  if (subtle && typeof subtle.digest === 'function') {
    try {
      const digest = await subtle.digest('SHA-256', encodeUtf8(text));
      return bytesToHex(new Uint8Array(digest));
    } catch {
      // Fall through to pure-JS implementation in restricted contexts.
    }
  }
  return sha256FallbackHex(text);
}

/**
 * Normalize passcode input before hashing so mobile auto-capitalization
 * or accidental leading/trailing spaces do not cause false rejections.
 *
 * @param {string} input
 * @returns {string}
 */
export function normalizePasscode(input) {
  return String(input ?? '').trim().toLowerCase();
}

function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Verify a candidate passcode against the expected SHA-256 hex digest.
 *
 * @param {string} input
 * @param {string} [expectedHash]
 * @returns {Promise<boolean>}
 */
export async function verifyPasscode(input, expectedHash = EXPECTED_PASSCODE_HASH) {
  const normalized = normalizePasscode(input);
  if (!normalized) {
    return false;
  }
  const digest = await sha256Hex(normalized);
  return timingSafeEqual(digest, String(expectedHash).toLowerCase());
}

function getDefaultStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/**
 * Check whether this browser has an unlock session matching the current passcode hash.
 * If `EXPECTED_PASSCODE_HASH` changes later, old sessions are automatically invalidated.
 *
 * @param {Storage | null} [storage]
 * @param {string} [expectedHash]
 * @returns {boolean}
 */
export function isAdminUnlocked(storage = getDefaultStorage(), expectedHash = EXPECTED_PASSCODE_HASH) {
  if (!storage || typeof storage.getItem !== 'function') {
    return false;
  }
  try {
    return timingSafeEqual(
      String(storage.getItem(UNLOCK_STORAGE_KEY) || ''),
      String(expectedHash).toLowerCase()
    );
  } catch {
    return false;
  }
}

/**
 * Persist unlocked state for this browser keyed/validated against the expected hash.
 *
 * @param {Storage | null} [storage]
 * @param {string} [expectedHash]
 */
export function rememberAdminUnlock(storage = getDefaultStorage(), expectedHash = EXPECTED_PASSCODE_HASH) {
  if (!storage || typeof storage.setItem !== 'function') {
    return;
  }
  try {
    storage.setItem(UNLOCK_STORAGE_KEY, String(expectedHash).toLowerCase());
  } catch {
    // Ignore quota / privacy mode storage errors; session still works in-memory.
  }
}

/**
 * Clear persisted unlocked state for this browser.
 *
 * @param {Storage | null} [storage]
 */
export function clearAdminUnlock(storage = getDefaultStorage()) {
  if (!storage || typeof storage.removeItem !== 'function') {
    return;
  }
  try {
    storage.removeItem(UNLOCK_STORAGE_KEY);
  } catch {
    // Ignore storage errors in restricted browsing contexts.
  }
}
