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
- **Commit**: Foundation scaffold commit on `main` (added immediately after this entry).
