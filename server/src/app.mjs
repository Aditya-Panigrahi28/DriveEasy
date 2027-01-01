import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { createAuthRouter } from './auth-routes.mjs';
import { validateServerConfig } from './config.mjs';

export function createApp({ db, collections, env = process.env, mailer }) {
  const app = express();
  const { appOrigin } = validateServerConfig(env, Boolean(mailer?.configured));
  app.disable('x-powered-by');
  if (env.TRUST_PROXY === 'true') app.set('trust proxy', 1);

  app.use(helmet({
    crossOriginResourcePolicy: { policy: 'same-site' },
    hsts: env.NODE_ENV === 'production' ? { maxAge: 15_552_000, includeSubDomains: true } : false
  }));
  app.use(cors({
    origin(origin, callback) {
      if (!origin || origin === appOrigin) return callback(null, true);
      return callback(new Error('Origin is not allowed.'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type']
  }));
  app.use(express.json({ limit: '16kb', strict: true }));

  app.get('/api/health', async (_req, res) => {
    try {
      await db.command({ ping: 1 });
      return res.json({ status: 'ok', database: 'connected', emailConfigured: Boolean(mailer?.configured) });
    } catch {
      return res.status(503).json({ status: 'error', database: 'disconnected', emailConfigured: Boolean(mailer?.configured) });
    }
  });

  app.use('/api/auth', (req, res, next) => {
    if (req.method !== 'GET') {
      const origin = req.get('origin');
      if (!origin || origin !== appOrigin) return res.status(403).json({ error: 'Request origin is not allowed.' });
    }
    next();
  }, createAuthRouter({ collections, env, mailer }));

  app.use((_req, res) => res.status(404).json({ error: 'The requested API endpoint was not found.' }));
  app.use((error, _req, res, _next) => {
    if (error?.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large.' });
    if (error instanceof SyntaxError && 'body' in error) return res.status(400).json({ error: 'Request body must contain valid JSON.' });
    if (error?.message === 'Origin is not allowed.') return res.status(403).json({ error: 'Request origin is not allowed.' });
    console.error('Unhandled API error:', error?.message || 'unknown error');
    return res.status(500).json({ error: 'An unexpected server error occurred.' });
  });
  return app;
}
