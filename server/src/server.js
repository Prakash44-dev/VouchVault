import MongoStore from 'connect-mongo';
import { getEnv } from './config/env.js';
import { connectDatabase } from './config/db.js';
import { createApp } from './app.js';
import { runMigrations } from '../scripts/migrate.js';

async function startServer() {
  const env = getEnv();
  const connection = await connectDatabase(env.mongodbUri);
  await runMigrations();

  const sessionStore = MongoStore.create({
    client: connection.getClient(),
    collectionName: 'sessions',
    ttl: 60 * 60 * 24,
  });

  const app = createApp({
    clientUrl: env.clientUrl,
    nodeEnv: env.nodeEnv,
    sessionSecret: env.sessionSecret,
    auditHmacSecret: env.auditHmacSecret,
    adminBootstrapEmail: env.adminBootstrapEmail,
    maxFileSizeBytes: env.maxFileSizeBytes,
    serveClient: env.serveClient,
    sessionStore,
  });

  app.listen(env.port, () => {
    console.log(`TrustVault server listening on port ${env.port} (${env.nodeEnv})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TrustVault server:', err);
  process.exit(1);
});
