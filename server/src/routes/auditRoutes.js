import { Router } from 'express';
import {
  getDocumentAuditLogs,
  listAuditLogs,
  verifyAuditLogs,
} from '../controllers/auditController.js';
import { requireAuth } from '../middleware/auth.js';

export function createAuditRouter() {
  const router = Router();

  router.use(requireAuth);
  router.get('/', listAuditLogs);
  router.get('/verify', verifyAuditLogs);
  router.get('/documents/:documentId', getDocumentAuditLogs);

  return router;
}
