import test from 'node:test';
import assert from 'node:assert/strict';
import { validateServerConfig } from '../src/config.mjs';

const local = {
  NODE_ENV: 'development',
  APP_ORIGIN: 'http://localhost:4200',
  APP_PUBLIC_URL: 'http://localhost:4200'
};

test('local development configuration accepts the Angular localhost origin', () => {
  assert.deepEqual(validateServerConfig(local, false), {
    appOrigin: 'http://localhost:4200',
    publicUrl: 'http://localhost:4200'
  });
});

test('application origins reject paths, query strings and credentials', () => {
  assert.throws(() => validateServerConfig({ ...local, APP_ORIGIN: 'http://localhost:4200/login' }), /HTTP\(S\) origin/);
  assert.throws(() => validateServerConfig({ ...local, APP_ORIGIN: 'https://user:pass@example.test' }), /HTTP\(S\) origin/);
});

test('public reset-link origin must match the configured application origin', () => {
  assert.throws(() => validateServerConfig({ ...local, APP_PUBLIC_URL: 'https://other.example' }), /must match APP_ORIGIN/);
});

test('production requires HTTPS for both configured application origins', () => {
  assert.throws(() => validateServerConfig({ ...local, NODE_ENV: 'production' }, true), /must use HTTPS/);
});

test('production requires configured SMTP', () => {
  const env = {
    NODE_ENV: 'production',
    APP_ORIGIN: 'https://driveeasy.example',
    APP_PUBLIC_URL: 'https://driveeasy.example',
    COOKIE_NAME: '__Host-driveeasy_session'
  };
  assert.throws(() => validateServerConfig(env, false), /requires configured SMTP/);
});

test('production requires a __Host-prefixed session cookie', () => {
  const env = {
    NODE_ENV: 'production',
    APP_ORIGIN: 'https://driveeasy.example',
    APP_PUBLIC_URL: 'https://driveeasy.example',
    COOKIE_NAME: 'driveeasy_session'
  };
  assert.throws(() => validateServerConfig(env, true), /__Host- prefix/);
});

test('valid production configuration is accepted', () => {
  const env = {
    NODE_ENV: 'production',
    APP_ORIGIN: 'https://driveeasy.example',
    APP_PUBLIC_URL: 'https://driveeasy.example',
    COOKIE_NAME: '__Host-driveeasy_session'
  };
  assert.deepEqual(validateServerConfig(env, true), {
    appOrigin: 'https://driveeasy.example',
    publicUrl: 'https://driveeasy.example'
  });
});
