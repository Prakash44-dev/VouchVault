import { getEnv } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { Document } from '../src/models/Document.js';
import { Permission } from '../src/models/Permission.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { Counter } from '../src/models/Counter.js';

export async function runMigrations() {
  await Promise.all([
    User.syncIndexes(),
    Document.syncIndexes(),
    Permission.syncIndexes(),
    AuditLog.syncIndexes(),
    Counter.syncIndexes(),
  ]);

  await Counter.findByIdAndUpdate(
    'audit_log_sequence',
    { $setOnInsert: { seq: 0, headHash: 'GENESIS', hmac: null } },
    { upsert: true }
  );
}

const isDirectExecution =
  process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));

if (isDirectExecution) {
  const env = getEnv();
  connectDatabase(env.mongodbUri)
    .then(async () => {
      await runMigrations();
      console.log('Database indexes and audit counter verified successfully.');
      await disconnectDatabase();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Migration failed:', err);
      await disconnectDatabase();
      process.exit(1);
    });
}
