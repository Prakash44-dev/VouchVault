import mongoose from 'mongoose';
import { Document } from '../models/Document.js';
import { Permission } from '../models/Permission.js';
import { User } from '../models/User.js';
import { recordAuditEvent } from '../services/auditService.js';
import {
  deleteGridFsFile,
  openGridFsDownloadStream,
  sanitizeFilename,
  saveBufferToGridFs,
  validateUploadedFile,
} from '../services/storageService.js';

export async function uploadDocument(req, res, next) {
  try {
    const validated = validateUploadedFile(req.file);
    const rawTitle = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const title = (rawTitle || validated.safeName).slice(0, 160);

    const gridFsFileId = await saveBufferToGridFs({
      buffer: req.file.buffer,
      filename: validated.safeName,
      mimeType: validated.mimeType,
      metadata: {
        ownerId: req.user._id.toString(),
        sha256: validated.sha256,
      },
    });

    const doc = await Document.create({
      ownerId: req.user._id,
      title,
      originalName: validated.safeName,
      mimeType: validated.mimeType,
      sizeBytes: validated.sizeBytes,
      gridFsFileId,
      sha256: validated.sha256,
    });

    try {
      await recordAuditEvent(
        {
          actorId: req.user._id,
          actorEmail: req.user.email,
          action: 'UPLOAD',
          documentId: doc._id,
          documentTitle: doc.title,
          outcome: 'SUCCESS',
        },
        req.app.locals.auditHmacSecret
      );
    } catch (auditErr) {
      await Document.deleteOne({ _id: doc._id }).catch(() => {});
      await deleteGridFsFile(gridFsFileId).catch(() => {});
      throw auditErr;
    }

    return res.status(201).json({ document: doc.toJSON() });
  } catch (err) {
    return next(err);
  }
}

export async function listOwnedDocuments(req, res, next) {
  try {
    const docs = await Document.find({ ownerId: req.user._id, isDeleted: false })
      .sort({ createdAt: -1 })
      .lean();

    const docIds = docs.map((d) => d._id);
    const activeShares = await Permission.find({
      documentId: { $in: docIds },
      status: 'ACTIVE',
    })
      .populate('sharedWithId', 'name email')
      .lean();

    const sharesByDoc = new Map();
    for (const share of activeShares) {
      const key = share.documentId.toString();
      if (!sharesByDoc.has(key)) sharesByDoc.set(key, []);
      if (share.sharedWithId) {
        sharesByDoc.get(key).push({
          id: share._id.toString(),
          userId: share.sharedWithId._id.toString(),
          name: share.sharedWithId.name,
          email: share.sharedWithId.email,
          permission: share.permission,
          grantedAt: share.grantedAt,
        });
      }
    }

    return res.json({
      documents: docs.map((d) => ({
        id: d._id.toString(),
        title: d.title,
        originalName: d.originalName,
        mimeType: d.mimeType,
        sizeBytes: d.sizeBytes,
        sha256: d.sha256,
        createdAt: d.createdAt,
        shares: sharesByDoc.get(d._id.toString()) || [],
      })),
    });
  } catch (err) {
    return next(err);
  }
}

export async function listSharedDocuments(req, res, next) {
  try {
    const permissions = await Permission.find({
      sharedWithId: req.user._id,
      status: 'ACTIVE',
    })
      .populate('documentId')
      .populate('ownerId', 'name email')
      .sort({ grantedAt: -1 })
      .lean();

    const documents = permissions
      .filter((p) => p.documentId && !p.documentId.isDeleted)
      .map((p) => ({
        id: p.documentId._id.toString(),
        title: p.documentId.title,
        originalName: p.documentId.originalName,
        mimeType: p.documentId.mimeType,
        sizeBytes: p.documentId.sizeBytes,
        createdAt: p.documentId.createdAt,
        permission: p.permission,
        grantedAt: p.grantedAt,
        owner: p.ownerId
          ? {
              id: p.ownerId._id.toString(),
              name: p.ownerId.name,
              email: p.ownerId.email,
            }
          : null,
      }));

    return res.json({ documents });
  } catch (err) {
    return next(err);
  }
}

export async function getDocumentDetails(req, res, next) {
  try {
    const { doc, accessLevel, canView, canDownload, canManage } = req.docAccess;
    const owner = await User.findById(doc.ownerId).select('name email').lean();

    return res.json({
      document: {
        ...doc.toJSON(),
        owner: owner
          ? {
              id: owner._id.toString(),
              name: owner.name,
              email: owner.email,
            }
          : null,
      },
      accessLevel,
      canView,
      canDownload,
      canManage,
    });
  } catch (err) {
    return next(err);
  }
}

function streamDocument(req, res, next, disposition) {
  const { doc } = req.docAccess;
  const safeFile = sanitizeFilename(doc.originalName);

  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('Content-Disposition', `${disposition}; filename="${safeFile}"`);
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const stream = openGridFsDownloadStream(doc.gridFsFileId);
  stream.on('error', (err) => {
    if (!res.headersSent) {
      return next(err);
    }
    res.destroy(err);
  });
  stream.pipe(res);
}

export async function viewDocument(req, res, next) {
  try {
    const { doc, accessLevel } = req.docAccess;

    await recordAuditEvent(
      {
        actorId: req.user._id,
        actorEmail: req.user.email,
        action: 'VIEW',
        documentId: doc._id,
        documentTitle: doc.title,
        permission: accessLevel === 'VIEW' || accessLevel === 'DOWNLOAD' ? accessLevel : null,
        outcome: 'SUCCESS',
      },
      req.app.locals.auditHmacSecret
    );

    return streamDocument(req, res, next, 'inline');
  } catch (err) {
    return next(err);
  }
}

export async function downloadDocument(req, res, next) {
  try {
    const { doc, accessLevel } = req.docAccess;

    await recordAuditEvent(
      {
        actorId: req.user._id,
        actorEmail: req.user.email,
        action: 'DOWNLOAD',
        documentId: doc._id,
        documentTitle: doc.title,
        permission: accessLevel === 'VIEW' || accessLevel === 'DOWNLOAD' ? accessLevel : null,
        outcome: 'SUCCESS',
      },
      req.app.locals.auditHmacSecret
    );

    return streamDocument(req, res, next, 'attachment');
  } catch (err) {
    return next(err);
  }
}

export async function listDocumentPermissions(req, res, next) {
  try {
    const { doc } = req.docAccess;
    const permissions = await Permission.find({ documentId: doc._id })
      .populate('sharedWithId', 'name email')
      .sort({ createdAt: -1 })
      .lean();

    return res.json({
      permissions: permissions.map((p) => ({
        id: p._id.toString(),
        userId: p.sharedWithId?._id?.toString() || p.sharedWithId?.toString(),
        name: p.sharedWithId?.name || 'Unknown',
        email: p.sharedWithId?.email || '',
        permission: p.permission,
        status: p.status,
        grantedAt: p.grantedAt,
        revokedAt: p.revokedAt,
      })),
    });
  } catch (err) {
    return next(err);
  }
}

export async function shareDocument(req, res, next) {
  try {
    const { doc } = req.docAccess;
    const permissionLevel = req.body?.permission;
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const targetUserId = typeof req.body?.targetUserId === 'string' ? req.body.targetUserId : '';

    if (permissionLevel !== 'VIEW' && permissionLevel !== 'DOWNLOAD') {
      return res.status(400).json({ error: 'Permission must be VIEW or DOWNLOAD' });
    }

    let targetUser = null;
    if (targetUserId) {
      if (!mongoose.isValidObjectId(targetUserId)) {
        return res.status(400).json({ error: 'Invalid targetUserId' });
      }
      targetUser = await User.findById(targetUserId);
    } else if (email) {
      targetUser = await User.findOne({ email });
    } else {
      return res.status(400).json({ error: 'Recipient email or targetUserId is required' });
    }

    if (!targetUser) {
      return res.status(404).json({ error: 'Target user not found' });
    }

    if (targetUser._id.toString() === doc.ownerId.toString()) {
      return res.status(400).json({ error: 'Cannot share a document with its owner' });
    }

    const previousActive = await Permission.findOne({
      documentId: doc._id,
      sharedWithId: targetUser._id,
      status: 'ACTIVE',
    });

    if (previousActive) {
      previousActive.status = 'REVOKED';
      previousActive.revokedAt = new Date();
      previousActive.revokedBy = req.user._id;
      await previousActive.save();
    }

    const created = await Permission.create({
      documentId: doc._id,
      ownerId: doc.ownerId,
      sharedWithId: targetUser._id,
      permission: permissionLevel,
      status: 'ACTIVE',
      grantedAt: new Date(),
    });

    try {
      await recordAuditEvent(
        {
          actorId: req.user._id,
          actorEmail: req.user.email,
          action: 'SHARE',
          documentId: doc._id,
          documentTitle: doc.title,
          targetUserId: targetUser._id,
          targetEmail: targetUser.email,
          permission: permissionLevel,
          outcome: 'SUCCESS',
        },
        req.app.locals.auditHmacSecret
      );
    } catch (auditErr) {
      await Permission.deleteOne({ _id: created._id }).catch(() => {});
      if (previousActive) {
        previousActive.status = 'ACTIVE';
        previousActive.revokedAt = null;
        previousActive.revokedBy = null;
        await previousActive.save().catch(() => {});
      }
      throw auditErr;
    }

    return res.status(201).json({
      permission: {
        id: created._id.toString(),
        userId: targetUser._id.toString(),
        name: targetUser.name,
        email: targetUser.email,
        permission: created.permission,
        status: created.status,
        grantedAt: created.grantedAt,
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function revokeDocumentAccess(req, res, next) {
  try {
    const { doc } = req.docAccess;
    const targetUserId =
      req.params.targetUserId ||
      (typeof req.body?.targetUserId === 'string' ? req.body.targetUserId : '');
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';

    let targetUser = null;
    if (targetUserId) {
      if (!mongoose.isValidObjectId(targetUserId)) {
        return res.status(400).json({ error: 'Invalid targetUserId' });
      }
      targetUser = await User.findById(targetUserId);
    } else if (email) {
      targetUser = await User.findOne({ email });
    } else {
      return res.status(400).json({ error: 'targetUserId or email is required to revoke access' });
    }

    if (!targetUser) {
      return res.status(404).json({ error: 'Target user not found' });
    }

    const activePerm = await Permission.findOne({
      documentId: doc._id,
      sharedWithId: targetUser._id,
      status: 'ACTIVE',
    });

    if (!activePerm) {
      return res.status(404).json({ error: 'No active share found for this user' });
    }

    activePerm.status = 'REVOKED';
    activePerm.revokedAt = new Date();
    activePerm.revokedBy = req.user._id;
    await activePerm.save();

    try {
      await recordAuditEvent(
        {
          actorId: req.user._id,
          actorEmail: req.user.email,
          action: 'REVOKE',
          documentId: doc._id,
          documentTitle: doc.title,
          targetUserId: targetUser._id,
          targetEmail: targetUser.email,
          permission: activePerm.permission,
          outcome: 'SUCCESS',
        },
        req.app.locals.auditHmacSecret
      );
    } catch (auditErr) {
      activePerm.status = 'ACTIVE';
      activePerm.revokedAt = null;
      activePerm.revokedBy = null;
      await activePerm.save().catch(() => {});
      throw auditErr;
    }

    return res.json({
      revoked: true,
      targetUserId: targetUser._id.toString(),
      targetEmail: targetUser.email,
    });
  } catch (err) {
    return next(err);
  }
}

export async function deleteDocument(req, res, next) {
  try {
    const { doc } = req.docAccess;

    doc.isDeleted = true;
    doc.deletedAt = new Date();
    await doc.save();

    await Permission.updateMany(
      { documentId: doc._id, status: 'ACTIVE' },
      { $set: { status: 'REVOKED', revokedAt: new Date(), revokedBy: req.user._id } }
    );

    await deleteGridFsFile(doc.gridFsFileId);

    await recordAuditEvent(
      {
        actorId: req.user._id,
        actorEmail: req.user.email,
        action: 'DELETE',
        documentId: doc._id,
        documentTitle: doc.title,
        outcome: 'SUCCESS',
      },
      req.app.locals.auditHmacSecret
    );

    return res.json({ deleted: true, id: doc._id.toString() });
  } catch (err) {
    return next(err);
  }
}
