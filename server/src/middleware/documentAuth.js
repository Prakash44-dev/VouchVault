import mongoose from 'mongoose';
import { Document } from '../models/Document.js';
import { Permission } from '../models/Permission.js';

export async function resolveDocumentAccess(documentId, user) {
  if (!mongoose.isValidObjectId(documentId)) {
    return { errorStatus: 400, errorMessage: 'Invalid document id' };
  }

  const doc = await Document.findById(documentId);
  if (!doc || doc.isDeleted) {
    if ((doc && doc.ownerId.toString() === user._id.toString()) || user.role === 'ADMIN') {
      return { errorStatus: 404, errorMessage: 'Document not found' };
    }
    return {
      errorStatus: 403,
      errorMessage: 'Access denied: you do not have permission for this document',
    };
  }

  const isOwner = doc.ownerId.toString() === user._id.toString();
  if (isOwner) {
    return {
      doc,
      accessLevel: 'OWNER',
      canView: true,
      canDownload: true,
      canManage: true,
    };
  }

  const activePermission = await Permission.findOne({
    documentId: doc._id,
    sharedWithId: user._id,
    status: 'ACTIVE',
  }).lean();

  if (activePermission) {
    const isDownload = activePermission.permission === 'DOWNLOAD';
    return {
      doc,
      accessLevel: activePermission.permission,
      canView: true,
      canDownload: isDownload,
      canManage: user.role === 'ADMIN',
    };
  }

  if (user.role === 'ADMIN') {
    return {
      doc,
      accessLevel: 'ADMIN',
      canView: false,
      canDownload: false,
      canManage: true,
    };
  }

  return {
    errorStatus: 403,
    errorMessage: 'Access denied: you do not have permission for this document',
  };
}

export function requireDocumentCapability(capability) {
  return async (req, res, next) => {
    try {
      const result = await resolveDocumentAccess(req.params.id, req.user);
      if (result.errorStatus) {
        return res.status(result.errorStatus).json({ error: result.errorMessage });
      }

      if (capability === 'VIEW' && !result.canView) {
        return res.status(403).json({ error: 'Access denied: view permission required' });
      }
      if (capability === 'DOWNLOAD' && !result.canDownload) {
        return res
          .status(403)
          .json({ error: 'Access denied: download permission required (VIEW-only cannot download)' });
      }
      if (capability === 'MANAGE' && !result.canManage) {
        return res.status(403).json({ error: 'Access denied: only the document owner can manage it' });
      }

      req.docAccess = result;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
