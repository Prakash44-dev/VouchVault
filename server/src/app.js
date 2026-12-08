import express from 'express';
import session from 'express-session';
import helmet from 'helmet';
import cors from 'cors';
import { createAuthRouter } from './routes/authRoutes.js';
import { createAuditRouter } from './routes/auditRoutes.js';
import { createDocumentRouter } from './routes/documentRoutes.js';

export function createApp({
  clientUrl = 'http://localhost:5173',
  nodeEnv = process.env.NODE_ENV || 'development',
  sessionSecret = 'dev-session-secret-change-in-prod',
  auditHmacSecret = 'dev-audit-hmac-secret-change-in-prod',
  adminBootstrapEmail = '',
  maxFileSizeBytes = 10 * 1024 * 1024,
  sessionStore = undefined,
} = {}) {
  const app = express();

  app.locals.auditHmacSecret = auditHmacSecret;
  app.locals.adminBootstrapEmail = adminBootstrapEmail;
  app.locals.maxFileSizeBytes = maxFileSizeBytes;

  if (nodeEnv === 'production' && !sessionStore) {
    throw new Error('A persistent MongoDB sessionStore is required in production.');
  }

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      origin: clientUrl,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.use(
    session({
      name: 'trustvault.sid',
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
    res.json({ status: 'ok', service: 'trustvault-api' });
  });

  app.use('/api/auth', createAuthRouter({ nodeEnv }));
  app.use('/api/documents', createDocumentRouter({ maxFileSizeBytes }));
  app.use('/api/audit', createAuditRouter());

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
