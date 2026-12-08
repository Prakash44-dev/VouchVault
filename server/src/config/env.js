import dotenv from 'dotenv';

dotenv.config();

export function getEnv() {
  return {
    port: Number(process.env.PORT || 5000),
    nodeEnv: process.env.NODE_ENV || 'development',
    mongodbUri: process.env.MONGODB_URI || '',
    sessionSecret: process.env.SESSION_SECRET || 'dev-session-secret-change-in-prod',
    auditHmacSecret: process.env.AUDIT_HMAC_SECRET || 'dev-audit-hmac-secret-change-in-prod',
    clientUrl:
      process.env.CLIENT_URL ||
      process.env.RENDER_EXTERNAL_URL ||
      'http://localhost:5173',
    maxFileSizeBytes: Number(process.env.MAX_FILE_SIZE_MB || 10) * 1024 * 1024,
    adminBootstrapEmail: (process.env.ADMIN_BOOTSTRAP_EMAIL || '').trim().toLowerCase(),
    serveClient: process.env.SERVE_CLIENT === 'true',
  };
}
