import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { AuditLog } from '../src/models/AuditLog.js';
import { Counter } from '../src/models/Counter.js';
import { Document } from '../src/models/Document.js';
import { User } from '../src/models/User.js';
import { recordAuditEvent, verifyAuditChain } from '../src/services/auditService.js';
import {
  startTestDb,
  stopTestDb,
  clearTestDb,
  createTestApp,
  TEST_AUDIT_SECRET,
} from './testSetup.js';

describe('Tamper-Evident Audit Trail (G5)', () => {
  let app;

  beforeAll(async () => {
    await startTestDb();
    app = createTestApp();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await stopTestDb();
  });

  it('blocks Mongoose update and delete operations on AuditLog', async () => {
    const entry = await recordAuditEvent(
      {
        actorEmail: 'alice@example.com',
        action: 'LOGIN',
      },
      TEST_AUDIT_SECRET
    );

    await expect(
      AuditLog.updateOne({ _id: entry._id }, { $set: { action: 'UPLOAD' } })
    ).rejects.toThrow(/append-only/i);

    await expect(
      AuditLog.findOneAndUpdate({ _id: entry._id }, { $set: { actorEmail: 'mallory@evil.com' } })
    ).rejects.toThrow(/append-only/i);

    await expect(AuditLog.deleteOne({ _id: entry._id })).rejects.toThrow(/append-only/i);
    await expect(AuditLog.deleteMany({})).rejects.toThrow(/append-only/i);
    await expect(Counter.deleteOne({ _id: 'audit_log_sequence' })).rejects.toThrow(/cannot be deleted/i);
  });

  it('rejects HTTP PUT/PATCH/DELETE attempts against audit endpoints', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'StrongPassword123!',
    });

    const delRes = await agent.delete('/api/audit').set('Origin', 'http://localhost:5173');
    expect(delRes.status).toBe(404);

    const patchRes = await agent.patch('/api/audit').set('Origin', 'http://localhost:5173');
    expect(patchRes.status).toBe(404);
  });

  it('detects direct MongoDB field tampering, middle-row deletion, and trailing-row deletion', async () => {
    await recordAuditEvent({ actorEmail: 'a@example.com', action: 'REGISTER' }, TEST_AUDIT_SECRET);
    await recordAuditEvent({ actorEmail: 'a@example.com', action: 'LOGIN' }, TEST_AUDIT_SECRET);
    await recordAuditEvent({ actorEmail: 'a@example.com', action: 'UPLOAD' }, TEST_AUDIT_SECRET);

    const clean = await verifyAuditChain(TEST_AUDIT_SECRET);
    expect(clean.valid).toBe(true);
    expect(clean.checkedCount).toBe(3);

    // 1. Simulate raw DB-level tampering bypassing Mongoose hooks
    const rawCollection = mongoose.connection.db.collection('auditlogs');
    await rawCollection.updateOne({ sequence: 2 }, { $set: { actorEmail: 'attacker@evil.com' } });

    const afterTamper = await verifyAuditChain(TEST_AUDIT_SECRET);
    expect(afterTamper.valid).toBe(false);
    expect(afterTamper.brokenAtSequence).toBe(2);
    expect(afterTamper.reason).toMatch(/HMAC mismatch/i);

    // 2. Simulate deleting a middle entry
    await rawCollection.deleteOne({ sequence: 2 });
    const afterMiddleDelete = await verifyAuditChain(TEST_AUDIT_SECRET);
    expect(afterMiddleDelete.valid).toBe(false);
    expect(afterMiddleDelete.brokenAtSequence).toBe(2);

    // 3. Reset clean chain of 2 entries and delete the trailing entry
    await clearTestDb();
    await recordAuditEvent({ actorEmail: 'a@example.com', action: 'REGISTER' }, TEST_AUDIT_SECRET);
    await recordAuditEvent({ actorEmail: 'a@example.com', action: 'LOGIN' }, TEST_AUDIT_SECRET);
    await rawCollection.deleteOne({ sequence: 2 });

    const afterTailDelete = await verifyAuditChain(TEST_AUDIT_SECRET);
    expect(afterTailDelete.valid).toBe(false);
    expect(afterTailDelete.brokenAtSequence).toBe(2);
    expect(afterTailDelete.reason).toMatch(/Trailing audit record/i);

    // 4. Combined attack: attacker deletes trailing record AND lowers Counter.seq to match
    await mongoose.connection.db
      .collection('counters')
      .updateOne({ _id: 'audit_log_sequence' }, { $set: { seq: 1 } });
    const afterCombinedTamper = await verifyAuditChain(TEST_AUDIT_SECRET);
    expect(afterCombinedTamper.valid).toBe(false);
    expect(afterCombinedTamper.reason).toMatch(/Counter HMAC mismatch/i);
  });

  it('scopes audit logs so non-owners cannot view another owner document audit log (G4/G5)', async () => {
    const alice = request.agent(app);
    await alice.post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'StrongPassword123!',
    });

    const bob = request.agent(app);
    await bob.post('/api/auth/register').send({
      name: 'Bob',
      email: 'bob@example.com',
      password: 'StrongPassword123!',
    });

    const aliceUser = await User.findOne({ email: 'alice@example.com' });
    const doc = await Document.create({
      ownerId: aliceUser._id,
      title: 'Secret Plan',
      originalName: 'secret.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 128,
      gridFsFileId: new mongoose.Types.ObjectId(),
      sha256: 'abc123',
    });

    await recordAuditEvent(
      {
        actorId: aliceUser._id,
        actorEmail: aliceUser.email,
        action: 'UPLOAD',
        documentId: doc._id,
        documentTitle: doc.title,
      },
      TEST_AUDIT_SECRET
    );

    const aliceLogs = await alice.get(`/api/audit/documents/${doc._id}`);
    expect(aliceLogs.status).toBe(200);
    expect(aliceLogs.body.logs).toHaveLength(1);

    const bobDocLogs = await bob.get(`/api/audit/documents/${doc._id}`);
    expect(bobDocLogs.status).toBe(403);

    const bobAllLogs = await bob.get('/api/audit');
    expect(bobAllLogs.status).toBe(200);
    expect(bobAllLogs.body.logs).toHaveLength(0);
  });
});
