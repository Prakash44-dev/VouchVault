import mongoose from 'mongoose';
import { AuditLog, AUDIT_ACTIONS } from '../models/AuditLog.js';
import { Document } from '../models/Document.js';
import { verifyAuditChain } from '../services/auditService.js';

export async function listAuditLogs(req, res, next) {
  try {
    const actionFilter =
      typeof req.query?.action === 'string' && AUDIT_ACTIONS.includes(req.query.action)
        ? req.query.action
        : null;

    const filter = {};
    if (actionFilter) {
      filter.action = actionFilter;
    }

    if (req.user.role !== 'ADMIN') {
      const ownedDocs = await Document.find({ ownerId: req.user._id }).select('_id').lean();
      const ownedIds = ownedDocs.map((d) => d._id);
      filter.documentId = { $in: ownedIds };
    }

    const [logs, verification] = await Promise.all([
      AuditLog.find(filter).sort({ sequence: -1 }).limit(200),
      verifyAuditChain(req.app.locals.auditHmacSecret),
    ]);

    return res.json({
      logs: logs.map((l) => l.toJSON()),
      verification:
        req.user.role === 'ADMIN'
          ? verification
          : {
              valid: verification.valid,
              checkedCount: verification.checkedCount,
            },
    });
  } catch (err) {
    return next(err);
  }
}

export async function getDocumentAuditLogs(req, res, next) {
  try {
    const { documentId } = req.params;
    if (!mongoose.isValidObjectId(documentId)) {
      return res.status(400).json({ error: 'Invalid document id' });
    }

    const doc = await Document.findById(documentId).lean();
    const isAdmin = req.user.role === 'ADMIN';
    if (!doc) {
      return res.status(isAdmin ? 404 : 403).json({
        error: isAdmin ? 'Document not found' : 'Only the document owner or admin can view audit logs',
      });
    }

    const isOwner = doc.ownerId.toString() === req.user._id.toString();
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ error: 'Only the document owner or admin can view audit logs' });
    }

    const logs = await AuditLog.find({ documentId: doc._id }).sort({ sequence: -1 }).limit(200);
    return res.json({ logs: logs.map((l) => l.toJSON()) });
  } catch (err) {
    return next(err);
  }
}

export async function verifyAuditLogs(req, res, next) {
  try {
    const verification = await verifyAuditChain(req.app.locals.auditHmacSecret);
    if (req.user.role === 'ADMIN') {
      return res.json({ verification });
    }
    return res.json({
      verification: {
        valid: verification.valid,
        checkedCount: verification.checkedCount,
        expectedTotal: verification.expectedTotal,
      },
    });
  } catch (err) {
    return next(err);
  }
}
