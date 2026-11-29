// Skillcheck API key helpers. Keys look like `chk_live_<random>` and are what the
// user pastes into the CLI as SKILLCHECK_TOKEN. The proxy authenticates a request
// by hashing the presented key and looking the hash up in the store.

import { createHash, randomBytes } from 'node:crypto';
import { TOKEN_PEPPER } from './config.js';

/**
 * @param {boolean} [live]
 * @returns {string}
 */
export function generateApiKey(live = true) {
  const random = randomBytes(24).toString('base64url');
  return `chk_${live ? 'live' : 'test'}_${random}`;
}

/**
 * @param {string} key
 * @returns {string}
 */
export function hashApiKey(key) {
  // Only server-generated tokens with 192 random bits reach the index. Keep
  // the digest stable so existing clients can continue using their keys.
  return createHash('sha256').update(`${key}.${TOKEN_PEPPER}`).digest('hex');
}

/** @param {string} key */
export function apiKeyDigest(key) {
  return /^chk_(?:live|test)_[A-Za-z0-9_-]{32}$/.test(key) ? hashApiKey(key) : '';
}

/**
 * @param {string} [key]
 * @returns {string}
 */
export function maskApiKey(key) {
  if (!key || key.length < 16) return '';
  return `${key.slice(0, 11)}…${key.slice(-4)}`;
}
