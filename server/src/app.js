import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import session from 'express-session';
import helmet from 'helmet';
import cors from 'cors';
import { createAuthRouter } from './routes/authRoutes.js';
import { createAuditRouter } from './routes/auditRoutes.js';
import { createDocumentRouter } from './routes/documentRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp({
  clientUrl = 'http://localhost:5173',
  nodeEnv = process.env.NODE_ENV || 'development',
  sessionSecret = 'dev-session-secret-change-in-prod',
  auditHmacSecret = 'dev-audit-hmac-secret-change-in-prod',
  adminBootstrapEmail = '',
  maxFileSizeBytes = 10 * 1024 * 1024,
  serveClient = false,
  sessionStore = undefined,
} = {}) {
  const app = express();

  app.locals.auditHmacSecret = auditHmacSecret;
  app.locals.adminBootstrapEmail = adminBootstrapEmail;
  app.locals.maxFileSizeBytes = maxFileSizeBytes;

  if (nodeEnv === 'production') {
    if (!sessionStore) {
      throw new Error('A persistent MongoDB sessionStore is required in production.');
    }
    if (
      !sessionSecret ||
      sessionSecret === 'dev-session-secret-change-in-prod' ||
      sessionSecret.length < 32
    ) {
      throw new Error('A strong SESSION_SECRET (>= 32 chars) is required in production.');
    }
    if (
      !auditHmacSecret ||
      auditHmacSecret === 'dev-audit-hmac-secret-change-in-prod' ||
      auditHmacSecret.length < 32
    ) {
      throw new Error('A strong AUDIT_HMAC_SECRET (>= 32 chars) is required in production.');
    }
  }

  app.set('trust proxy', 1);
  const cspDirectives = {
    ...helmet.contentSecurityPolicy.getDefaultDirectives(),
    'frame-src': ["'self'"],
    'object-src': ["'self'"],
    'upgrade-insecure-requests': nodeEnv === 'production' ? [] : null,
  };
  app.use(
    helmet({
      hsts: nodeEnv === 'production' ? undefined : false,
      contentSecurityPolicy: {
        useDefaults: false,
        directives: cspDirectives,
      },
    })
  );
  app.use(
    cors({
      origin: clientUrl,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  const allowedOrigin = clientUrl.replace(/\/+$/, '');
  app.use('/api', (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      return next();
    }
    const origin = req.headers.origin;
    let sourceOrigin = origin ? origin.replace(/\/+$/, '') : '';
    if (!sourceOrigin && req.headers.referer) {
      try {
        sourceOrigin = new URL(req.headers.referer).origin;
      } catch {
        return res.status(403).json({ error: 'Invalid Referer header on state-changing request' });
      }
    }
    if (!sourceOrigin) {
      if (req.headers.cookie) {
        return res
          .status(403)
          .json({ error: 'Origin or Referer header required for cookie-authenticated requests' });
      }
      return next();
    }
    const hostHeader = req.get('host');
    const sameHostOrigin = hostHeader ? `${req.protocol}://${hostHeader}` : '';
    if (sourceOrigin === allowedOrigin || sourceOrigin === sameHostOrigin) {
      return next();
    }
    return res.status(403).json({ error: 'Cross-origin state-changing request rejected' });
  });

  app.use(
    session({
      name: 'vouchvault.sid',
      secret: sessionSecret,
      resave: false,
      saveUninitialized: false,
      store: sessionStore,
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: nodeEnv === 'production',
        maxAge: 24 * 60 * 60 * 1000,
      },
    })
  );

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'vouchvault-api' });
  });

  app.use('/api/auth', createAuthRouter({ nodeEnv }));
  app.use('/api/documents', createDocumentRouter({ maxFileSizeBytes }));
  app.use('/api/audit', createAuditRouter());

  if (serveClient) {
    const clientDistDir = path.resolve(__dirname, '../../client/dist');
    const indexHtml = path.join(clientDistDir, 'index.html');
    if (fs.existsSync(indexHtml)) {
      app.use(express.static(clientDistDir));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api/')) return next();
        return res.sendFile(indexHtml);
      });
    }
  } else if (nodeEnv === 'development') {
    app.get('/', (_req, res) => {
      return res.redirect(clientUrl);
    });
  }

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  app.use((err, _req, res, _next) => {
    if (err?.name === 'MulterError') {
      const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      return res.status(status).json({ error: err.message });
    }
    const status = err.status || 500;
    const message = status >= 500 ? 'Internal server error' : err.message;
    return res.status(status).json({ error: message });
  });

  return app;
}
