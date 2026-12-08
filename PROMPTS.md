# TrustVault AI Engineering Log (`PROMPTS.md`)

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
- **Commit**: [`dcfb7ff`](https://github.com/Prakash44-dev/TrustVault/commit/dcfb7ff)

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
