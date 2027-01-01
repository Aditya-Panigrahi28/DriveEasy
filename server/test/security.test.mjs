import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createOpaqueToken,
  hashPassword,
  hashToken,
  isValidEmail,
  normalizeEmail,
  publicUser,
  safeEmailHtml,
  validateNewPassword,
  validateRegistration,
  verifyPassword
} from '../src/security.mjs';

test('email normalization and validation are strict', () => {
  assert.equal(normalizeEmail('  PERSON@Example.COM '), 'person@example.com');
  assert.equal(isValidEmail('Person@example.com'), true);
  assert.equal(isValidEmail('not-an-email'), false);
  assert.equal(isValidEmail('person@example.com\nBcc:attacker@example.test'), false);
});

test('registration validation checks name, email, Indian phone and password', () => {
  assert.equal(validateRegistration({ name: 'DriveEasy Customer', email: 'customer@example.com', phone: '9876543210', password: 'secure-password-1' }), '');
  assert.match(validateRegistration({ name: 'A', email: 'customer@example.com', phone: '9876543210', password: 'secure-password-1' }), /name/i);
  assert.match(validateRegistration({ name: 'Customer', email: 'bad-email', phone: '9876543210', password: 'secure-password-1' }), /email/i);
  assert.match(validateRegistration({ name: 'Customer', email: 'customer@example.com', phone: '1234567890', password: 'secure-password-1' }), /mobile/i);
  assert.match(validateRegistration({ name: 'Customer', email: 'customer@example.com', phone: '9876543210', password: 'short' }), /password/i);
  assert.equal(validateNewPassword('1234567890'), true);
  assert.equal(validateNewPassword('short'), false);
});

test('passwords are salted, hashed with scrypt and checked without plaintext storage', async () => {
  const first = await hashPassword('secure-driveeasy-password');
  const second = await hashPassword('secure-driveeasy-password');
  assert.notEqual(first.passwordSalt, second.passwordSalt);
  assert.notEqual(first.passwordHash, second.passwordHash);
  assert.equal(first.passwordAlgorithm, 'scrypt-N32768-r8-p1');
  assert.equal(await verifyPassword('secure-driveeasy-password', first), true);
  assert.equal(await verifyPassword('another-password', first), false);
  assert.equal(await verifyPassword('secure-driveeasy-password', undefined), false);
  assert.equal('password' in first, false);
});

test('reset tokens are high entropy and only their SHA-256 hash is suitable for storage', () => {
  const first = createOpaqueToken();
  const second = createOpaqueToken();
  assert.match(first, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(first, second);
  assert.equal(hashToken(first).length, 64);
  assert.notEqual(hashToken(first), first);
  assert.equal(hashToken(first), hashToken(first));
});

test('public account projection excludes credentials and internal fields', () => {
  const result = publicUser({ id: 5, name: 'Customer', email: 'customer@example.com', phone: '9876543210', passwordHash: 'secret', passwordSalt: 'salt', emailLower: 'customer@example.com' });
  assert.deepEqual(result, { id: 5, name: 'Customer', email: 'customer@example.com', phone: '9876543210' });
});

test('email HTML escaping prevents markup injection', () => {
  assert.equal(safeEmailHtml('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
});
