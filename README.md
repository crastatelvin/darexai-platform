<div align="center">

<img src="public/images/darexai-logo.png" alt="DAREXAI logo" width="180"/>

### Autonomous Agentic Operations (Ops) CRM & Customer Communications Engine

![Next.js](https://img.badges.sh/Next.js-16.5.1-000000?style=3d&logo=nextdotjs&logoColor=white)
![React](https://img.badges.sh/React-19.3.1-61DAFB?style=3d&logo=react&logoColor=black)
![TypeScript](https://img.badges.sh/TypeScript-5.9.3-3178C6?style=3d&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.badges.sh/TailwindCSS-4.3.2-06B6D4?style=3d&logo=tailwindcss&logoColor=white)

![PostgreSQL](https://img.badges.sh/PostgreSQL-16-4169E1?style=3d&logo=postgresql&logoColor=white)
![Prisma](https://img.badges.sh/Prisma-6.19.3-2D3748?style=3d&logo=prisma&logoColor=white)
![Better Auth](https://img.badges.sh/BetterAuth-1.7.30-000000?style=3d&logo=betterauth&logoColor=white)
![Node.js](https://img.badges.sh/Node.js-22-339933?style=3d&logo=nodedotjs&logoColor=white)

![Fly.io](https://img.badges.sh/Fly.io-Deployed-7140F8?style=3d&logo=flydotio&logoColor=white)
![Vitest](https://img.badges.sh/Vitest-5.1.2-6E9F18?style=3d&logo=vitest&logoColor=white)
![License](https://img.badges.sh/License-MIT-green?style=3d)

![AI Providers](https://img.badges.sh/AI-Providers-11_Supported-7C3AED?style=3d&logo=lucide%3ASparkles&logoColor=white)
![OpenAI](https://img.badges.sh/OpenAI-Supported-412991?style=3d&logo=openai&logoColor=white)
![Anthropic](https://img.badges.sh/Anthropic-Supported-D97757?style=3d&logo=anthropic&logoColor=white)
![Gemini](https://img.badges.sh/GoogleGemini-Supported-8E75B6?style=3d&logo=googlegemini&logoColor=white)
![Groq](https://img.badges.sh/Groq-Supported-F55036?style=3d&logo=groq&logoColor=white)
![WhatsApp](https://img.badges.sh/WhatsApp-CloudAPI-25D366?style=3d&logo=whatsapp&logoColor=white)

**🌐 Live demo: https://darexai-platform.fly.dev** (Fly.io · Singapore · Managed Postgres) — sign up with email/password to get your own workspace; AI is **BYOK (bring your own key)**: the hosted deployment ships with no platform API keys — each workspace adds its own provider key in Settings (encrypted per workspace), and the agent falls back to keyword mode until then.

> **DareXAI** is a multi-tenant AI operations CRM: a kanban pipeline, tasks, unified timeline, an AI business agent with real database tool-calling (any provider: Groq, OpenAI, Claude, Gemini, Azure, OpenRouter, DeepSeek, Mistral, xAI, Ollama, or any OpenAI-compatible endpoint), lead-qualification automation, and a WhatsApp (Meta Cloud API) inbox with signed webhooks, idempotent processing, and per-workspace routing.

</div>

---

## 📸 Screenshots

<div align="center">

### 1) Landing — sign in with Google or email/password
![Landing page](public/screenshots/01-landing-page.png)

### 2) Executive dashboard & KPIs
![Dashboard overview](public/screenshots/02-overview.png)

### 3) CRM kanban pipeline
![CRM kanban](public/screenshots/03-crm-kanban.png)

### 4) AI Business Agent with tool-calling (live conversation)
![AI agent](public/screenshots/04-ai-agent.png)

### 5) WhatsApp inbox
![WhatsApp inbox](public/screenshots/05-whatsapp-inbox.png)

### 6) Unified timeline
![Unified timeline](public/screenshots/06-unified-timeline.png)

### 7) Lead automation
![Lead automation](public/screenshots/07-lead-automation.png)

### 8) Tasks
![Tasks](public/screenshots/08-tasks.png)

### 9) Settings — AI providers (11), WhatsApp, team
![Settings](public/screenshots/09-settings.png)

### 10) Settings — team members & roles
![Team members](public/screenshots/10-settings-team.png)

### 11) Sign-up — password strength meter & show/hide
![Password strength](public/screenshots/11-signup-password.png)

### 12) Collapsed sidebar (icon rail, persisted)
![Collapsed sidebar](public/screenshots/12-sidebar-collapsed.png)

</div>

---

## ✨ Features

| Area | What you get |
|---|---|
| 🔐 **Auth** | Email/password (verification + reset) **and** Google sign-in via [Better Auth](https://www.better-auth.com); DB-backed sessions; workspace roles `owner` / `admin` / `member`; email invitations (`/accept-invitation`) |
| 🏢 **Workspaces** | Every signup auto-provisions an isolated workspace (Better Auth Organization). All queries are tenant-scoped |
| 📋 **CRM** | Contacts (search/pagination/dedupe, edit/delete UI), kanban opportunities with AI "next best action", tasks (create/complete/delete, overdue alerts), unified timeline |
| 🤖 **AI Agent** | Streaming chat with tool-calling: search contacts, create tasks, update pipeline stages, send WhatsApp, fetch metrics. Keyword-fallback mode when no provider is configured |
| ⚡ **Automation** | Lead qualification scoring (0–100) with auto-outreach + follow-up task creation over threshold |
| 💬 **WhatsApp** | Meta Cloud API send + inbound webhook with `X-Hub-Signature-256` verification, replay idempotency, per-workspace phone-number routing, sentiment/intent classification, optional AI auto-reply |
| ⚙️ **Settings** | Per-workspace **AI provider** (11 providers, encrypted keys, main/fast models, connection test), WhatsApp credentials, team management — owner/admin only |
| 🛡️ **Hardening** | Zod validation on every route, rate limiting, security headers, fail-fast production env checks, structured redacted logging (pino), audit logs |

## 🛠️ Tech stack

Next.js 16.5 (`standalone` output) · React 19.3 · Tailwind CSS 4.3 · PostgreSQL 16 · Prisma 6.19 · Better Auth 1.7 · Vitest 5 · Fly.io (Docker + Managed Postgres)

**AI providers** (`src/lib/ai-providers.ts`): Groq · OpenAI · Anthropic · Google Gemini · Azure OpenAI · OpenRouter · DeepSeek · Mistral · xAI · Ollama · Custom (any OpenAI-compatible endpoint) — per-workspace keys/models in Settings, platform env fallback, connection testing.

## 🚀 Quick start (local)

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

## ⚙️ Configuration

See [`.env.example`](.env.example) for the full list. Production on Fly.io: `fly secrets set …` — full runbook in [`docs/DEPLOY_FLY.md`](docs/DEPLOY_FLY.md).

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `BETTER_AUTH_SECRET` / `BETTER_AUTH_URL` | Session signing + canonical app URL (required in prod) |
| `REQUIRE_EMAIL_VERIFICATION` | `true` once Resend is configured (defaults on in prod) |
| `GOOGLE_CLIENT_ID/SECRET` | Google sign-in (optional) |
| `RESEND_API_KEY`, `EMAIL_FROM` | Verification/reset/invite email (required for verified signups in prod) |
| `AI_PROVIDER` + per-provider `*_API_KEY` / `*_MODEL` | AI provider defaults — Groq/OpenAI/Anthropic/Google/Azure/OpenRouter/DeepSeek/Mistral/xAI/Ollama/Custom, or per-workspace in Settings |
| `WHATSAPP_*` | Meta Cloud API credentials + webhook secret/verify token |
| `SETTINGS_ENCRYPTION_KEY` | Tenant-secret encryption key (defaults to `BETTER_AUTH_SECRET`) |

## 📡 API overview

Auth (Better Auth): `/api/auth/*` (sign-in/up, Google, verification, reset, sign-out, organization invites) · `GET /api/auth/me`
CRM: `/api/crm/contacts` (GET/POST/PUT/DELETE) · `/api/crm/opportunities` (GET/POST/PUT) · `/api/crm/tasks` (GET/POST/PATCH/DELETE) · `/api/crm/timeline`
AI: `POST /api/agent/chat` (NDJSON streaming: `meta` → `tool` → `text`) · `/api/agent/conversations` · `/api/agent/messages` · `POST /api/automation/trigger` · `POST /api/settings/ai-test`
WhatsApp: `POST /api/whatsapp/send` · `GET/POST /api/whatsapp/webhook`
Platform: `GET/PUT /api/settings` (admin+) · `GET /api/health`

List endpoints accept `?page=&limit=&q=` and return `X-Total-Count` pagination headers.

## ✅ Verification

```bash
npm run lint          # ESLint (0 errors, 0 warnings)
npm run typecheck     # tsc --noEmit
npm test              # Vitest — real-code unit tests (crypto, validation, rate limit, webhook signature, CRM logic, AI fallbacks, provider registry)
npm run build         # production build (standalone)
```

CI (`.github/workflows/ci.yml`) runs all of the above against a Postgres service on every push.

## ☁️ Deployment

Fly.io — see **[`docs/DEPLOY_FLY.md`](docs/DEPLOY_FLY.md)**: create app + Managed Postgres, set secrets, `fly deploy` (migrations run as the release command, `/api/health` gates traffic).

## 📁 Project structure

```
prisma/schema.prisma        # single-Postgres schema (auth + organizations + CRM + AI settings)
src/lib/                    # auth (Better Auth), session/RBAC, ai-providers (11 providers), whatsapp, email, settings, crypto, validation, rate-limit, logger
src/app/api/…               # route handlers (auth, crm, agent, whatsapp, automation, settings, health)
src/app/dashboard/…         # overview, crm kanban, agent chat, whatsapp inbox, timeline, automation, tasks, settings
src/proxy.ts                # Next 16 proxy (UX redirect guard; real authz in handlers)
PRODUCTION_TRACKER.md       # upgrade plan, decisions, research, checklist & verification log
docs/DEPLOY_FLY.md          # Fly.io runbook
```

## 🔒 Security model (summary)

Sessions are opaque DB-backed Better Auth sessions (httpOnly cookies). Authorization is resolved per-request (`getTenantContext`): user → active workspace membership → role. Every tenant query filters by `tenantId`; cross-tenant IDs are treated as not-found. WhatsApp webhooks are signature-verified and idempotent; unknown phone numbers are dropped, never routed to a default tenant. Tenant integration secrets are AES-256-GCM encrypted and write-only from the client. The dev demo-login is disabled when `NODE_ENV=production`.

## 📄 License

MIT — see [LICENSE](LICENSE). Built by Telvin Crasta.
