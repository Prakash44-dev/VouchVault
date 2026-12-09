# VouchVault AI Engineering Log (`PROMPTS.md`)

> Honest, dated record of AI-assisted design and coding decisions, issues caught during review/testing, and exact fixes applied.

---

### Entry 1 — 2026-12-08 — Deployment Cookie & Storage Architecture Review
- **What was asked**: Review the initial MERN + Vercel (frontend) + Render (backend) + Supabase Storage architecture plan before scaffolding the repository.
- **What the AI initially proposed**: Separate Vercel frontend (`*.vercel.app`) and Render backend (`*.onrender.com`) using `express-session` cookies, plus external Supabase Storage for private files.
- **What was wrong with it**:
  1. Cross-origin `*.vercel.app` -> `*.onrender.com` requests treat session cookies as third-party cookies, which Chrome Incognito and Safari block by default—breaking evaluator testing in private browser windows.
  2. Introducing a separate Supabase Storage service added extra credentials and signed-URL complexity when a single backend proxy stream is safer for immediate revocation (`G2`).
- **What I did instead**:
  1. Added a same-origin `/api` proxy in `client/vite.config.js` for local dev and planned same-origin routing (`vercel.json` rewrite or Express static serving) plus `app.set('trust proxy', 1)` in `server/src/app.js` for production.
  2. Chose **MongoDB GridFS** inside the same MongoDB Atlas database for private file storage so zero public URLs exist and files stream strictly through Express authorization middleware.
- **Commit**: [`dcfb7ff`](https://github.com/Prakash44-dev/VouchVault/commit/dcfb7ff)

---

### Entry 2 — 2026-12-08 — Hash-Chain Trailing Deletion & Concurrent Write Gap (`G5`)
- **What was asked**: Design and implement the tamper-evident, append-only audit trail (`AuditLog` + `auditService`) using a `prevHash` + `HMAC-SHA256` chain.
- **What the AI initially proposed**: A simple `prevHash` chain where each new entry reads `AuditLog.findOne().sort({ _id: -1 })` and computes `HMAC(entry + prevHash)`.
- **What was wrong with it**:
  1. Reading the latest entry without a sequence lock or unique sequence index allows concurrent requests to read the same `prevHash` and fork the chain.
  2. A pure `prevHash` chain detects edits and middle-row deletions, **but fails to detect deletion of the newest (trailing) row** in MongoDB, because the remaining prefix still verifies cleanly!
  3. On `login`/`register`, reusing an existing pre-login session ID without `req.session.regenerate()` leaves the app vulnerable to session fixation.
- **What I did instead**:
  1. Added a monotonic `sequence` field with a unique index, an in-process write queue + duplicate-key retry in `server/src/services/auditService.js`, and a `Counter` (`audit_log_sequence`) checked by `verifyAuditChain()` so even trailing-row deletions are caught.
  2. Added Mongoose `pre` hooks on `AuditLog` (`server/src/models/AuditLog.js`) blocking `updateOne`, `findOneAndUpdate`, `deleteOne`, `deleteMany`, etc.
  3. Added `req.session.regenerate()` on both `register` and `login` in `server/src/controllers/authController.js`, and proved all three protections in `server/tests/auth.test.js` and `server/tests/audit.test.js`.
- **Commit**: [`e6cf016`](https://github.com/Prakash44-dev/VouchVault/commit/e6cf016)

---

### Entry 3 — 2026-12-08 — Server-Side Authorization, Single-Entry `VIEW` Logging & Upload Hardening (`G1`–`G4`)
- **What was asked**: Implement private GridFS document uploads, sharing (`VIEW` / `DOWNLOAD`), immediate revocation, and inline document streaming.
- **What the AI initially proposed**: Logging `VIEW` in `resolveDocumentAccess` middleware, using `multer@1.4.5-lts.1`, and accepting general file MIME types.
- **What was wrong with it**:
  1. Logging `VIEW` inside shared access-check middleware would double-log `VIEW` when the frontend loads metadata (`GET /api/documents/:id`) and then streams the document (`GET /api/documents/:id/view`), violating `G5` ("writes exactly one entry").
  2. `multer` 1.x triggered deprecation warnings for known DoS vulnerabilities, and permitting `.html`/`.svg` or unchecked extensions would enable stored XSS on inline `/view` streams.
- **What I did instead**:
  1. Kept metadata lookup (`GET /api/documents/:id`) read-only and recorded the single `VIEW` audit entry exclusively in `viewDocument` (`GET /api/documents/:id/view`), and `DOWNLOAD` exclusively in `downloadDocument`.
  2. Upgraded to `multer@^2.0.0`, added strict extension/MIME allowlists + magic-byte verification in `server/src/services/storageService.js`, and isolated `requireDocumentCapability('VIEW' | 'DOWNLOAD' | 'MANAGE')` in `server/src/middleware/documentAuth.js` (also ensuring `ADMIN` cannot read unshared document content unless explicitly shared).
  3. Verified all `G1`–`G4` attack scenarios in `server/tests/security.test.js`.
- **Commit**: [`0a18dd7`](https://github.com/Prakash44-dev/VouchVault/commit/0a18dd7)

---

### Entry 4 — 2026-12-08 — In-App PDF Viewer CSP & Same-Origin Session Serving
- **What was asked**: Build the React frontend (`My Documents`, `Shared With Me`, `Document Viewer`, `Share/Revoke Modal`, `Audit Trail`) and configure production serving.
- **What the AI initially proposed**: Default `helmet()` middleware and separate Vercel static hosting calling Render API URLs directly.
- **What was wrong with it**:
  1. Default `helmet()` sets `object-src 'none'`, which blocks `<iframe src="/api/documents/:id/view">` PDF embedding in Chromium browsers.
  2. Calling `/api/documents/:id/view` via `fetch()` in React before rendering `<iframe src=...>` would trigger **two** `VIEW` audit entries per document open.
  3. Separate frontend/backend origins cause Incognito browsers to drop third-party `HttpOnly` cookies.
- **What I did instead**:
  1. Configured Helmet CSP in `server/src/app.js` with `frame-src 'self'` and `object-src 'self'`.
  2. In `client/src/pages/DocumentViewerPage.jsx`, loaded metadata from `/api/documents/:id` (read-only) and fetched `/view` once (via `<iframe>` for PDFs, `<img>` for images, or `fetch()` for plain text).
  3. Added `SERVE_CLIENT=true` static SPA serving in `server/src/app.js` plus `render.yaml` so production runs same-origin on Render with zero third-party cookie blocking.
- **Commit**: [`ab77284`](https://github.com/Prakash44-dev/VouchVault/commit/ab77284)

---

### Entry 5 — 2026-12-08 — Render Port/Origin Deployment Fix & CSRF Origin Verification
- **What was asked**: Audit `render.yaml`, `server/src/config/env.js`, and session CSRF protections before live cloud deployment.
- **What the AI initially generated**: Hardcoded `PORT: "5000"` in `render.yaml`, `CLIENT_URL` defaulting only to `http://localhost:5173`, and relied solely on `SameSite=Lax` cookies for CSRF protection without an `Origin` check.
- **What was wrong with it**:
  1. Hardcoding `PORT` in `render.yaml` conflicts with Render's runtime port assignment, and falling back to `http://localhost:5173` when `CLIENT_URL` is omitted breaks CORS/origin checks in production if `RENDER_EXTERNAL_URL` is set automatically by Render.
  2. Relying only on `SameSite=Lax` leaves older clients or relaxed contexts without explicit server-side `Origin` verification on state-changing requests (`POST`/`DELETE`).
- **What I did instead**:
  1. Removed the hardcoded `PORT` override from `render.yaml` and updated `server/src/config/env.js` to fall back to `process.env.RENDER_EXTERNAL_URL`.
  2. Added an explicit `Origin` verification middleware in `server/src/app.js` rejecting cross-origin mutating `/api` requests with `403`, and verified both CSRF rejection and `ADMIN` audit scoping in `server/tests/security.test.js`.
- **Commit**: [`44fd610`](https://github.com/Prakash44-dev/VouchVault/commit/44fd610)

---

### Entry 6 — 2026-12-09 — Pre-Deployment `SERVE_CLIENT` Path, Local Dev Proxy & Auth UX Fixes
- **What was asked**: Audit `server/src/app.js`, Vite dev serving, and the login/signup flow before cloud deployment and live browser testing.
- **What the AI initially generated**:
  1. `path.resolve(__dirname, '../../../client/dist')` in `server/src/app.js` for `SERVE_CLIENT=true`.
  2. Default `helmet()` settings in `development` (sending `Strict-Transport-Security` and `upgrade-insecure-requests`), Vite bound only to IPv6 `::1`, no `GET /` redirect on port `5000` in dev, and no password visibility toggle on `AuthPage.jsx`.
- **What was wrong with it**:
  1. `server/src/app.js` lives in `server/src`, so three `..` segments escape the repository root (`D:\client\dist` locally or `/opt/render/project/client/dist` on Render) instead of `<repo>/client/dist`—causing `SERVE_CLIENT=true` in production to return `404 Not found` for all frontend routes.
  2. Binding Vite only to `::1` refused `127.0.0.1:5173` on Windows, sending `upgrade-insecure-requests`/`HSTS` over HTTP dev risked browser protocol upgrades, opening `http://localhost:5000` showed a raw `404`, and mistyped signup passwords caused silent `LOGIN_FAILED` errors without a Show/Hide toggle.
- **What I did instead**:
  1. Fixed `clientDistDir` to `path.resolve(__dirname, '../../client/dist')` in `server/src/app.js`, disabled `hsts` and `upgrade-insecure-requests` outside `production`, and redirected `GET /` on port `5000` to `clientUrl` in `development`.
  2. Enabled `host: true` in `client/vite.config.js` and added a Show/Hide password toggle + mode-switch error reset in `client/src/pages/AuthPage.jsx` (`client/src/index.css`).
  3. Verified `GET /` and `GET /shared` return `200` with `SERVE_CLIENT=true`, rebuilt `client/dist`, and passed all 13 automated tests (`npm test`).
- **Commit**: [`d57ffd0`](https://github.com/Prakash44-dev/VouchVault/commit/d57ffd0)

---

### Entry 7 — 2026-12-09 — HMAC-Signed Audit Counter, Mutation Rollback, Fail-Closed CSRF & Prod Secret Guards
- **What was asked**: Audit `auditService.js`, `Counter.js`, `documentController.js`, and `app.js` for combined `AuditLog` + `Counter` tampering, unaudited mutations on audit failure, fail-open CSRF without `Origin`/`Referer`, and dev fallback secrets in production.
- **What the AI initially implemented**:
  1. An unsigned `Counter` (`seq` only), allowing a DB attacker who deletes the newest `AuditLog` and decrements `Counter.seq` together to pass `verifyAuditChain()`.
  2. Calling `recordAuditEvent()` after `Document`/`Permission` writes without rollback compensation if audit logging failed.
  3. Allowing cookie-authenticated state-changing requests when both `Origin` and `Referer` headers were absent, and allowing default dev secrets in `createApp()` when `nodeEnv === 'production'`.
- **What I did instead**:
  1. Added `headHash` + `hmac` (`computeCounterHmac`) to `Counter` (`server/src/models/Counter.js`, `server/src/services/auditService.js`) plus Mongoose delete-blocking hooks on `Counter`, and added a combined trailing-entry + `Counter.seq` tampering test in `server/tests/audit.test.js`.
  2. Added compensating rollbacks in `uploadDocument`, `shareDocument`, and `revokeDocumentAccess` (`server/src/controllers/documentController.js`) so mutations revert if `recordAuditEvent()` fails.
  3. Updated `server/src/app.js` to reject cookie-authenticated mutating `/api` requests missing both `Origin` and `Referer` (`403`, tested in `server/tests/security.test.js`) and fail startup in `production` if `SESSION_SECRET` or `AUDIT_HMAC_SECRET` is weak or default.
- **Commit**: [`a950822`](https://github.com/Prakash44-dev/VouchVault/commit/a950822)
