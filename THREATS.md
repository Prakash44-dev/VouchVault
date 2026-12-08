# TrustVault Threat Model (`THREATS.md`)

This document enumerates the concrete attack vectors against TrustVault, the server-side controls that mitigate each vector, the honest trust boundaries of those controls, and the automated tests that verify them.

| ID | Threat / Attack Vector | Target Gate | Server-Side Mitigation | Automated Test Coverage |
|---|---|---|---|---|
| T1 | **IDOR via Document ID Guessing / URL Manipulation** — Authenticated User B guesses or swaps `documentId` on `GET /api/documents/:id`, `/view`, or `/download` for User A's private or unshared file. | G1 | Every document route calls server-side authorization middleware checking `ownerId === session.userId` or an `ACTIVE` permission record for `session.userId`. Invalid `ObjectId` formats are rejected early with `400`/`404`. | Planned (`server/tests/security.test.js`) |
| T2 | **Direct Download Bypass by `VIEW`-Only User** — User B has `VIEW` permission and calls `GET /api/documents/:id/download` directly via `curl` or modified client JS. | G3 | Download endpoint explicitly requires `OWNER` or `DOWNLOAD` permission. `VIEW` returns `403 Forbidden`. | Planned (`server/tests/security.test.js`) |
| T3 | **Post-Revocation Access via Saved URL / Cached Response** — User A revokes User B; User B retries previously working `/view` or `/download` URL immediately. | G2 | No permanent signed or static URLs exist. Files stream from private MongoDB GridFS only after querying live permission state (`status: 'ACTIVE'`), with `Cache-Control: no-store, private`. | Planned (`server/tests/security.test.js`) |
| T4 | **Unauthorized Share / Revoke / Delete (Privilege Escalation)** — Non-owner User B (even with `VIEW` or `DOWNLOAD` share) tries to share, revoke, or delete User A's document. | G4 | Mutation endpoints enforce `doc.ownerId.equals(session.userId)` (or `ADMIN`), ignoring any `ownerId`/`userId`/`role` fields in request bodies. | Planned (`server/tests/security.test.js`) |
| T5 | **Audit Log Tampering / Deletion / Gap Creation** — User or buggy endpoint attempts to edit/delete audit entries, or inspect another user's document logs. | G5 | No update/delete API routes exist; Mongoose hooks block `updateOne`, `findOneAndUpdate`, `deleteOne`, `deleteMany`. Entries use sequential numbering + `Counter` total + `HMAC-SHA256` (`prevHash` + entry payload) verified via `/api/audit/verify`. | Verified (`server/tests/audit.test.js`) |
| T6 | **Mass Assignment on Signup / Auth Bypass** — Attacker sends `role: "ADMIN"` on signup or spoofs `userId` in request body. | G1, G4 | Registration hardcodes `role: 'USER'`; `register` and `login` regenerate the session ID; all authorization derives actor solely from server-side `req.session.userId` stored in MongoDB (`HttpOnly` cookie). | Verified (`server/tests/auth.test.js`) |

## Honest Trust Boundaries & Limitations

- Once a user legitimately views or downloads a document before revocation, server-side revocation cannot remotely delete local screenshots or saved copies on the user's device; it strictly guarantees zero future access from the server.
- Application-level Mongoose hooks and HMAC chaining detect database tampering (via `AUDIT_HMAC_SECRET` kept outside the DB), assuming an attacker who compromises the database does not also hold the application server's `AUDIT_HMAC_SECRET`.
