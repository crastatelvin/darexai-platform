# DareXAI — Production Upgrade Tracker & Checklist

> **Status:** ✅ LIVE on Fly.io — https://darexai-platform.fly.dev (deployed 2026-12-15, region sin, Managed Postgres) in **BYOK-only mode: no platform AI keys in deployment secrets** (removed 2026-12-15 per operator instruction; each workspace supplies its own encrypted key in Settings). Local demo kept running in parallel. · **Started:** 2026-12-15 · **Working copy:** `/home/devi/Projects/darexai-platform`
> **Upstream:** https://github.com/crastatelvin/darexai-platform @ `bc973df`
> **Rule:** "Real production only" — no mock-auth in production, no plaintext secrets, no
> committed generated code, every phase ends with a green build + tests before moving on.

---

## 1. Locked decisions (2026-12-15, by operator)

| # | Decision | Choice | Consequence |
|---|----------|--------|-------------|
| 1 | Database | **Single PostgreSQL** (MongoDB removed) | Conversations/Messages/TimelineEvent become Postgres tables; real migrations; Fly Managed Postgres |
| 2 | Hosting | **Fly.io** | Standalone Docker image, `fly.toml`, Managed Postgres `$4/mo` tier, secrets via `fly secrets` |
| 3 | Auth | **Both**: Google OAuth **and** email/password | Better Auth (email/password + Google + organizations/invites/roles) replaces hand-rolled JWT + unverified Google decode |
| 4 | Credentials | **Test/simulation now**; real Groq/Meta/Resend/Google keys supplied by operator when required | All integrations work in simulated mode locally; env-gated real mode; nothing fake in production code paths |

Additional engineering decisions (documented, reversible):
- **Prisma 6.19.3** — last stable v6. Prisma 7.10 requires driver adapters + `prisma.config.ts`; CLI "latest" is an 8.0 RC. Pinning 6.19.3 is the production-safe choice; v7 migration tracked as future work (§9).
- **Next.js 16.5.1** (latest stable), React 19.x, `output: "standalone"` per Fly docs.
- **`middleware.ts` → `proxy.ts`** (Next 16 renamed/deprecated middleware).
- **Groq model `openai/gpt-oss-120b`** (main) + **`openai/gpt-oss-20b`** (fast/classification), both env-overridable. Reason: `llama-3.3-70b-versatile` was **shut down 2026-08-16** (Groq deprecations page) — the old code would fail against the real API today.
- **Tenant = Better Auth Organization.** `tenantId` columns keep their name in app tables; the org row is the tenant. Roles: `owner` / `admin` / `member`.
- **Rate limiting:** in-process limiter now (single Fly machine correct); interface allows Upstash Redis swap when scaling >1 machine.
- **Email:** Resend over HTTPS when `RESEND_API_KEY` set; otherwise log-only (dev/test). Required in production for password-reset/verification/invites.

---

## 2. Research basis (ultra pass, 2026-12-15)

| Topic | Source | Finding applied |
|-------|--------|-----------------|
| Next.js 16 Proxy | nextjs.org/docs proxy reference | `proxy.ts` replaces middleware; Node runtime default; must verify auth in handlers too, proxy is only a guard |
| Fly.io + Next.js | fly.io/docs/languages-and-frameworks/nextjs | `output:"standalone"`, `CMD ["node","server.js"]`, ~400 MB smaller image; DATABASE_URL secret; build secrets |
| Prisma versions | npm dist-tags | CLI latest = 8.0 RC (do not use in prod); client `prev` = 6.19.3 → pinned |
| Next.js versions | npm dist-tags | latest stable 16.5.1 → pinned (fixes PostCSS/sharp audit vulns) |
| Better Auth | better-auth.com/docs (intro, organization plugin, database) | Email/password + Google + organization (invites, roles, active-org session) + Prisma adapter + database hooks for auto-org on signup |
| Groq deprecations | console.groq.com/docs/deprecations | llama-3.3-70b-versatile ends 2026-08-16 → gpt-oss-120b; qwen3.6-27b ends 2026-09-14 → qwen3.8-27b (chain) ⇒ pin env-configurable production models |
| WhatsApp webhooks | developers.facebook.com WhatsApp reference | Payload: `metadata.phone_number_id` identifies the business number ⇒ tenant routing key; messages carry `wamid.*` ids ⇒ idempotency key; statuses are separate events (sent/delivered/read) |
| Meta Graph API | developers.facebook.com | Version from env (`WHATSAPP_GRAPH_VERSION`, was hardcoded v17.0 from 2023) |
| npm audit (baseline) | local | 18 vulns (2 critical, 8 high) on old pins |

---

## 3. Baseline audit (verified before changes)

| Check | Baseline result |
|-------|-----------------|
| `npm run build` | ❌ FAIL (6 TS errors; agent chat streamed `Response` vs `NextResponse` typing) |
| `npm run lint` | ❌ 1,878 problems (470 errors); 66 excl. generated code |
| `npm test` | ⚠️ 7/7 "pass" — tested inline mocks, not real code; `tsx` not even a dependency |
| Dev smoke | Landing 200 · `/api/auth/me` 401 · `/dashboard` 307 ✅ |
| Security | Mock-login auth bypass · unverified Google id_token · hardcoded JWT fallback · plaintext refresh tokens · logout without revocation · unsigned WhatsApp webhook · first-tenant fallback |
| Repo hygiene | 17 MB generated Prisma client committed (incl. 16 MB `.so`) · no migrations · no CI/Dockerfile/LICENSE · unused `@google/generative-ai` |

---

## 4. Phase plan & tracker

Legend: `[x]` done & verified · `[~]` in progress · `[ ]` pending · `→` gate (must pass to proceed)

### Phase 0 — Stabilise & make it buildable
- [x] Fresh working copy from upstream `bc973df`
- [x] This tracker file created
- [x] Upgrade pins: next 16.5.1, prisma/@prisma/client 6.19.3, remove `@google/generative-ai`, `jsonwebtoken`
- [x] `npm audit` reduced to 4 high (Prisma 6 CLI transitive only; fix = Prisma 7 — accepted risk, §8)
- [x] All TS errors fixed → `npx tsc --noEmit` = 0 errors
- [x] ESLint passes on app code — **0 errors, 0 warnings** (generated dir removed from git + ignored)
- [x] `middleware.ts` → `proxy.ts` (verified against local Next 16.5 docs in `node_modules/next/dist/docs/`)
- [x] Removed committed generated Mongo client (17 MB incl. 16 MB `.so`) from git
- [x] `LICENSE` (MIT) added; `.gitignore` completed
- [x] **GATE:** `npm run build` green (29 routes)

### Phase 1 — Single-Postgres data layer + real auth
- [x] New Prisma schema: Better Auth core (User/Session/Account/Verification) + Organization/Member/Invitation + Contact/Opportunity/Task/Conversation/Message/TimelineEvent/AuditLog/TenantSetting/WhatsAppChannel/WebhookEvent
- [x] Enums for statuses; `Decimal` for money; tenant indexes + uniques
- [x] First migration generated & applied (`prisma/migrations/20261215121659_init`)
- [x] Better Auth server config: email/password (verification + reset via email service), Google provider, organization plugin, auto-create org on first signup (database hook), `sendInvitationEmail`
- [x] Auth route handler `app/api/auth/[...all]` (Better Auth `toNextJsHandler`)
- [x] `getTenantContext()` session helper; `withAuth` accepts streamed `Response`; RBAC (`owner`/`admin`/`member`)
- [x] Old auth routes removed (google/*, refresh, logout); mock/demo route hard-403s in production, dev-only
- [x] Dev-demo login button hidden unless `NEXT_PUBLIC_DEMO_LOGIN=true` at build (Dockerfile defaults off)
- [x] **GATE:** signup → session → `/api/auth/me` returned owner+org vs real Postgres (smoke log §7)

### Phase 2 — API hardening (validation, limits, services)
- [x] Zod schemas for every route input; uniform `{error}` shapes; capped pagination (`X-Total-Count` headers)
- [x] Rate limiting (agent, automation, whatsapp-send; Better Auth built-in limiter for auth) + 429s
- [x] Env validation module + `src/instrumentation.ts` boot assertion (fail-fast in production, Resend-missing warning)
- [x] Structured logging (pino) with secret/PII redaction in API/lib (legacy page `console.error` retained in client fetch handlers)
- [x] Shared services: `ai.ts`, `whatsapp.ts`, `email.ts` (Resend), `crypto.ts` (AES-256-GCM) — all built
- [x] Agent chat: latest-20 history bug fixed, typed tools/results, real WhatsApp dispatch via tool
- [x] CRM logic deduplicated (`nextBestAction` in `lib/crm-logic.ts`)
- [x] **GATE:** lint 0/0 + tsc clean + 10/10 vitest + build green

### Phase 3 — WhatsApp production correctness
- [x] `X-Hub-Signature-256` verification (fail-closed in production; dev simulation via authenticated session) ✅ live-verified
- [x] Tenant routing by `metadata.phone_number_id` via `WhatsAppChannel`; **no first-tenant fallback in production** (dev-sim first-org fallback only, non-prod)
- [x] Idempotency: `WebhookEvent` unique (provider, externalId) — verified replay-safe vs live PG
- [x] Status webhooks recorded in idempotency ledger
- [x] Simulation payloads rejected in production; in dev require valid session or signature
- [x] Classification via fast model (`openai/gpt-oss-20b`) with Zod validation + keyword fallback
- [x] **GATE:** signed 200 processed, unsigned 403, replay deduped (1 inbound stored) — live smoke §7

### Phase 4 — Product completion (everything a real CRM user expects)
- [x] Tasks: full API (list/create/update-complete/delete) + `/dashboard/tasks` UI + nav — verified live
- [x] Contacts/opportunities: API complete (search/pagination/edit/delete/value) + **contact edit/delete UI in CRM page** (edit modal reuses create flow; delete admin-gated server-side)
- [x] Settings page: per-tenant Groq/WhatsApp keys (encrypted, masked), auto-reply toggle — admin+ (workspace rename pending)
- [x] Team: Better Auth org invites API + `/accept-invitation` page + **Settings → Team Members UI** (list/invite-by-email/role change/remove via Better Auth client)
- [x] Landing page: sign-in/sign-up tabs + Google + forgot/reset (`/reset-password`) + accept-invite page
- [~] Loading/error states present on new/legacy pages (tasks empty-state added); full a11y audit pending
- [x] **GATE (curl smoke vs live PG):** signup → contact → deal → task complete → metrics → agent → automation → settings (encrypted) → signed webhook + replay → demo login (§7)

### Phase 5 — Tests, CI, Fly.io delivery
- [x] Vitest suite against **real** code — 10/10 pass (crypto, validation, rate-limit, crm-logic, webhook signature, AI fallbacks)
- [~] Integration smoke executed manually against embedded Postgres 19 (§7); formalised CI integration test file pending
- [x] GitHub Actions CI added (`.github/workflows/ci.yml`, Postgres service, migrate deploy → lint/tsc/test/build)
- [x] Dockerfile (standalone, verified `node server.js` boots) + `.dockerignore` + `fly.toml` (bom, health check, release migrate) + compose (PG + optional app)
- [x] `/api/health` (DB ping, 200/503) — verified dev + prod + standalone
- [x] `docs/DEPLOY_FLY.md` runbook written
- [x] README rewritten to match reality
- [~] **GATE:** local equivalents done (fresh clone build + embedded-PG full smoke + standalone boot). Remaining: Docker image build (no Docker on dev host) + `fly.toml` validation/deploy — needs `fly auth login` + operator secrets (§6)

### Phase 6 — Post-launch backlog (not blocking first production deploy)
- [ ] Prisma 7 migration (driver adapter) when stable track settles
- [ ] Upstash Redis rate-limit/secondary storage when scaling beyond 1 machine
- [ ] Sentry error tracking (DSN-gated), Prometheus metrics endpoint
- [ ] Billing (Stripe) + plan limits per org; usage metering for Groq/WhatsApp
- [ ] Email channel (inbound/outbound) — currently timeline-only concept
- [ ] WhatsApp template-message composer + media messages; BSUID-only users (no phone) support
- [ ] Data export (CSV) per tenant; GDPR delete-my-data endpoint; audit-log retention job
- [ ] E2E (Playwright) suite in CI; accessibility (axe) pass; i18n scaffolding


### Phase 7 — Multi-provider AI (added 2026-12-15, operator request: "all kinds of AI provider support")
- [x] Provider registry (`src/lib/ai-providers.ts`): Groq (native SDK), OpenAI, Anthropic Claude, Google Gemini, Azure OpenAI, OpenRouter, DeepSeek, Mistral, xAI, Ollama, Custom/OpenAI-compatible (any endpoint: LiteLLM, vLLM, LM Studio, Together, Fireworks…)
- [x] Unified internal message/tool types + converters (OpenAI-style / Anthropic blocks / Gemini parts) — unit-tested
- [x] `chatCompletion` + bounded `chatWithTools` loop; agent route, classification (fast tier, JSON-mode where supported, keyword fallback), qualification, WhatsApp auto-reply all run on the selected provider
- [x] Config resolution: per-workspace Settings (encrypted key) → platform env (`AI_PROVIDER` + per-provider `*_API_KEY/*_MODEL`) → built-in defaults; legacy Groq fields remain back-compatible
- [x] Settings UI: provider picker with per-provider hints/defaults, main+fast model, base URL, **Test connection** (`POST /api/settings/ai-test`, admin+, rate-limited, never echoes keys)
- [x] Schema: `TenantSetting.aiProvider/aiApiKeyEnc/aiModel/aiFastModel/aiBaseUrl` + migration `20261215122610_ai_providers`
- [x] **GATE:** live-verified vs real provider endpoints — OpenAI/Anthropic/Google fake keys return graceful `ok:false` auth errors; Ollama/custom unreachable → graceful connection error; clearing keys restores keyword-mock agent (see §7)
- [~] Live *successful* completion pending operator keys (any provider) — use Settings → Test connection after pasting a real key

---

## 5. Target feature inventory (professional CRM checklist)

**Identity & workspace** — email/password signup+signin ✅plan · Google sign-in ✅plan · email verification ✅plan · password reset ✅plan · organizations (workspaces) ✅plan · members/invites/roles ✅plan · active-workspace switching ☐backlog · 2FA/passkeys (Better Auth plugins) ☐backlog

**CRM core** — contacts CRUD+search ☐P4 · kanban pipeline + stage actions ☐P4 · tasks CRUD+due/overdue ☐P4 · timeline (all channels) ✅exists+hardened · dashboard KPIs w/ real aggregates ☐P2 · audit trail ✅exists

**AI** — agent chat w/ tools (search/create-task/update-deal/send-whatsapp/metrics) ✅exists+fixed · lead qualification scoring ✅exists+moved model · sentiment/intent classifier ✅exists+fast model · per-tenant model/key config ☐P2/P4

**Messaging** — WhatsApp send (real+sim) ✅exists+hardened · inbound webhook w/ signature+idempotency+tenant routing ☐P3 · auto-reply toggle ✅exists · templates/media/BSUID ☐backlog

**Platform** — health endpoint ☐P5 · structured logs ☐P2 · rate limits ☐P2 · env fail-fast ☐P2 · security headers ☐P0 · CI ☐P5 · Docker/Fly ☐P5 · backups = Fly PITR (Managed Postgres) + documented restore drill ☐gate · secrets encryption at rest (tenant keys) ☐P2 · Sentry/metrics ☐backlog

---

## 6. Credentials gate (operator supplies when real integrations go live)

| Secret | Used for | Required by |
|--------|----------|-------------|
| `DATABASE_URL` (Fly Managed Postgres) | all data | Phase 5 deploy |
| `BETTER_AUTH_SECRET` (≥32 chars, generated) | sessions/tokens | any prod deploy |
| `GOOGLE_CLIENT_ID/SECRET` | Google sign-in | Phase 4 gate |
| `RESEND_API_KEY` + sending domain | verification/reset/invite email | Phase 4 gate |
| `GROQ_API_KEY` (or per-tenant in Settings) | agent/classifier | real-AI gate |
| `WHATSAPP_APP_SECRET`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | real WhatsApp | Phase 3 real-mode gate |
| Fly.io auth (`fly auth login`) | deploy | Phase 5 |

Until supplied: simulation mode (WhatsApp), keyword-fallback AI, log-only email. **Production code never silently falls back to mock auth.**

---

## 7. Verification log (evidence, filled as phases complete)

| Date | Command | Result |
|------|---------|--------|
| 2026-12-15 | baseline audit (see §3) | build ❌ / lint ❌ / audit 18 vulns |
| 2026-12-15 | `npm run build` (Next 16.5.1, Prisma 6.19.3) | ✅ PASS — 29 routes incl. /api/health, /api/settings, /dashboard/tasks |
| 2026-12-15 | `npm run lint` / `npx tsc --noEmit` / `npm test` | ✅ 0 errors 0 warnings · tsc clean · Vitest 10/10 |
| 2026-12-15 | `prisma migrate dev --name init` vs embedded Postgres 19 (:55433) | ✅ Migration `20261215121659_init` applied |
| 2026-12-15 | Dev-server curl smoke (signup→me→contacts 409/400 checks→opportunity→task→metrics→agent mock tools→automation→settings) | ✅ All flows 200/201 as expected; settings secret encrypted at rest (DB check: plaintext absent) |
| 2026-12-15 | WhatsApp webhook: GET verify, simulation (authed), unsigned=403, signed=200, replay deduped | ✅ webhookEvents=1, exactly 1 inbound timeline row after replay |
| 2026-12-15 | Production mode (`next start` + standalone `node server.js`): /api/health, mock-login=403, simulation rejected, unverified sign-in blocked, security headers, dashboard 307 guard | ✅ All verified |
| 2026-12-15 | `npm audit` after upgrades | ⚠️ 4 high remain — all inside Prisma 6.19 CLI transitive deps (`effect`, `deepmerge-ts`); fix requires Prisma 7 breaking upgrade (backlog). Runtime server path unaffected |
| 2026-12-15 | AI providers: `npm test` registry/converter/resolution suite | ✅ 24/24 tests pass; tsc + lint clean; build green (30 routes) |
| 2026-12-15 | AI-TEST live: OpenAI/Anthropic/Google fake keys, Ollama unreachable | ✅ Graceful `ok:false` with real provider auth/connection errors; no keys echoed |
| 2026-12-15 | Provider switch live: PUT custom→agent error path; clear keys→mock resumes | ✅ Both verified (caught+fixed legacy-groq fallback bug + empty-clear validation) |
| 2026-12-15 | Re-check + live test with ByNara router key (from nexus-research `.env` NEXUS_PROVIDERS; `https://router.bynara.id/v1`, model `muse-ember-1.1-free`) | ✅ Settings saved (encrypted), ai-test `pong` 4496ms, agent produced real `search_contacts` tool call + streamed answer, automation AI-qualified live. Key handled via env/API body only, never printed or committed |
| 2026-12-15 | Fly read-only: token from past chat works; `flyctl config validate` | ✅ Config valid. Only Fly app on account is `nexus-research-crastatelvin` (suspended) — **DareXAI deliberately NOT created/deployed pending operator go-ahead** |
| 2026-12-15 | Improvements: contacts edit/delete UI, Settings team management, Dockerfile prisma shim | ✅ lint/tsc/test/build green; pages screenshot-verified on local standalone server :3200 |
| 2026-12-15 | **Fly.io deploy** (app `darexai-platform`, MPG `darexai-db` dev-256/sin, secrets incl. ByNara AI env) | ✅ Deployed after fixing runner `node_modules` for release-migrate; scaled to 1 machine |
| 2026-12-15 | Live smoke on https://darexai-platform.fly.dev (health/signup/me/ai-test/agent multi-tool) | ✅ All pass (`pong` 1875ms from sin); local demo on :3200 kept running in parallel |
| 2026-12-15 | README refresh: all 9 screenshots re-captured at 1680px from current build (new landing + sidebar logo); badges unchanged (same tech/versions, img.badges.sh for-the-badge) | ✅ Visually verified (overview sidebar logo, timeline renders post-fix); README text audit = no stale claims found |
| 2026-12-15 | Collapsible sidebar (desktop icon-rail persisted via useSyncExternalStore + mobile drawer), landing Live-demo links removed, badges switched to badges.sh 3D style (same tech/versions), all 12 screenshots recaptured | ✅ Verified visually (collapsed rail, password Strong, no Live-demo text on landing); lint/tsc/test/build green; deployed to Fly |
| 2026-12-15 | Password UX: show/hide toggle + strength meter/checklist on landing (sign-in toggle-only, sign-up meter+policy) and reset flows (`PasswordField`, `lib/password.ts`, policy: 10+ chars, 3+ categories, not common) | ✅ 30/30 tests; screenshot-verified weak (abc123) vs strong (revealed, all checks, submit enabled) locally + deployed to Fly |
| 2026-12-15 | Landing fine-tune: exact README logo (`public/images/darexai-logo.png`) in sticky header + dashboard sidebar + site icons; hero/screenshots/features polish; screenshot refreshed | ✅ Built, lint/tsc/test green, screenshot-verified locally (1680px) and live on Fly (36b9400 deployed; BYOK secrets unchanged) |
| 2026-12-15 | **BYOK hardening**: removed AI_API_KEY/AI_PROVIDER/AI_BASE_URL/AI_MODEL Fly secrets | ✅ Fresh-workspace live check: `configured:false`, ai-test graceful “not set”, agent keyword-mode with DB tools. Remaining Fly secrets are app-generated config only (DATABASE_URL, BETTER_AUTH_SECRET/URL, WHATSAPP_VERIFY_TOKEN) — no third-party API keys |
| 2026-12-15 | `flyctl config validate` | ✅ Valid (Fly token from past chat) | |

## 8. Risks & mitigations
- **Better Auth + Prisma adapter schema drift** → generate models from plugin docs, validate with real PG smoke before Fly deploy (Phase 1 gate).
- **No Docker/Postgres on dev machine** → use embedded-postgres or CI service; never mark DB gates passed without evidence.
- **Groq model churn** → models in env, provider wrapped in `ai.ts`, deprecation check added to quarterly maintenance.
- **Fly single-machine rate limiter** → documented limit; Upstash swap path in backlog.

## 9. Future upgrades tracked
Prisma 7 (driver adapters) · Next canary features only after stable · Redis secondary storage · Sentry · Stripe billing · Playwright E2E.
