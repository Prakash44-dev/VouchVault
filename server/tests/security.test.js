import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { AuditLog } from '../src/models/AuditLog.js';
import { verifyAuditChain } from '../src/services/auditService.js';
import {
  startTestDb,
  stopTestDb,
  clearTestDb,
  createTestApp,
  TEST_AUDIT_SECRET,
} from './testSetup.js';

const SAMPLE_PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n%%EOF\n');

async function registerUser(app, name, email) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/register').send({
    name,
    email,
    password: 'StrongPassword123!',
  });
  expect(res.status).toBe(201);
  return { agent, user: res.body.user };
}

describe('Security Hard Gates G1-G4 & Upload Hardening', () => {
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

  it('G1: private by default — unshared user and anonymous caller cannot reach document by ID', async () => {
    const { agent: alice } = await registerUser(app, 'Alice Owner', 'alice@example.com');
    const { agent: bob } = await registerUser(app, 'Bob Attacker', 'bob@example.com');

    const uploadRes = await alice
      .post('/api/documents')
      .set('Origin', 'http://localhost:5173')
      .field('title', 'Board Financials')
      .attach('file', SAMPLE_PDF, { filename: 'financials.pdf', contentType: 'application/pdf' });

    expect(uploadRes.status).toBe(201);
    const docId = uploadRes.body.document.id;

    // Anonymous requests fail 401
    expect((await request(app).get(`/api/documents/${docId}`)).status).toBe(401);
    expect((await request(app).get(`/api/documents/${docId}/view`)).status).toBe(401);
    expect((await request(app).get(`/api/documents/${docId}/download`)).status).toBe(401);

    // Bob (logged-in ordinary user without share) fails 403 on every path
    expect((await bob.get(`/api/documents/${docId}`)).status).toBe(403);
    expect((await bob.get(`/api/documents/${docId}/view`)).status).toBe(403);
    expect((await bob.get(`/api/documents/${docId}/download`)).status).toBe(403);

    // Bob's shared list is empty
    const bobShared = await bob.get('/api/documents/shared');
    expect(bobShared.status).toBe(200);
    expect(bobShared.body.documents).toHaveLength(0);

    // Malformed ObjectId returns 400 cleanly; nonexistent valid ObjectId returns identical 403 (no existence leak)
    expect((await bob.get('/api/documents/not-a-valid-id')).status).toBe(400);
    const missingIdRes = await bob.get('/api/documents/507f1f77bcf86cd799439011');
    expect(missingIdRes.status).toBe(403);
    expect(missingIdRes.body.error).toBe('Access denied: you do not have permission for this document');
  });

  it('G3 & G2: enforces VIEW vs DOWNLOAD server-side and revokes access immediately', async () => {
    const { agent: alice } = await registerUser(app, 'Alice', 'alice@example.com');
    const { agent: bob, user: bobUser } = await registerUser(app, 'Bob', 'bob@example.com');

    const uploadRes = await alice
      .post('/api/documents')
      .set('Origin', 'http://localhost:5173')
      .field('title', 'Q4 Strategy')
      .attach('file', SAMPLE_PDF, { filename: 'strategy.pdf', contentType: 'application/pdf' });
    const docId = uploadRes.body.document.id;

    // Share with Bob as VIEW only
    const shareViewRes = await alice
      .post(`/api/documents/${docId}/share`)
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'bob@example.com', permission: 'VIEW' });
    expect(shareViewRes.status).toBe(201);

    // Bob can inspect metadata and view inline
    const metaRes = await bob.get(`/api/documents/${docId}`);
    expect(metaRes.status).toBe(200);
    expect(metaRes.body.accessLevel).toBe('VIEW');
    expect(metaRes.body.canDownload).toBe(false);

    const viewRes = await bob.get(`/api/documents/${docId}/view`);
    expect(viewRes.status).toBe(200);
    expect(viewRes.headers['content-disposition']).toMatch(/^inline;/);
    expect(viewRes.headers['cache-control']).toContain('no-store');

    // G3: Direct API call to /download MUST be refused for VIEW user
    const blockedDownload = await bob.get(`/api/documents/${docId}/download`);
    expect(blockedDownload.status).toBe(403);

    // Upgrade Bob to DOWNLOAD
    const shareDlRes = await alice
      .post(`/api/documents/${docId}/share`)
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'bob@example.com', permission: 'DOWNLOAD' });
    expect(shareDlRes.status).toBe(201);

    const allowedDownload = await bob.get(`/api/documents/${docId}/download`);
    expect(allowedDownload.status).toBe(200);
    expect(allowedDownload.headers['content-disposition']).toMatch(/^attachment;/);

    // G2: Revoke Bob's access and immediately re-test every previously working URL
    const revokeRes = await alice
      .post(`/api/documents/${docId}/revoke`)
      .set('Origin', 'http://localhost:5173')
      .send({ targetUserId: bobUser.id });
    expect(revokeRes.status).toBe(200);
    expect(revokeRes.body.revoked).toBe(true);

    expect((await bob.get(`/api/documents/${docId}`)).status).toBe(403);
    expect((await bob.get(`/api/documents/${docId}/view`)).status).toBe(403);
    expect((await bob.get(`/api/documents/${docId}/download`)).status).toBe(403);

    const sharedAfterRevoke = await bob.get('/api/documents/shared');
    expect(sharedAfterRevoke.body.documents).toHaveLength(0);

    // Permission history retains REVOKED record for auditability
    const permsRes = await alice.get(`/api/documents/${docId}/permissions`);
    expect(permsRes.status).toBe(200);
    expect(permsRes.body.permissions.some((p) => p.status === 'REVOKED')).toBe(true);
  });

  it('G4: prevents non-owners (even with DOWNLOAD share) from sharing, revoking, viewing audit logs, or deleting', async () => {
    const { agent: alice } = await registerUser(app, 'Alice', 'alice@example.com');
    const { agent: bob, user: bobUser } = await registerUser(app, 'Bob', 'bob@example.com');
    const { agent: charlie, user: charlieUser } = await registerUser(
      app,
      'Charlie',
      'charlie@example.com'
    );

    const uploadRes = await alice
      .post('/api/documents')
      .set('Origin', 'http://localhost:5173')
      .attach('file', SAMPLE_PDF, { filename: 'contract.pdf', contentType: 'application/pdf' });
    const docId = uploadRes.body.document.id;

    await alice
      .post(`/api/documents/${docId}/share`)
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'bob@example.com', permission: 'DOWNLOAD' });
    await alice
      .post(`/api/documents/${docId}/share`)
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'charlie@example.com', permission: 'VIEW' });

    // Bob (shared recipient) cannot share, revoke Charlie, view permissions, view audit, or delete
    expect(
      (
        await bob
          .post(`/api/documents/${docId}/share`)
          .set('Origin', 'http://localhost:5173')
          .send({ email: 'charlie@example.com', permission: 'DOWNLOAD' })
      ).status
    ).toBe(403);

    expect(
      (
        await bob
          .post(`/api/documents/${docId}/revoke`)
          .set('Origin', 'http://localhost:5173')
          .send({ targetUserId: charlieUser.id })
      ).status
    ).toBe(403);

    expect((await bob.get(`/api/documents/${docId}/permissions`)).status).toBe(403);
    expect((await bob.get(`/api/audit/documents/${docId}`)).status).toBe(403);
    expect(
      (await bob.delete(`/api/documents/${docId}`).set('Origin', 'http://localhost:5173')).status
    ).toBe(403);

    // Charlie still has VIEW access (Bob's revoke attempt had zero effect)
    expect((await charlie.get(`/api/documents/${docId}/view`)).status).toBe(200);

    // Alice (owner) deletes the document; GridFS file and access disappear immediately
    const delRes = await alice
      .delete(`/api/documents/${docId}`)
      .set('Origin', 'http://localhost:5173');
    expect(delRes.status).toBe(200);
    expect((await alice.get(`/api/documents/${docId}/view`)).status).toBe(404);
    expect((await bob.get(`/api/documents/${docId}/download`)).status).toBe(403);
    expect((await alice.get('/api/documents/owned')).body.documents).toHaveLength(0);

    // Verify 1:1 audit trail integrity across the full lifecycle
    const logs = await AuditLog.find({ documentId: docId }).sort({ sequence: 1 }).lean();
    const actions = logs.map((l) => l.action);
    expect(actions).toEqual(['UPLOAD', 'SHARE', 'SHARE', 'VIEW', 'DELETE']);

    const chain = await verifyAuditChain(TEST_AUDIT_SECRET);
    expect(chain.valid).toBe(true);
    expect(bobUser.id).toBeTruthy();
  });

  it('rejects dangerous HTML/SVG uploads and spoofed PDF magic bytes', async () => {
    const { agent: alice } = await registerUser(app, 'Alice', 'alice@example.com');

    const htmlRes = await alice
      .post('/api/documents')
      .set('Origin', 'http://localhost:5173')
      .attach('file', Buffer.from('<script>alert(1)</script>'), {
        filename: 'xss.html',
        contentType: 'text/html',
      });
    expect(htmlRes.status).toBe(400);

    const svgRes = await alice
      .post('/api/documents')
      .set('Origin', 'http://localhost:5173')
      .attach('file', Buffer.from('<svg onload="alert(1)"></svg>'), {
        filename: 'evil.svg',
        contentType: 'image/svg+xml',
      });
    expect(svgRes.status).toBe(400);

    const spoofedPdf = await alice
      .post('/api/documents')
      .set('Origin', 'http://localhost:5173')
      .attach('file', Buffer.from('not actually a pdf'), {
        filename: 'fake.pdf',
        contentType: 'application/pdf',
      });
    expect(spoofedPdf.status).toBe(400);
  });

  it('rejects cross-origin state-changing CSRF requests and scopes ADMIN audit visibility', async () => {
    const adminApp = createTestApp({ adminBootstrapEmail: 'admin@example.com' });
    const { agent: alice } = await registerUser(adminApp, 'Alice', 'alice@example.com');
    const { agent: admin, user: adminUser } = await registerUser(
      adminApp,
      'Sec Admin',
      'admin@example.com'
    );
    expect(adminUser.role).toBe('ADMIN');

    const uploadRes = await alice
      .post('/api/documents')
      .set('Origin', 'http://localhost:5173')
      .attach('file', SAMPLE_PDF, { filename: 'policy.pdf', contentType: 'application/pdf' });
    const docId = uploadRes.body.document.id;

    // Cross-origin POST must be blocked (CSRF defense: Origin, Referer, and missing-both with cookie)
    const csrfRes = await alice
      .post(`/api/documents/${docId}/share`)
      .set('Origin', 'https://attacker.example.com')
      .send({ email: 'admin@example.com', permission: 'VIEW' });
    expect(csrfRes.status).toBe(403);

    const refererCsrfRes = await alice
      .post(`/api/documents/${docId}/share`)
      .set('Referer', 'https://attacker.example.com/phish')
      .send({ email: 'admin@example.com', permission: 'VIEW' });
    expect(refererCsrfRes.status).toBe(403);

    const missingHeadersCsrfRes = await alice
      .post(`/api/documents/${docId}/share`)
      .send({ email: 'admin@example.com', permission: 'VIEW' });
    expect(missingHeadersCsrfRes.status).toBe(403);

    // ADMIN can inspect system audit trail & chain verification, yet cannot read unshared private content
    const adminAudit = await admin.get('/api/audit');
    expect(adminAudit.status).toBe(200);
    expect(adminAudit.body.logs.some((l) => l.action === 'UPLOAD')).toBe(true);
    expect(adminAudit.body.verification.valid).toBe(true);
    expect((await admin.get(`/api/documents/${docId}/view`)).status).toBe(403);
  });
});
