const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

class MemoryStorage {
  constructor(initial = {}) { this.values = new Map(Object.entries(initial)); }
  getItem(key) { return this.values.has(key) ? this.values.get(key) : null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}

function loadTypeScript(relativePath) {
  const filePath = path.join(__dirname, '..', relativePath);
  const source = fs.readFileSync(filePath, 'utf8');
  const result = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true }
  });
  const module = { exports: {} };
  const mocks = {
    '@angular/core': {
      Injectable: () => target => target,
      Component: () => target => target,
      ChangeDetectionStrategy: { Eager: 'Eager', OnPush: 'OnPush' }
    },
    '@angular/forms': { FormsModule: {} },
    '@angular/router': { RouterLink: {} }
  };
  const mockRequire = id => Object.prototype.hasOwnProperty.call(mocks, id) ? mocks[id] : require(id);
  new Function('exports', 'require', 'module', '__filename', '__dirname', result.outputText)(
    module.exports, mockRequire, module, filePath, path.dirname(filePath)
  );
  return module.exports;
}

function observable(value, error = null) {
  return {
    subscribe(observer) {
      queueMicrotask(() => {
        if (error) observer.error(error);
        else {
          observer.next(value);
          observer.complete?.();
        }
      });
      return { unsubscribe() {} };
    }
  };
}

class FakeHttpClient {
  constructor() {
    this.calls = [];
    this.getResponse = { user: { id: 41, name: 'API Customer', email: 'api@example.test', phone: '9876543210' } };
    this.responses = new Map();
  }
  get(url, options) {
    this.calls.push({ method: 'GET', url, options });
    const configured = this.responses.get(`GET ${url}`);
    return configured?.error ? observable(null, configured.error) : observable(configured?.value ?? this.getResponse);
  }
  post(url, body, options) {
    this.calls.push({ method: 'POST', url, body, options });
    const configured = this.responses.get(`POST ${url}`);
    return configured?.error ? observable(null, configured.error) : observable(configured?.value ?? { message: 'OK' });
  }
}

(async () => {
  const assertions = [];
  const check = (condition, message) => {
    assert.equal(condition, true, message);
    assertions.push(message);
  };

  global.localStorage = new MemoryStorage({
    de_users: JSON.stringify([{ id: 2, email: 'old@example.test', password: 'plaintext-password' }]),
    de_currentUser: JSON.stringify({ id: 2, email: 'old@example.test' }),
    de_bookings: JSON.stringify([{ id: 1, userId: 2 }])
  });

  const { AuthService } = loadTypeScript('src/app/services/auth.service.ts');
  const http = new FakeHttpClient();
  http.responses.set('POST /api/auth/login', { value: { user: { id: 52, name: 'Logged In Customer', email: 'new@example.test', phone: '9876543212' } } });
  const auth = new AuthService(http);

  await auth.initialize();
  check(auth.isLoggedIn() && auth.getUser()?.id === 41, 'initial session is restored from the server API');
  check(global.localStorage.getItem('de_users') === null && global.localStorage.getItem('de_currentUser') === null,
    'legacy browser-stored plaintext accounts and local session are removed');
  check(global.localStorage.getItem('de_bookings') === null, 'legacy local bookings are cleared before new server account IDs are used');
  check(global.localStorage.getItem('de_server_auth_migration_v1') === 'done', 'legacy data migration is marked as completed once');
  global.localStorage.setItem('de_bookings', JSON.stringify([{ id: 9, userId: 41 }]));
  await auth.initialize();
  check(global.localStorage.getItem('de_bookings') !== null, 'repeated initialization on the same service preserves new customer demo bookings');
  const reloadedAuth = new AuthService(http);
  await reloadedAuth.initialize();
  check(reloadedAuth.getUser()?.id === 41 && global.localStorage.getItem('de_bookings') !== null,
    'a fresh app instance restores the server session without clearing new customer bookings');
  check(http.calls[0].url === '/api/auth/me' && http.calls[0].options.withCredentials === true,
    'session restoration sends the HttpOnly-cookie credential request');

  const loggedIn = await auth.login(' NEW@EXAMPLE.TEST ', 'very-long-password');
  check(loggedIn && auth.getUser()?.email === 'new@example.test', 'login stores the public user returned by the server');
  const loginCall = http.calls.find(call => call.url === '/api/auth/login');
  check(loginCall.body.email === 'new@example.test' && loginCall.options.withCredentials === true,
    'login normalizes email and requests credentialed cookie handling');

  http.responses.set('POST /api/auth/login', { error: { status: 401, error: { error: 'The email or password is incorrect.' } } });
  check(!(await auth.login('new@example.test', 'wrong-password')) && auth.lastError.includes('incorrect'),
    'login errors are surfaced without creating a browser-side session');
  http.responses.delete('POST /api/auth/login');

  const beforeInvalidRegister = http.calls.length;
  check((await auth.register('Invalid', 'bad-email', '1234567890', 'weak')).includes('valid email'),
    'registration applies client-side name and email validation before the API request');
  check(http.calls.length === beforeInvalidRegister, 'invalid registration does not call the backend');
  check(await auth.register('New Customer', 'new@example.test', '9876543212', 'a-secure-long-password') === '',
    'valid registration completes through the backend API');
  const registrationCall = http.calls.find(call => call.url === '/api/auth/register');
  check(registrationCall.body.email === 'new@example.test' && registrationCall.body.phone === '9876543212',
    'registration sends normalized account fields to the backend');

  const resetMessage = await auth.requestPasswordReset('new@example.test');
  check(resetMessage === 'OK', 'forgot-password request returns the generic server acknowledgement');
  const forgotCall = http.calls.find(call => call.url === '/api/auth/forgot-password');
  check(forgotCall.options.withCredentials === true && forgotCall.body.email === 'new@example.test',
    'forgot-password request is sent to the API with the submitted email');
  let badEmailRejected = false;
  try { await auth.requestPasswordReset('not-an-email'); } catch { badEmailRejected = true; }
  check(badEmailRejected, 'forgot-password rejects malformed email input before submission');

  check(await auth.resetPassword('A'.repeat(43), 'a-new-secure-password') === 'OK',
    'reset-password submits the one-time token and new password to the API');
  check(!auth.isLoggedIn(), 'successful password reset clears the current in-memory session because the server revokes active sessions');
  const resetCall = http.calls.find(call => call.url === '/api/auth/reset-password');
  check(resetCall.body.token.length === 43 && resetCall.body.password === 'a-new-secure-password',
    'reset-password request carries the bearer token only in the request body');

  await auth.logout();
  check(!auth.isLoggedIn() && auth.getUser() === null, 'logout clears the in-memory customer immediately');
  check(http.calls.some(call => call.url === '/api/auth/logout'), 'logout invalidates the server-side session');

  const offlineHttp = new FakeHttpClient();
  offlineHttp.responses.set('GET /api/auth/me', { error: { status: 0 } });
  const offlineAuth = new AuthService(offlineHttp);
  await offlineAuth.initialize();
  check(!offlineAuth.isLoggedIn(), 'API connection failures do not restore a local demo account');

  const { ResetPasswordComponent } = loadTypeScript('src/app/components/reset-password/reset-password.ts');
  const token = 'R'.repeat(43);
  let replacedPath = '';
  let resetArguments = null;
  const resetAuth = {
    async resetPassword(receivedToken, receivedPassword) {
      resetArguments = [receivedToken, receivedPassword];
      return 'Your password has been reset.';
    }
  };
  const resetRoute = { snapshot: { fragment: new URLSearchParams({ token }).toString() } };
  const resetLocation = { replaceState: pathValue => { replacedPath = pathValue; } };
  const resetComponent = new ResetPasswordComponent(resetRoute, resetLocation, resetAuth);
  check(resetComponent.token === token, 'reset page reads the one-time token from the URL fragment');
  check(replacedPath === '/reset-password', 'reset page removes the token fragment from the visible browser URL');
  resetComponent.password = 'new-strong-password';
  resetComponent.confirmPassword = 'different-password';
  await resetComponent.submit();
  check(resetArguments === null && resetComponent.error.includes('do not match'), 'reset page rejects mismatched password confirmation');
  resetComponent.confirmPassword = resetComponent.password;
  await resetComponent.submit();
  check(resetArguments?.[0] === token && resetArguments?.[1] === 'new-strong-password', 'reset page submits the fragment token and confirmed password to the API client');
  check(resetComponent.token === '' && resetComponent.password === '' && resetComponent.confirmPassword === '', 'successful reset clears the token and password fields from component state');
  check(resetComponent.message === 'Your password has been reset.', 'reset page displays the server success response');
  const invalidReset = new ResetPasswordComponent({ snapshot: { fragment: 'token=too-short' } }, resetLocation, resetAuth);
  check(invalidReset.token === '' && invalidReset.error.includes('invalid or has expired'), 'reset page rejects malformed or missing reset tokens');

  process.stdout.write(`DriveEasy auth-client checks: ${assertions.length} assertions passed.\n`);
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
