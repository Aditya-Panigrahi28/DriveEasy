import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const KEY_LENGTH = 64;
const SCRYPT_OPTIONS = { N: 32_768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const NAME_PATTERN = /^[\p{L}\p{M} .'-]+$/u;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[6-9]\d{9}$/;

export function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function isValidEmail(value) {
  const email = normalizeEmail(value);
  return email.length <= 254 && EMAIL_PATTERN.test(email);
}

export function validateRegistration(input) {
  if (!input || typeof input !== 'object') return 'Enter your account details.';
  const name = typeof input.name === 'string' ? input.name.trim().replace(/\s+/g, ' ') : '';
  const email = normalizeEmail(input.email);
  const phone = typeof input.phone === 'string' ? input.phone.replace(/\D/g, '') : '';
  const password = typeof input.password === 'string' ? input.password : '';

  if (name.length < 2 || name.length > 80 || !NAME_PATTERN.test(name)) {
    return 'Enter a valid name (2–80 characters).';
  }
  if (!isValidEmail(email)) return 'Enter a valid email address.';
  if (!PHONE_PATTERN.test(phone)) return 'Enter a valid 10-digit Indian mobile number.';
  if (password.length < 10 || password.length > 72) return 'Password must contain 10–72 characters.';
  return '';
}

export function validateNewPassword(password) {
  return typeof password === 'string' && password.length >= 10 && password.length <= 72;
}

export function createOpaqueToken() {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token) {
  return createHash('sha256').update(String(token), 'utf8').digest('hex');
}

export async function hashPassword(password) {
  if (!validateNewPassword(password)) throw new TypeError('Password must contain 10–72 characters.');
  const salt = randomBytes(16);
  const derived = await scryptAsync(password, salt, KEY_LENGTH, SCRYPT_OPTIONS);
  return {
    passwordHash: Buffer.from(derived).toString('hex'),
    passwordSalt: salt.toString('hex'),
    passwordAlgorithm: 'scrypt-N32768-r8-p1'
  };
}

export async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || !stored || typeof stored.passwordHash !== 'string' || typeof stored.passwordSalt !== 'string') {
    return false;
  }
  let salt;
  let expected;
  try {
    salt = Buffer.from(stored.passwordSalt, 'hex');
    expected = Buffer.from(stored.passwordHash, 'hex');
  } catch {
    return false;
  }
  if (salt.length !== 16 || expected.length !== KEY_LENGTH) return false;
  const actual = Buffer.from(await scryptAsync(password, salt, KEY_LENGTH, SCRYPT_OPTIONS));
  return timingSafeEqual(actual, expected);
}

export function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone
  };
}

export function parseCookies(header = '') {
  const result = Object.create(null);
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator <= 0) continue;
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (!/^[\w-]+$/.test(key)) continue;
    try { result[key] = decodeURIComponent(value); } catch { /* Ignore malformed cookie values. */ }
  }
  return result;
}

export function safeEmailHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}
