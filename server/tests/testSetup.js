import mongoose from 'mongoose';
import MongoStore from 'connect-mongo';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { runMigrations } from '../scripts/migrate.js';

let mongod;

export const TEST_AUDIT_SECRET = 'test-audit-hmac-secret-0123456789abcdef';
export const TEST_SESSION_SECRET = 'test-session-secret-0123456789abcdef';

export async function startTestDb() {
  mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri();
  await mongoose.connect(uri);
  await runMigrations();
  return uri;
}

export async function clearTestDb() {
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
  await runMigrations();
}

export async function stopTestDb() {
  await mongoose.disconnect();
  if (mongod) {
    await mongod.stop();
  }
}

export function createTestApp(extra = {}) {
  const sessionStore = MongoStore.create({
    client: mongoose.connection.getClient(),
    collectionName: 'sessions',
    ttl: 3600,
  });

  return createApp({
    nodeEnv: 'test',
    sessionSecret: TEST_SESSION_SECRET,
    auditHmacSecret: TEST_AUDIT_SECRET,
    sessionStore,
    ...extra,
  });
}
