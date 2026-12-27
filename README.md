![PromptToInvoice natural-language invoicing workbench and live A4 invoice preview](docs/cover.png)

# PromptToInvoice

**Live Demo:** https://dexevel-prompt-to-invoice-602680241700.europe-west1.run.app (1-click seeded Demo Mode, zero signup, zero Gemini API spend)

Hardened natural-language invoicing workbench built with Express 5, React 19, and Vite. Includes a 1-click seeded Live Demo Mode (zero database setup and zero Gemini API quota spend) alongside optional MongoDB persistence and optional live Gemini parsing.

## Stack

- **Backend (`backend/`):** Node.js ESM, Express 5, Mongoose 9 (optional when `MONGODB_URI` is configured; built-in seeded in-memory sandbox when `DEMO_MODE=true`), Helmet, CORS allowlist, `express-rate-limit`, `jsonwebtoken`, `bcryptjs`, `multer`, and `@google/genai` (gated off by default).
- **Frontend (`frontend/`):** React 19, Vite 7, `lucide-react`, plain CSS with Strategic Modernism tokens and print-ready A4 invoice layout.

## Security and Functional Hardening Summary

| Audit ID | Remediation Implemented |
|---|---|
| S1 | Removed compromised build packages; `npm audit --audit-level=high` reports 0 high/critical advisories across backend and frontend. |
| S2 | `POST /api/ai/generate` requires Bearer JWT authentication and rate limiting. Deterministic local prompt parser protects paid Gemini quota unless `ENABLE_LIVE_GEMINI=true` and `GEMINI_API_KEY` are explicitly configured. |
| S3 | Image uploads enforce PNG/JPEG/WebP extension and MIME allowlists, 2 MB size cap, magic-byte file signature checks, UUID filenames, auto-created upload folder, and `X-Content-Type-Options: nosniff` on `/uploads`. |
| S4 | Fail-fast `JWT_SECRET` startup check in production and non-demo modes. Zero hardcoded fallback secrets. Explicit non-production `DEMO_MODE=true` generates an ephemeral 256-bit runtime secret when unset. |
| S5 | Per-IP rate limiting on `/api/auth/login` and `/api/auth/register` with constant-time login password checks and non-enumerating registration/login responses. |
| S6 | `?search=` query parameters are capped at 100 characters and regex-escaped before matching to block ReDoS patterns. |
| S7 / F2 | Per-tenant compound unique `(owner, invoiceNumber)` enforcement with atomic duplicate-key retry. Non-owned lookups return HTTP 404 (no 403 existence oracle). |
| S8 - S10 | Helmet security headers, configurable `ALLOWED_ORIGINS`, `X-Request-Id` structured logging, and generic error responses without stack or provider leakage. |
| F1 | Consistent upload field handling (`logo`, `stamp`, `signature` plus legacy aliases) and rejection of ephemeral `blob:` URLs. |
| F3 | Removed silent localStorage save fallback. Server errors keep the draft open with an inline error banner and Retry button. |
| F4 - F8 | Single business profile per owner via atomic upsert, ID format validation before lookups, `200 { data: null }` empty profile state, consistent tax calculation, and zero `alert()` popups. |
| N1 - N5 | 1 MB JSON payload cap, lightweight invoice list DTOs omitting base64 assets, server-side pagination, awaited DB connection lifecycle with retries, centralized frontend API helper, and automated HTTP tests. |

## Local Development

```powershell
# 1. Install dependencies
cd backend; npm.cmd install
cd ..\frontend; npm.cmd install

# 2. Build frontend and run single-port server in Live Demo Mode (port 4310)
cd frontend; npm.cmd run build
cd ..\backend; $env:DEMO_MODE="true"; $env:PORT="4310"; npm.cmd start
```

Open `http://127.0.0.1:4310` in your browser. The app starts in Live Demo Mode with seeded synthetic data and zero external API spend.

For frontend hot-reload during development, run the backend on port `4310` and `npm.cmd run dev` inside `frontend/` (`http://localhost:5173` proxies `/api` and `/uploads` to `127.0.0.1:4310`).

## Environment Variables

Copy `.env.example` to `.env` for production or MongoDB mode:

- `PORT`: HTTP listen port (default `4310`).
- `DEMO_MODE`: Set `true` for seeded in-memory sandbox, `false` for MongoDB mode.
- `JWT_SECRET`: Required in production (`NODE_ENV=production`) or when `DEMO_MODE=false`.
- `MONGODB_URI`: MongoDB connection string (optional when `DEMO_MODE=true`).
- `ALLOWED_ORIGINS`: Comma-separated list of permitted browser origins.
- `ENABLE_LIVE_GEMINI`: Keep `false` to run the deterministic local parser at zero API cost; set `true` with `GEMINI_API_KEY` to enable live Gemini extraction for authenticated users.

## Testing and Verification

```powershell
# Backend security and functional test suite
cd backend; npm.cmd test

# Dependency audit
cd backend; npm.cmd audit --audit-level=high
cd ..\frontend; npm.cmd audit --audit-level=high

# Frontend production build
cd frontend; npm.cmd run build
```

## Container and Render Deployment

```powershell
# Single-container local build
docker build -t prompt-to-invoice .
docker run -p 4310:4310 -e DEMO_MODE=true -e NODE_ENV=demo prompt-to-invoice
```

For Render free-tier deployment, connect this repository using the included `render.yaml` blueprint (generates a unique `JWT_SECRET` automatically and exposes `/api/health`).
