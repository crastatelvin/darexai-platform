# Deploying DareXAI to Fly.io — Runbook

Production target: **Fly.io app `darexai-platform` + Fly Managed Postgres**, region `sin` (Singapore — closest Managed-Postgres region to India on this account; `bom` is not offered).

> Everything below needs your Fly.io account and real credentials. Nothing here has been executed yet — the app is fully verified locally (build, tests, live Postgres smoke) and ready to deploy.

## 0. Prerequisites

```bash
# Install flyctl (if needed) and sign in
brew install flyctl   # or see https://fly.io/docs/flyctl/install/
fly auth login
```

## 1. Create the app + database

```bash
fly apps create darexai-platform            # name must match fly.toml `app`
fly mpg create --name darexai-db --region sin --plan Developer   # Managed Postgres ($4/mo Developer plan)
fly mpg attach <cluster-id> --app darexai-platform               # sets DATABASE_URL secret on the app
```

## 2. Set secrets (never commit these)

```bash
# Generate a strong auth secret
openssl rand -base64 32

fly secrets set --app darexai-platform \
  BETTER_AUTH_SECRET="<generated-above>" \
  BETTER_AUTH_URL="https://darexai-platform.fly.dev" \
  NEXT_PUBLIC_APP_URL="https://darexai-platform.fly.dev" \
  REQUIRE_EMAIL_VERIFICATION="true"

# Email (required in production for verification / password reset / invites)
fly secrets set --app darexai-platform \
  RESEND_API_KEY="re_..." \
  EMAIL_FROM="DareXAI <noreply@your-domain.com>"

# Google sign-in (Google Cloud Console → OAuth client, redirect URI:
# https://darexai-platform.fly.dev/api/auth/callback/google)
fly secrets set --app darexai-platform \
  GOOGLE_CLIENT_ID="....apps.googleusercontent.com" \
  GOOGLE_CLIENT_SECRET="..."

# AI (optional: or let each workspace set its own key in Settings)
fly secrets set --app darexai-platform GROQ_API_KEY="gsk_..."

# WhatsApp / Meta (optional until your Meta app is ready)
fly secrets set --app darexai-platform \
  WHATSAPP_APP_SECRET="..." \
  WHATSAPP_VERIFY_TOKEN="..." \
  WHATSAPP_ACCESS_TOKEN="..." \
  WHATSAPP_PHONE_NUMBER_ID="..."
```

Do **not** set `NEXT_PUBLIC_DEMO_LOGIN` in production (the Dockerfile defaults it off; the demo login route also hard-403s when `NODE_ENV=production`).

## 3. Deploy

```bash
fly deploy --app darexai-platform
```

What happens: multi-stage Docker build (`Dockerfile`, Next standalone) → release command runs `prisma migrate deploy` → machine starts `node server.js` → health check `GET /api/health` must pass before traffic shifts.

## 4. Post-deploy checks

```bash
curl https://darexai-platform.fly.dev/api/health          # {"status":"ok","db":"ok",...}
fly logs --app darexai-platform                            # structured JSON logs (pino)
fly status --app darexai-platform
```

Then in a browser: sign up with email → create contact/deal/task → open Settings → AI Provider and paste **your own** provider key (BYOK — encrypted per workspace; nothing is shared) → Test connection → chat with the agent. Without a key the agent runs in keyword-fallback mode.

## 5. WhatsApp webhook registration (when Meta app is ready)

1. In Meta for Developers → your app → WhatsApp → Configuration → Webhook:
   - Callback URL: `https://darexai-platform.fly.dev/api/whatsapp/webhook`
   - Verify token: same value as `WHATSAPP_VERIFY_TOKEN` secret
   - Subscribe to `messages` field events
2. In DareXAI **Settings** (workspace owner/admin), save your WhatsApp access token + phone number ID. Saving the phone number ID registers the webhook channel so inbound messages route to your workspace. Inbound requests with an unrecognised phone number ID are dropped — never assigned to a random workspace.
3. Send limits: Meta requires approved **message templates** to initiate conversations outside the 24h customer-service window. Free-form text replies work inside the window.

## 6. Rollback

```bash
fly releases --app darexai-platform
fly deploy --app darexai-platform --image <previous-image>   # or: fly releases rollback
```

Database rollbacks are **not** automatic: Managed Postgres provides point-in-time recovery — see `fly postgres` docs / Fly dashboard backups before destructive migrations.

## 7. Scaling notes

- `fly.toml` starts with `min_machines_running = 0` (auto-stop). For always-on latency set `min_machines_running = 1`.
- The rate limiter is in-process (correct for 1 machine). Before scaling to multiple machines, swap it for Upstash Redis (interface-preserving, see `src/lib/rate-limit.ts`) and consider Redis secondary storage for auth.
- Sessions are DB-backed (Better Auth + Postgres), so horizontal scaling of the web tier is otherwise safe.

## 8. Local production-shaped test (no Docker required)

```bash
docker compose up -d postgres        # or your own Postgres
cp .env.example .env.local           # set DATABASE_URL + BETTER_AUTH_SECRET
npm ci && npx prisma migrate deploy
npm run build && node .next/standalone/server.js   # after copying public/ + .next/static per Dockerfile
```
