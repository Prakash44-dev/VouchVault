# VouchVault

A zero-trust, server-enforced secure document-sharing application with immediate access revocation and a tamper-evident, append-only audit trail.

## Live Deployment

- **Public URL**: https://trustvault-2ebl.onrender.com
- **API Health**: https://trustvault-2ebl.onrender.com/api/health

## Core Security Guarantees

- **G1 — No Unauthorized Access**: Every document metadata, view, download, share, revoke, and delete endpoint verifies authentication and document authorization server-side.
- **G2 — Immediate Revocation**: Access checks read live permission state on every request; revoking access immediately blocks any prior URL, document ID, or session.
- **G3 — Permission Level Enforcement**: `VIEW` grants inline viewing only and returns `403 Forbidden` on download endpoints; only owners (or admins) can modify sharing.
- **G4 — Owner-Only Controls**: Sharing, revocation, deletion, and per-document audit logs verify document ownership (or admin) on the server.
- **G5 — Tamper-Evident Audit Trail**: Every security-relevant action writes an append-only audit entry chained via monotonic sequence numbers, a `Counter` integrity check, and `HMAC-SHA256`.

## Architecture

- **Frontend**: React + Vite (`client/`)
- **Backend**: Node.js + Express (`server/`)
- **Database & Private File Storage**: MongoDB Atlas + GridFS (`vault_files` bucket — zero public file URLs or local disk uploads)
- **Sessions**: Server-side `express-session` persisted in MongoDB via `connect-mongo` with `HttpOnly` cookies (`SameSite=Lax`, same-origin)

## Local Setup

```bash
npm run install:all
cp server/.env.example server/.env
# Edit server/.env and set MONGODB_URI, SESSION_SECRET, AUDIT_HMAC_SECRET
npm run migrate
npm run dev:server
npm run dev:client
```

Open `http://localhost:5173`. Vite proxies `/api/*` to `http://localhost:5000`.

## Automated Security Tests

```bash
npm test
```

Runs Vitest + Supertest against `mongodb-memory-server` covering:
- `tests/health.test.js`
- `tests/auth.test.js` (sessions, password hashing, mass assignment protection, safe user search)
- `tests/audit.test.js` (append-only hooks, HMAC tampering detection, middle & trailing deletion detection, owner-scoped audit access)
- `tests/security.test.js` (`G1`–`G4` end-to-end attack simulations & upload validation)

## Production Deployment (Render Same-Origin Blueprint)

`render.yaml` deploys VouchVault as a single same-origin web service (`SERVE_CLIENT=true`):
1. Build command: `npm --prefix server install --omit=dev && npm --prefix client install --include=dev && npm run build:client`
2. Start command: `npm --prefix server start`
3. Configure `MONGODB_URI` (plus optional `ADMIN_BOOTSTRAP_EMAIL` or custom `CLIENT_URL`; Render's `RENDER_EXTERNAL_URL` is picked up automatically) in Render environment variables.
