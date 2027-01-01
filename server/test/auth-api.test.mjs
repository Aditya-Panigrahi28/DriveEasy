import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createApp } from '../src/app.mjs';
import { validateServerConfig } from '../src/config.mjs';
import { hashToken, verifyPassword } from '../src/security.mjs';

function matches(document, filter) {
  return Object.entries(filter).every(([key, expected]) => {
    const actual = document[key];
    if (expected && typeof expected === 'object' && '$gt' in expected) return actual > expected.$gt;
    return actual === expected;
  });
}

class MemoryCollection {
  constructor() { this.documents = []; this.nextId = 1; }
  async createIndex() { return 'test-index'; }
  async insertOne(document) {
    for (const uniqueField of ['emailLower', 'tokenHash', 'passwordResetTokenHash']) {
      if (document[uniqueField] && this.documents.some(item => item[uniqueField] === document[uniqueField])) {
        const duplicate = new Error('duplicate key');
        duplicate.code = 11000;
        throw duplicate;
      }
    }
    const copy = { ...document, _id: document._id || `memory-${this.nextId++}` };
    this.documents.push(copy);
    return { insertedId: copy._id };
  }
  async findOne(filter) { return this.documents.find(document => matches(document, filter)) || null; }
  async updateOne(filter, update) {
    const document = this.documents.find(item => matches(item, filter));
    if (!document) return { matchedCount: 0, modifiedCount: 0 };
    Object.assign(document, update.$set || {});
    for (const [key, amount] of Object.entries(update.$inc || {})) document[key] = (document[key] || 0) + amount;
    for (const key of Object.keys(update.$unset || {})) delete document[key];
    return { matchedCount: 1, modifiedCount: 1 };
  }
  async deleteOne(filter) {
    const index = this.documents.findIndex(document => matches(document, filter));
    if (index < 0) return { deletedCount: 0 };
    this.documents.splice(index, 1);
    return { deletedCount: 1 };
  }
  async deleteMany(filter) {
    const before = this.documents.length;
    this.documents = this.documents.filter(document => !matches(document, filter));
    return { deletedCount: before - this.documents.length };
  }
  async findOneAndUpdate(filter, update) {
    let document = this.documents.find(item => matches(item, filter));
    if (!document) {
      document = { ...filter, value: 0 };
      this.documents.push(document);
    }
    document.value += update.$inc.value;
    return { ...document };
  }
}

async function createTestServer({ smtpConfigured = true, failEmail = false } = {}) {
  const collections = {
    users: new MemoryCollection(),
    sessions: new MemoryCollection(),
    counters: new MemoryCollection()
  };
  const sentResetEmails = [];
  const sentChangedEmails = [];
  const mailer = {
    configured: smtpConfigured,
    async sendPasswordReset(message) {
      if (failEmail) throw new Error('test SMTP failure');
      sentResetEmails.push(message);
    },
    async sendPasswordChanged(message) { sentChangedEmails.push(message); }
  };
  const env = {
    NODE_ENV: 'test',
    APP_ORIGIN: 'http://localhost:4200',
    APP_PUBLIC_URL: 'http://localhost:4200',
    COOKIE_NAME: 'driveeasy_session',
    SESSION_TTL_DAYS: '7',
    RESET_TOKEN_TTL_MINUTES: '30'
  };
  const db = { async command() { return { ok: 1 }; } };
  const app = createApp({ db, collections, env, mailer });
  const server = createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const request = async (path, { method = 'GET', body, cookie, origin = env.APP_ORIGIN } = {}) => {
    const headers = {};
    if (origin) headers.Origin = origin;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (cookie) headers.Cookie = cookie;
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const text = await response.text();
    return { response, body: text ? JSON.parse(text) : null, setCookie: response.headers.get('set-cookie') || '' };
  };
  return { server, request, collections, sentResetEmails, sentChangedEmails };
}

const registerCustomer = (api, email = 'customer@example.com') => api.request('/api/auth/register', {
  method: 'POST',
  body: { name: 'API Customer', email, phone: '9876543210', password: 'secure-password-1' }
});

test('customer registration, login, cookie session and logout work end to end', async t => {
  const api = await createTestServer();
  t.after(() => new Promise(resolve => api.server.close(resolve)));

  const invalid = await api.request('/api/auth/register', { method: 'POST', body: { name: 'X', email: 'bad', phone: '123', password: 'short' } });
  assert.equal(invalid.response.status, 400);
  const blockedOrigin = await api.request('/api/auth/register', { method: 'POST', origin: 'https://attacker.example', body: { name: 'X', email: 'bad', phone: '123', password: 'short' } });
  assert.equal(blockedOrigin.response.status, 403);
  const missingOrigin = await api.request('/api/auth/register', { method: 'POST', origin: '', body: { name: 'X', email: 'bad', phone: '123', password: 'short' } });
  assert.equal(missingOrigin.response.status, 403);
  const created = await registerCustomer(api, 'Customer@Example.com');
  assert.equal(created.response.status, 201);
  const duplicate = await registerCustomer(api);
  assert.equal(duplicate.response.status, 409);

  const badLogin = await api.request('/api/auth/login', { method: 'POST', body: { email: 'customer@example.com', password: 'wrong-password' } });
  assert.equal(badLogin.response.status, 401);
  const login = await api.request('/api/auth/login', { method: 'POST', body: { email: 'CUSTOMER@example.com', password: 'secure-password-1' } });
  assert.equal(login.response.status, 200);
  assert.equal(login.body.user.email, 'customer@example.com');
  assert.equal(login.body.user.passwordHash, undefined);
  assert.match(login.setCookie, /HttpOnly/i);
  assert.match(login.setCookie, /SameSite=Lax/i);
  const cookie = login.setCookie.split(';')[0];

  const me = await api.request('/api/auth/me', { cookie });
  assert.equal(me.response.status, 200);
  assert.equal(me.body.user.name, 'API Customer');
  assert.equal((await api.request('/api/auth/me')).response.status, 401);

  const logout = await api.request('/api/auth/logout', { method: 'POST', cookie, body: {} });
  assert.equal(logout.response.status, 204);
  assert.match(logout.setCookie, /Max-Age=0/);
  assert.equal((await api.request('/api/auth/me', { cookie })).response.status, 401);
});

test('password reset stores only a hash, is generic, single-use and revokes sessions', async t => {
  const api = await createTestServer();
  t.after(() => new Promise(resolve => api.server.close(resolve)));

  await registerCustomer(api, 'reset@example.com');
  const login = await api.request('/api/auth/login', { method: 'POST', body: { email: 'reset@example.com', password: 'secure-password-1' } });
  const oldCookie = login.setCookie.split(';')[0];

  const known = await api.request('/api/auth/forgot-password', { method: 'POST', body: { email: 'reset@example.com' } });
  const unknown = await api.request('/api/auth/forgot-password', { method: 'POST', body: { email: 'nobody@example.com' } });
  assert.equal(known.response.status, 202);
  assert.equal(known.body.message, unknown.body.message);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(api.sentResetEmails.length, 1);

  const storedUser = await api.collections.users.findOne({ emailLower: 'reset@example.com' });
  const storedTokenHash = storedUser.passwordResetTokenHash;
  const resetUrl = new URL(api.sentResetEmails[0].resetUrl);
  const token = new URLSearchParams(resetUrl.hash.slice(1)).get('token');
  assert.ok(token && token.length === 43);
  assert.equal(storedTokenHash, hashToken(token));
  assert.notEqual(storedTokenHash, token);
  assert.ok(storedUser.passwordResetExpiresAt instanceof Date);

  const reset = await api.request('/api/auth/reset-password', { method: 'POST', body: { token, password: 'replacement-password-2' } });
  assert.equal(reset.response.status, 200);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal((await api.collections.users.findOne({ emailLower: 'reset@example.com' })).passwordResetTokenHash, undefined);
  assert.equal(api.collections.sessions.documents.length, 0);
  assert.equal((await api.collections.users.findOne({ emailLower: 'reset@example.com' })).sessionVersion, 1);
  assert.equal(api.sentChangedEmails.length, 1);

  const reused = await api.request('/api/auth/reset-password', { method: 'POST', body: { token, password: 'another-replacement-3' } });
  assert.equal(reused.response.status, 400);
  const oldLogin = await api.request('/api/auth/login', { method: 'POST', body: { email: 'reset@example.com', password: 'secure-password-1' } });
  assert.equal(oldLogin.response.status, 401);
  const newLogin = await api.request('/api/auth/login', { method: 'POST', body: { email: 'reset@example.com', password: 'replacement-password-2' } });
  assert.equal(newLogin.response.status, 200);
  assert.equal((await api.request('/api/auth/me', { cookie: oldCookie })).response.status, 401);

  const user = await api.collections.users.findOne({ emailLower: 'reset@example.com' });
  assert.equal(await verifyPassword('replacement-password-2', user), true);
});

test('concurrent use of the same reset token can update a password only once', async t => {
  const api = await createTestServer();
  t.after(() => new Promise(resolve => api.server.close(resolve)));
  await registerCustomer(api, 'race@example.com');
  await api.request('/api/auth/forgot-password', { method: 'POST', body: { email: 'race@example.com' } });
  await new Promise(resolve => setImmediate(resolve));
  const token = new URLSearchParams(new URL(api.sentResetEmails[0].resetUrl).hash.slice(1)).get('token');
  const results = await Promise.all([
    api.request('/api/auth/reset-password', { method: 'POST', body: { token, password: 'replacement-password-A' } }),
    api.request('/api/auth/reset-password', { method: 'POST', body: { token, password: 'replacement-password-B' } })
  ]);
  assert.deepEqual(results.map(result => result.response.status).sort(), [200, 400]);
});

test('expired reset token is rejected', async t => {
  const api = await createTestServer();
  t.after(() => new Promise(resolve => api.server.close(resolve)));
  await registerCustomer(api, 'expired@example.com');
  await api.request('/api/auth/forgot-password', { method: 'POST', body: { email: 'expired@example.com' } });
  await new Promise(resolve => setImmediate(resolve));
  const token = new URLSearchParams(new URL(api.sentResetEmails[0].resetUrl).hash.slice(1)).get('token');
  const user = await api.collections.users.findOne({ emailLower: 'expired@example.com' });
  await api.collections.users.updateOne({ id: user.id }, { $set: { passwordResetExpiresAt: new Date(Date.now() - 1000) } });
  const result = await api.request('/api/auth/reset-password', { method: 'POST', body: { token, password: 'replacement-password-2' } });
  assert.equal(result.response.status, 400);
});

test('a replacement reset request invalidates the older link', async t => {
  const api = await createTestServer();
  t.after(() => new Promise(resolve => api.server.close(resolve)));
  await registerCustomer(api, 'replace@example.com');
  await api.request('/api/auth/forgot-password', { method: 'POST', body: { email: 'replace@example.com' } });
  await new Promise(resolve => setImmediate(resolve));
  const oldToken = new URLSearchParams(new URL(api.sentResetEmails[0].resetUrl).hash.slice(1)).get('token');
  await api.request('/api/auth/forgot-password', { method: 'POST', body: { email: 'replace@example.com' } });
  await new Promise(resolve => setImmediate(resolve));
  const newToken = new URLSearchParams(new URL(api.sentResetEmails[1].resetUrl).hash.slice(1)).get('token');
  assert.notEqual(oldToken, newToken);
  const oldResult = await api.request('/api/auth/reset-password', { method: 'POST', body: { token: oldToken, password: 'replacement-password-2' } });
  assert.equal(oldResult.response.status, 400);
  const newResult = await api.request('/api/auth/reset-password', { method: 'POST', body: { token: newToken, password: 'replacement-password-2' } });
  assert.equal(newResult.response.status, 200);
});

test('password recovery reports configuration failure without leaking account existence', async t => {
  const api = await createTestServer({ smtpConfigured: false });
  t.after(() => new Promise(resolve => api.server.close(resolve)));
  const result = await api.request('/api/auth/forgot-password', { method: 'POST', body: { email: 'person@example.com' } });
  assert.equal(result.response.status, 503);
  assert.match(result.body.error, /SMTP|email/i);
});

test('failed email delivery removes only the failed token', async t => {
  const api = await createTestServer({ failEmail: true });
  t.after(() => new Promise(resolve => api.server.close(resolve)));
  await registerCustomer(api, 'mail-failure@example.com');
  await api.request('/api/auth/forgot-password', { method: 'POST', body: { email: 'mail-failure@example.com' } });
  await new Promise(resolve => setTimeout(resolve, 25));
  const user = await api.collections.users.findOne({ emailLower: 'mail-failure@example.com' });
  assert.equal(user.passwordResetTokenHash, undefined);
  assert.equal(user.passwordResetExpiresAt, undefined);
});

test('production configuration requires HTTPS, SMTP and a secure host cookie', () => {
  const base = {
    NODE_ENV: 'production',
    APP_ORIGIN: 'https://driveeasy.example',
    APP_PUBLIC_URL: 'https://driveeasy.example',
    COOKIE_NAME: '__Host-driveeasy_session'
  };
  assert.throws(() => validateServerConfig(base, false), /SMTP/i);
  assert.throws(() => validateServerConfig({ ...base, APP_ORIGIN: 'http://driveeasy.example' }, true), /HTTPS/i);
  assert.throws(() => validateServerConfig({ ...base, APP_PUBLIC_URL: 'https://other.example' }, true), /match APP_ORIGIN/i);
  assert.throws(() => validateServerConfig({ ...base, COOKIE_NAME: 'driveeasy_session' }, true), /__Host-/i);
  assert.deepEqual(validateServerConfig(base, true), { appOrigin: 'https://driveeasy.example', publicUrl: 'https://driveeasy.example' });
});
