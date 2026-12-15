<div align="center">

<img src="public/images/darexai-logo.png" alt="DAREXAI logo" width="180"/>

### Autonomous Agentic Operations (Ops) CRM & Customer Communications Engine

[![Next.js](https://img.shields.io/badge/Next.js-16.5-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Prisma](https://img.shields.io/badge/Prisma-6.19-2D3748?style=for-the-badge&logo=prisma&logoColor=white)](https://www.prisma.io/)
[![Fly.io](https://img.shields.io/badge/Deployed%20on-Fly.io-7140f8?style=for-the-badge&logo=flydotio&logoColor=white)](https://fly.io/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green?style=for-the-badge)](LICENSE)

> **DareXAI** is a multi-tenant AI operations CRM: a kanban pipeline, tasks, unified timeline, an AI business agent with real database tool-calling (any provider: Groq, OpenAI, Claude, Gemini, Azure, OpenRouter, DeepSeek, Mistral, xAI, Ollama, or any OpenAI-compatible endpoint), lead-qualification automation, and a WhatsApp (Meta Cloud API) inbox with signed webhooks, idempotent processing, and per-workspace routing.

</div>

---

## Features

| Area | What you get |
|---|---|
| 🔐 **Auth** | Email/password (verification + reset) **and** Google sign-in via [Better Auth](https://www.better-auth.com); DB-backed sessions; workspace roles `owner` / `admin` / `member`; email invitations (`/accept-invitation`) |
| 🏢 **Workspaces** | Every signup auto-provisions an isolated workspace (Better Auth Organization). All queries are tenant-scoped |
| 📋 **CRM** | Contacts (search/pagination/dedupe), kanban opportunities with AI "next best action", tasks (create/complete/delete, overdue alerts), unified timeline |
| 🤖 **AI Agent** | Streaming chat with tool-calling: search contacts, create tasks, update pipeline stages, send WhatsApp, fetch metrics. Keyword-fallback mode when no Groq key is set |
| ⚡ **Automation** | Lead qualification scoring (0–100) with auto-outreach + follow-up task creation over threshold |
| 💬 **WhatsApp** | Meta Cloud API send + inbound webhook with `X-Hub-Signature-256` verification, replay idempotency, per-workspace phone-number routing, sentiment/intent classification, optional AI auto-reply |
| ⚙️ **Settings** | Per-workspace Groq/WhatsApp credentials, encrypted at rest (AES-256-GCM), masked in responses, owner/admin only |
| 🛡️ **Hardening** | Zod validation on every route, rate limiting, security headers, fail-fast production env checks, structured redacted logging (pino), audit logs |

## Tech stack

Next.js 16.5 (App Router, `standalone` output) · React 19 · Tailwind CSS 4 · PostgreSQL 16 · Prisma 6.19 · Better Auth 1.7 · Multi-provider AI layer (`src/lib/ai-providers.ts`) — Groq/OpenAI/Anthropic/Google/Azure/OpenRouter/DeepSeek/Mistral/xAI/Ollama/Custom, per-workspace keys/models, connection testing · Fly.io deployment (Docker + Managed Postgres)

## Quick start (local)

```bash
git clone https://github.com/crastatelvin/darexai-platform.git
cd darexai-platform
docker compose up -d postgres          # PostgreSQL on :5432
cp .env.example .env.local             # set DATABASE_URL + BETTER_AUTH_SECRET (openssl rand -base64 32)
npm install
npx prisma migrate dev                 # creates tables (first run: --name init already committed)
npm run dev                            # http://localhost:3000
```

Sign up with email/password or Google. In development only, a **demo login** button (seeded workspace) appears when `NEXT_PUBLIC_DEMO_LOGIN="true"`; it is hard-disabled in production.

## Configuration

See [`.env.example`](.env.example) for the full list. Production on Fly.io: `fly secrets set …` — full runbook in [`docs/DEPLOY_FLY.md`](docs/DEPLOY_FLY.md).

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `BETTER_AUTH_SECRET` / `BETTER_AUTH_URL` | Session signing + canonical app URL (required in prod) |
| `GOOGLE_CLIENT_ID/SECRET` | Google sign-in (optional) |
| `RESEND_API_KEY`, `EMAIL_FROM` | Verification/reset/invite email (required in prod) |
| `AI_PROVIDER` + per-provider `*_API_KEY` / `*_MODEL` (see `.env.example`) | AI provider selection — Groq/OpenAI/Anthropic/Google/Azure/OpenRouter/DeepSeek/Mistral/xAI/Ollama/Custom, or per-workspace in Settings |
| `WHATSAPP_*` | Meta Cloud API credentials + webhook secret/verify token |
| `SETTINGS_ENCRYPTION_KEY` | Tenant-secret encryption key (defaults to `BETTER_AUTH_SECRET`) |

## API overview

Auth (Better Auth): `/api/auth/*` (sign-in/up, Google, verification, reset, sign-out, organization invites) · `GET /api/auth/me`
CRM: `/api/crm/contacts` (GET/POST/PUT/DELETE) · `/api/crm/opportunities` (GET/POST/PUT) · `/api/crm/tasks` (GET/POST/PATCH/DELETE) · `/api/crm/timeline`
AI: `POST /api/agent/chat` (NDJSON streaming: `meta` → `tool` → `text`) · `/api/agent/conversations` · `/api/agent/messages` · `POST /api/automation/trigger`
WhatsApp: `POST /api/whatsapp/send` · `GET/POST /api/whatsapp/webhook`
Platform: `GET /api/settings` (admin+) · `GET /api/health`

List endpoints accept `?page=&limit=&q=` and return `X-Total-Count` pagination headers.

## Verification

```bash
npm run lint          # ESLint (0 errors)
npm run typecheck     # tsc --noEmit
npm test              # Vitest — real-code unit tests (crypto, validation, rate limit, webhook signature, CRM logic, AI fallbacks)
npm run build         # production build (standalone)
```

CI (`.github/workflows/ci.yml`) runs all of the above against a Postgres service on every push.

## Deployment

Fly.io — see **[`docs/DEPLOY_FLY.md`](docs/DEPLOY_FLY.md)**: create app + Managed Postgres, set secrets, `fly deploy` (migrations run as the release command, `/api/health` gates traffic).

## Project structure

```
prisma/schema.prisma        # single-Postgres schema (auth + organizations + CRM)
src/lib/                    # auth (Better Auth), session/RBAC, ai, whatsapp, email, settings, crypto, validation, rate-limit, logger
src/app/api/…               # route handlers (auth, crm, agent, whatsapp, automation, settings, health)
src/app/dashboard/…         # overview, crm kanban, agent chat, whatsapp inbox, timeline, automation, tasks, settings
src/proxy.ts                # Next 16 proxy (UX redirect guard; real authz in handlers)
PRODUCTION_TRACKER.md       # upgrade plan, decisions, research, checklist & verification log
docs/DEPLOY_FLY.md          # Fly.io runbook
```

## Security model (summary)

Sessions are opaque DB-backed Better Auth sessions (httpOnly cookies). Authorization is resolved per-request (`getTenantContext`): user → active workspace membership → role. Every tenant query filters by `tenantId`; cross-tenant IDs are treated as not-found. WhatsApp webhooks are signature-verified and idempotent; unknown phone numbers are dropped, never routed to a default tenant. Tenant integration secrets are AES-256-GCM encrypted and write-only from the client. The dev demo-login is disabled when `NODE_ENV=production`.

## License

MIT — see [LICENSE](LICENSE). Built by Telvin Crasta.
