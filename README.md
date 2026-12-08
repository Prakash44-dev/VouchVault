# TrustVault

A zero-trust, server-enforced secure document-sharing application with immediate access revocation and a tamper-evident, append-only audit trail.

## Core Security Guarantees

- **G1 — No Unauthorized Access**: Every document metadata, view, download, share, revoke, and delete endpoint verifies authentication and document authorization server-side.
- **G2 — Immediate Revocation**: Access checks read live permission state on every request; revoking access immediately blocks any prior URL, document ID, or session.
- **G3 — Permission Level Enforcement**: `VIEW` grants inline viewing only and returns `403 Forbidden` on download endpoints; only owners (or admins) can modify sharing.
- **G4 — Owner-Only Controls**: Sharing, revocation, and deletion verify document ownership on the server.
- **G5 — Tamper-Evident Audit Trail**: Every security-relevant action writes an append-only audit entry chained via monotonic sequence numbers and `HMAC-SHA256`.

## Architecture

- **Frontend**: React + Vite (`client/`)
- **Backend**: Node.js + Express (`server/`)
- **Database & Private File Storage**: MongoDB Atlas + GridFS (no public file URLs or local disk storage)
- **Sessions**: Server-side `express-session` persisted in MongoDB via `connect-mongo` with `HttpOnly` cookies

## Local Setup

```bash
npm run install:all
cp server/.env.example server/.env
# Fill in server/.env values
npm run dev:server
npm run dev:client
```

## Security Tests

```bash
npm test
```
