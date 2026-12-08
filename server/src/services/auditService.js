import crypto from 'node:crypto';
import { AuditLog } from '../models/AuditLog.js';
import { Counter } from '../models/Counter.js';

const GENESIS_HASH = 'GENESIS';
const AUDIT_COUNTER_ID = 'audit_log_sequence';

let writeQueue = Promise.resolve();

function enqueueAuditWrite(fn) {
  const next = writeQueue.then(fn, fn);
  writeQueue = next.catch(() => {});
  return next;
}

export function computeAuditHmac(entry, secret) {
  const payload = JSON.stringify([
    entry.sequence,
    entry.occurredAt,
    entry.actorId ? entry.actorId.toString() : null,
    entry.actorEmail,
    entry.action,
    entry.documentId ? entry.documentId.toString() : null,
    entry.documentTitle ?? null,
    entry.targetUserId ? entry.targetUserId.toString() : null,
    entry.targetEmail ?? null,
    entry.permission ?? null,
    entry.outcome,
    entry.prevHash,
  ]);

  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

export async function recordAuditEvent(
  {
    actorId = null,
    actorEmail,
    action,
    documentId = null,
    documentTitle = null,
    targetUserId = null,
    targetEmail = null,
    permission = null,
    outcome = 'SUCCESS',
  },
  auditHmacSecret
) {
  if (!auditHmacSecret) {
    throw new Error('AUDIT_HMAC_SECRET is required for audit logging.');
  }

  return enqueueAuditWrite(async () => {
    const maxAttempts = 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const latest = await AuditLog.findOne().sort({ sequence: -1 }).lean();
      const sequence = latest ? latest.sequence + 1 : 1;
      const prevHash = latest ? latest.entryHash : GENESIS_HASH;
      const occurredAt = new Date().toISOString();

      const candidate = {
        sequence,
        actorId,
        actorEmail: actorEmail.toLowerCase(),
        action,
        documentId,
        documentTitle,
        targetUserId,
        targetEmail: targetEmail ? targetEmail.toLowerCase() : null,
        permission,
        outcome,
        occurredAt,
        prevHash,
      };

      const entryHash = computeAuditHmac(candidate, auditHmacSecret);

      try {
        const created = await AuditLog.create({ ...candidate, entryHash });
        await Counter.findByIdAndUpdate(
          AUDIT_COUNTER_ID,
          { $max: { seq: sequence } },
          { upsert: true }
        );
        return created;
      } catch (err) {
        if (err?.code === 11000 && attempt < maxAttempts) {
          continue;
        }
        throw err;
      }
    }

    throw new Error('Failed to record audit event after sequence retries.');
  });
}

export async function verifyAuditChain(auditHmacSecret) {
  const [entries, counter] = await Promise.all([
    AuditLog.find().sort({ sequence: 1 }).lean(),
    Counter.findById(AUDIT_COUNTER_ID).lean(),
  ]);

  const expectedTotal = counter ? counter.seq : 0;
  let expectedPrevHash = GENESIS_HASH;

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    const expectedSequence = i + 1;

    if (entry.sequence !== expectedSequence) {
      return {
        valid: false,
        checkedCount: i,
        expectedTotal,
        reason: `Sequence gap or out-of-order entry at position ${expectedSequence} (found ${entry.sequence})`,
        brokenAtSequence: expectedSequence,
      };
    }

    if (entry.prevHash !== expectedPrevHash) {
      return {
        valid: false,
        checkedCount: i,
        expectedTotal,
        reason: `Broken prevHash link at sequence ${entry.sequence}`,
        brokenAtSequence: entry.sequence,
      };
    }

    const recomputed = computeAuditHmac(entry, auditHmacSecret);
    if (recomputed !== entry.entryHash) {
      return {
        valid: false,
        checkedCount: i,
        expectedTotal,
        reason: `HMAC mismatch at sequence ${entry.sequence}`,
        brokenAtSequence: entry.sequence,
      };
    }

    expectedPrevHash = entry.entryHash;
  }

  if (entries.length !== expectedTotal) {
    return {
      valid: false,
      checkedCount: entries.length,
      expectedTotal,
      reason: `Trailing audit record(s) missing: expected ${expectedTotal} entries, found ${entries.length}`,
      brokenAtSequence: entries.length + 1,
    };
  }

  return {
    valid: true,
    checkedCount: entries.length,
    expectedTotal,
    headHash: entries.length > 0 ? entries[entries.length - 1].entryHash : GENESIS_HASH,
  };
}
