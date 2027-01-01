import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  createOpaqueToken,
  hashPassword,
  hashToken,
  isValidEmail,
  normalizeEmail,
  publicUser,
  validateNewPassword,
  validateRegistration,
  verifyPassword
} from './security.mjs';
import { nextUserId } from './database.mjs';

const GENERIC_RESET_MESSAGE = 'If an account exists for that email address, a password reset link has been sent.';
const INVALID_RESET_MESSAGE = 'This password reset link is invalid or has expired. Request a new link and try again.';

function parsePositiveInteger(value, fallback, min, max) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}

function requestBody(req) {
  return req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
}

function cookieOptions(env, maxAgeSeconds) {
  const secure = env.NODE_ENV === 'production' || env.COOKIE_SECURE === 'true';
  const name = env.COOKIE_NAME?.trim() || (secure ? '__Host-driveeasy_session' : 'driveeasy_session');
  if (!/^[A-Za-z0-9_-]+$/.test(name)) throw new Error('COOKIE_NAME contains invalid characters.');
  if (secure && !name.startsWith('__Host-')) throw new Error('Use a __Host- prefixed COOKIE_NAME in secure deployments.');
  return { name, secure, maxAgeSeconds };
}

function writeSessionCookie(res, options, token) {
  const pieces = [
    `${options.name}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${options.maxAgeSeconds}`
  ];
  if (options.secure) pieces.push('Secure');
  res.append('Set-Cookie', pieces.join('; '));
}

function clearSessionCookie(res, options) {
  const pieces = [`${options.name}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0', 'Expires=Thu, 01 Jan 1970 00:00:00 GMT'];
  if (options.secure) pieces.push('Secure');
  res.append('Set-Cookie', pieces.join('; '));
}

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 1 || part.slice(0, index).trim() !== name) continue;
    try { return decodeURIComponent(part.slice(index + 1).trim()); } catch { return ''; }
  }
  return '';
}

function setNoStore(res) {
  res.set('Cache-Control', 'no-store, private');
  res.set('Pragma', 'no-cache');
}

function createLimiter(limit, windowMs) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many attempts. Please wait a while and try again.' }
  });
}

export function createAuthRouter({ collections, env = process.env, mailer }) {
  const router = Router();
  const { users, sessions, counters } = collections;
  const cookie = cookieOptions(env, parsePositiveInteger(env.SESSION_TTL_DAYS, 7, 1, 30) * 24 * 60 * 60);
  const resetMinutes = parsePositiveInteger(env.RESET_TOKEN_TTL_MINUTES, 30, 10, 60);
  const publicUrl = new URL(env.APP_PUBLIC_URL || 'http://localhost:4200');
  // Perform a password-hash operation for unknown emails too, reducing the
  // timing difference between known and unknown accounts during sign-in.
  const dummyPasswordRecordPromise = hashPassword('driveeasy-dummy-password-never-used');

  router.use((_req, res, next) => {
    setNoStore(res);
    next();
  });

  router.post('/register', createLimiter(8, 15 * 60 * 1000), async (req, res) => {
    const body = requestBody(req);
    const problem = validateRegistration(body);
    if (problem) return res.status(400).json({ error: problem });

    const name = body.name.trim().replace(/\s+/g, ' ');
    const email = normalizeEmail(body.email);
    const phone = body.phone.replace(/\D/g, '');
    try {
      const password = await hashPassword(body.password);
      const id = await nextUserId(counters);
      const user = {
        id,
        name,
        email,
        emailLower: email,
        phone,
        sessionVersion: 0,
        ...password,
        createdAt: new Date(),
        updatedAt: new Date()
      };
      await users.insertOne(user);
      return res.status(201).json({ message: 'Your customer account has been created. You can now log in.' });
    } catch (error) {
      if (error?.code === 11000) return res.status(409).json({ error: 'This email is already registered.' });
      console.error('Customer registration failed:', error?.message || 'unknown error');
      return res.status(500).json({ error: 'Your account could not be created. Please try again.' });
    }
  });

  router.post('/login', createLimiter(10, 15 * 60 * 1000), async (req, res) => {
    const body = requestBody(req);
    const email = normalizeEmail(body.email);
    const password = typeof body.password === 'string' ? body.password : '';
    if (!isValidEmail(email) || password.length === 0 || password.length > 72) {
      return res.status(400).json({ error: 'Enter a valid email address and password.' });
    }

    try {
      const user = await users.findOne({ emailLower: email });
      const passwordRecord = user || await dummyPasswordRecordPromise;
      const valid = await verifyPassword(password, passwordRecord);
      if (!user || !valid) return res.status(401).json({ error: 'The email or password is incorrect.' });

      const token = createOpaqueToken();
      const expiresAt = new Date(Date.now() + cookie.maxAgeSeconds * 1000);
      await sessions.insertOne({
        tokenHash: hashToken(token),
        userId: user.id,
        sessionVersion: Number.isSafeInteger(user.sessionVersion) ? user.sessionVersion : 0,
        createdAt: new Date(),
        expiresAt
      });
      writeSessionCookie(res, cookie, token);
      return res.json({ user: publicUser(user) });
    } catch (error) {
      console.error('Customer login failed:', error?.message || 'unknown error');
      return res.status(503).json({ error: 'Sign in is temporarily unavailable. Please try again.' });
    }
  });

  router.get('/me', async (req, res) => {
    const token = readCookie(req, cookie.name);
    if (!token) return res.status(401).json({ error: 'Not signed in.' });
    try {
      const session = await sessions.findOne({ tokenHash: hashToken(token), expiresAt: { $gt: new Date() } });
      if (!session) {
        clearSessionCookie(res, cookie);
        return res.status(401).json({ error: 'Your session has expired.' });
      }
      const user = await users.findOne({ id: session.userId });
      const currentSessionVersion = Number.isSafeInteger(user?.sessionVersion) ? user.sessionVersion : 0;
      const storedSessionVersion = Number.isSafeInteger(session.sessionVersion) ? session.sessionVersion : 0;
      if (!user || storedSessionVersion !== currentSessionVersion) {
        await sessions.deleteOne({ _id: session._id });
        clearSessionCookie(res, cookie);
        return res.status(401).json({ error: 'Your session is no longer valid. Please sign in again.' });
      }
      return res.json({ user: publicUser(user) });
    } catch (error) {
      console.error('Session lookup failed:', error?.message || 'unknown error');
      return res.status(503).json({ error: 'Your session could not be checked. Please refresh.' });
    }
  });

  router.post('/logout', async (req, res) => {
    const token = readCookie(req, cookie.name);
    if (token) {
      try { await sessions.deleteOne({ tokenHash: hashToken(token) }); }
      catch (error) { console.error('Session logout cleanup failed:', error?.message || 'unknown error'); }
    }
    clearSessionCookie(res, cookie);
    return res.status(204).end();
  });

  router.post('/forgot-password', createLimiter(5, 15 * 60 * 1000), async (req, res) => {
    const startedAt = Date.now();
    if (!mailer?.configured) {
      return res.status(503).json({ error: 'Password recovery email is not configured yet. Configure SMTP on the server and try again.' });
    }

    const body = requestBody(req);
    const email = normalizeEmail(body.email);
    try {
      if (isValidEmail(email)) {
        const user = await users.findOne({ emailLower: email });
        if (user) {
          const rawToken = createOpaqueToken();
          const tokenHash = hashToken(rawToken);
          const expiresAt = new Date(Date.now() + resetMinutes * 60 * 1000);
          const update = await users.updateOne(
            { id: user.id, emailLower: email },
            { $set: {
              passwordResetTokenHash: tokenHash,
              passwordResetExpiresAt: expiresAt,
              passwordResetRequestedAt: new Date()
            } }
          );

          if (update.matchedCount === 1) {
            const resetUrl = new URL('/reset-password', publicUrl);
            // A URL fragment is not sent in HTTP requests or referrer headers.
            resetUrl.hash = new URLSearchParams({ token: rawToken }).toString();
            setImmediate(() => {
              mailer.sendPasswordReset({
                email: user.email,
                name: user.name,
                resetUrl: resetUrl.toString(),
                expiresMinutes: resetMinutes
              }).catch(async error => {
                console.error('Password reset email delivery failed:', error?.message || 'SMTP error');
                try {
                  await users.updateOne(
                    { id: user.id, passwordResetTokenHash: tokenHash },
                    { $unset: { passwordResetTokenHash: '', passwordResetExpiresAt: '', passwordResetRequestedAt: '' } }
                  );
                } catch (cleanupError) {
                  console.error('Could not remove undelivered reset token:', cleanupError?.message || 'database error');
                }
              });
            });
          }
        }
      }
      const remainingDelay = 250 - (Date.now() - startedAt);
      if (remainingDelay > 0) await new Promise(resolve => setTimeout(resolve, remainingDelay));
      return res.status(202).json({ message: GENERIC_RESET_MESSAGE });
    } catch (error) {
      console.error('Password reset request failed:', error?.message || 'database error');
      return res.status(503).json({ error: 'Password recovery is temporarily unavailable. Please try again later.' });
    }
  });

  router.post('/reset-password', createLimiter(10, 15 * 60 * 1000), async (req, res) => {
    const body = requestBody(req);
    const token = typeof body.token === 'string' ? body.token : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!/^[A-Za-z0-9_-]{40,50}$/.test(token) || !validateNewPassword(password)) {
      return res.status(400).json({ error: 'Enter a valid reset link and a password containing 10–72 characters.' });
    }

    try {
      const tokenHash = hashToken(token);
      const now = new Date();
      const user = await users.findOne({
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: { $gt: now }
      });
      if (!user) return res.status(400).json({ error: INVALID_RESET_MESSAGE });

      const passwordFields = await hashPassword(password);
      // The token check, password update and token removal happen atomically
      // on the user document, so concurrent reuse can succeed only once.
      const update = await users.updateOne(
        {
          id: user.id,
          passwordResetTokenHash: tokenHash,
          passwordResetExpiresAt: { $gt: new Date() }
        },
        {
          $set: { ...passwordFields, updatedAt: new Date(), passwordChangedAt: new Date() },
          $inc: { sessionVersion: 1 },
          $unset: { passwordResetTokenHash: '', passwordResetExpiresAt: '', passwordResetRequestedAt: '' }
        }
      );
      if (update.matchedCount !== 1) return res.status(400).json({ error: INVALID_RESET_MESSAGE });

      // sessionVersion is checked by /me, so older sessions remain invalid
      // even if the best-effort bulk cleanup is temporarily unavailable.
      try {
        await sessions.deleteMany({ userId: user.id });
      } catch (cleanupError) {
        console.error('Old session cleanup failed after password reset:', cleanupError?.message || 'database error');
      }
      if (mailer?.configured) {
        setImmediate(() => {
          mailer.sendPasswordChanged({ email: user.email, name: user.name })
            .catch(error => console.error('Password change notification failed:', error?.message || 'SMTP error'));
        });
      }
      return res.json({ message: 'Your password has been reset. Please sign in with your new password.' });
    } catch (error) {
      console.error('Password reset failed:', error?.message || 'database error');
      return res.status(503).json({ error: 'Your password could not be reset right now. Please try again.' });
    }
  });

  return router;
}
