import { Router } from 'express';
import multer from 'multer';
import {
  deleteDocument,
  downloadDocument,
  getDocumentDetails,
  listDocumentPermissions,
  listOwnedDocuments,
  listSharedDocuments,
  revokeDocumentAccess,
  shareDocument,
  uploadDocument,
  viewDocument,
} from '../controllers/documentController.js';
import { requireAuth } from '../middleware/auth.js';
import { requireDocumentCapability } from '../middleware/documentAuth.js';

export function createDocumentRouter({ maxFileSizeBytes = 10 * 1024 * 1024 } = {}) {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxFileSizeBytes,
      files: 1,
    },
  });

  router.use(requireAuth);

  router.post('/', upload.single('file'), uploadDocument);
  router.get('/owned', listOwnedDocuments);
  router.get('/shared', listSharedDocuments);

  router.get('/:id', requireDocumentCapability('VIEW'), getDocumentDetails);
  router.get('/:id/view', requireDocumentCapability('VIEW'), viewDocument);
  router.get('/:id/download', requireDocumentCapability('DOWNLOAD'), downloadDocument);

  router.get('/:id/permissions', requireDocumentCapability('MANAGE'), listDocumentPermissions);
  router.post('/:id/share', requireDocumentCapability('MANAGE'), shareDocument);
  router.post('/:id/revoke', requireDocumentCapability('MANAGE'), revokeDocumentAccess);
  router.delete(
    '/:id/permissions/:targetUserId',
    requireDocumentCapability('MANAGE'),
    revokeDocumentAccess
  );
  router.delete('/:id', requireDocumentCapability('MANAGE'), deleteDocument);

  return router;
}
