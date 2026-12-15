'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowRight,
  Bot,
  Check,
  Code,
  Globe,
  GraduationCap,
  Inbox,
  KanbanSquare,
  ShieldCheck,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react';
import { authClient } from '@/lib/auth-client';

type Mode = 'signin' | 'signup';

const DEMO_ENABLED = process.env.NEXT_PUBLIC_DEMO_LOGIN === 'true';
const LIVE_DEMO_URL = 'https://darexai-platform.fly.dev';
const GITHUB_URL = 'https://github.com/crastatelvin/darexai-platform';

function scrollToAuth(nextMode?: Mode, setModeFn?: (m: Mode) => void) {
  if (nextMode && setModeFn) setModeFn(nextMode);
  document.getElementById('auth')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

const HIGHLIGHTS = [
  {
    icon: ShieldCheck,
    title: 'Secure Sign-in',
    text: 'Google or email/password with verified, role-based sessions.',
    tint: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
  },
  {
    icon: Bot,
    title: 'Streaming Agent',
    text: 'Natural-language actions with real database tool-calling.',
    tint: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20',
  },
  {
    icon: Inbox,
    title: 'Unified Inbox',
    text: 'WhatsApp, email and call timeline in one place.',
    tint: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  },
  {
    icon: Zap,
    title: 'Lead Automation',
    text: 'AI qualification scores with automatic follow-up hooks.',
    tint: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  },
];

const FEATURES = [
  {
    icon: KanbanSquare,
    title: 'CRM Pipeline',
    text: 'Kanban deals with AI next-best-actions, contacts, tasks and an audit trail — everything tenant-isolated per workspace.',
  },
  {
    icon: Sparkles,
    title: '11 AI Providers, BYOK',
    text: 'Groq, OpenAI, Claude, Gemini, Azure, OpenRouter, DeepSeek, Mistral, xAI, Ollama or any compatible endpoint. Your keys stay encrypted in your workspace.',
  },
  {
    icon: Inbox,
    title: 'WhatsApp Inbox',
    text: 'Meta Cloud API with signed, idempotent webhooks, per-workspace routing, sentiment/intent classification and optional AI auto-reply.',
  },
  {
    icon: Zap,
    title: 'Lead Automation',
    text: 'Inbound leads are scored 0–100; high scorers get instant outreach and a follow-up task created automatically.',
  },
  {
    icon: Users,
    title: 'Team & Roles',
    text: 'Invite teammates by email with owner/admin/member roles. Settings, credentials and billing controls stay admin-only.',
  },
  {
    icon: GraduationCap,
    title: 'Production Hardening',
    text: 'Zod-validated APIs, rate limiting, structured logging, health checks and CI — deployed on Fly.io with managed Postgres.',
  },
];

const SHOTS = [
  { src: '/screenshots/02-overview.png', alt: 'DareXAI executive dashboard', label: 'Executive dashboard' },
  { src: '/screenshots/03-crm-kanban.png', alt: 'CRM kanban pipeline board', label: 'CRM pipeline' },
  { src: '/screenshots/04-ai-agent.png', alt: 'AI business agent chat with tool-calling', label: 'AI business agent' },
];

export default function Home() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const showError = (e: unknown) => {
    const msg =
      e && typeof e === 'object' && 'message' in e
        ? String((e as { message?: unknown }).message || '')
        : '';
    setErrorMsg(msg || 'Authentication failed. Please try again.');
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      if (mode === 'signup') {
        const { data, error } = await authClient.signUp.email({
          name: name.trim(),
          email: email.trim(),
          password,
        });
        if (error) throw error;
        if (data && !(data as { token?: string }).token) {
          setInfoMsg(
            'Account created. Check your email to verify your address, then sign in.',
          );
          setMode('signin');
          return;
        }
        router.push('/dashboard');
      } else {
        const { error } = await authClient.signIn.email({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        router.push('/dashboard');
      }
    } catch (err) {
      showError(err);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    const { error } = await authClient.signIn.social({
      provider: 'google',
      callbackURL: '/dashboard',
    });
    if (error) showError(error);
  };

  const handleForgot = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!email.trim()) {
      setErrorMsg('Enter your email above first, then request a password reset.');
      return;
    }
    const { error } = await authClient.requestPasswordReset({
      email: email.trim(),
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) {
      showError(error);
      return;
    }
    setInfoMsg('If an account exists for that email, a reset link is on its way.');
  };

  const handleDemo = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/auth/mock', { method: 'POST' });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || 'Demo login is only available in development.');
      }
      router.push('/dashboard');
    } catch (err) {
      showError(err);
    } finally {
      setLoading(false);
    }
  };

  const inputCls =
    'w-full bg-zinc-950 border border-zinc-800 rounded-lg px-4 py-2.5 text-zinc-200 text-sm focus:outline-none focus:border-blue-500 transition';

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 relative overflow-x-hidden bg-grid-pattern">
      {/* Ambient glows */}
      <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[900px] h-[420px] bg-blue-600/10 rounded-full blur-3xl" />
      <div className="pointer-events-none absolute top-64 -left-40 w-96 h-96 bg-indigo-600/10 rounded-full blur-3xl" />
      <div className="pointer-events-none absolute top-96 -right-40 w-96 h-96 bg-emerald-600/5 rounded-full blur-3xl" />

      {/* ── Header ─────────────────────────────────────────────────────── */}
      <header className="sticky top-0 z-40 backdrop-blur-md bg-zinc-950/75 border-b border-white/5">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-[72px] flex items-center justify-between gap-4">
          <Link href="/" aria-label="DareXAI home" className="shrink-0 flex items-center">
            <Image
              src="/images/darexai-logo.png"
              alt="DAREXAI logo"
              width={1022}
              height={648}
              priority
              className="h-11 sm:h-[52px] w-auto"
            />
          </Link>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-zinc-400">
            <a href="#features" className="hover:text-white transition">Features</a>
            <a href="#screenshots" className="hover:text-white transition">Product</a>
            <a href={LIVE_DEMO_URL} target="_blank" rel="noreferrer" className="hover:text-white transition inline-flex items-center gap-1.5">
              <Globe className="w-4 h-4" /> Live demo
            </a>
            <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="hover:text-white transition inline-flex items-center gap-1.5">
              <Code className="w-4 h-4" /> GitHub
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => scrollToAuth('signin', setMode)}
              className="hidden sm:inline-flex px-4 py-2 rounded-lg text-sm font-medium text-zinc-300 hover:text-white hover:bg-white/5 border border-transparent transition"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => scrollToAuth('signup', setMode)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-blue-500 to-indigo-600 hover:from-blue-600 hover:to-indigo-700 shadow-lg shadow-blue-500/20 transition"
            >
              Get started <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* ── Hero + auth ────────────────────────────────────────────────── */}
      <main className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <section className="grid lg:grid-cols-[1.05fr_0.95fr] gap-12 lg:gap-16 items-center py-14 lg:py-20">
          <div className="text-center lg:text-left">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-blue-500/20 bg-blue-500/5 text-blue-400 text-xs font-semibold mb-6">
              <span className="w-2 h-2 rounded-full bg-emerald-500 pulse-green"></span>
              DareXAI Operations Center
            </div>
            <h1 className="text-4xl sm:text-5xl xl:text-6xl font-bold tracking-tight leading-[1.08] bg-gradient-to-r from-white via-zinc-200 to-zinc-500 bg-clip-text text-transparent">
              Intelligent AI <br />
              <span className="bg-gradient-to-r from-blue-400 to-indigo-500 bg-clip-text">Business Agent</span>
            </h1>
            <p className="mt-6 text-zinc-400 text-base sm:text-lg leading-relaxed max-w-xl mx-auto lg:mx-0">
              Streamline customer relationships, trigger natural-language automations, and manage
              business workflows in one tenant-isolated operations platform.
            </p>

            <div className="mt-8 flex flex-wrap justify-center lg:justify-start gap-3">
              <button
                type="button"
                onClick={() => scrollToAuth('signup', setMode)}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-blue-500 to-indigo-600 hover:from-blue-600 hover:to-indigo-700 text-white font-semibold shadow-lg shadow-blue-500/25 transition"
              >
                Create your workspace <ArrowRight className="w-4 h-4" />
              </button>
              <a
                href="#screenshots"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-100 font-medium transition"
              >
                See it in action
              </a>
            </div>

            <ul className="mt-8 flex flex-wrap justify-center lg:justify-start gap-x-5 gap-y-2 text-xs text-zinc-500 font-medium">
              {['11 AI providers — BYOK', 'Google + email sign-in', 'WhatsApp Cloud API', 'Deployed on Fly.io'].map((t) => (
                <li key={t} className="inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-emerald-400" /> {t}
                </li>
              ))}
            </ul>

            <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl mx-auto lg:mx-0 text-left">
              {HIGHLIGHTS.map((h) => (
                <div key={h.title} className="p-4 rounded-xl border border-zinc-800 bg-zinc-900/40 backdrop-blur flex gap-3">
                  <span className={`shrink-0 w-9 h-9 rounded-lg border flex items-center justify-center ${h.tint}`}>
                    <h.icon className="w-4.5 h-4.5" />
                  </span>
                  <div>
                    <h3 className="font-semibold text-white text-sm">{h.title}</h3>
                    <p className="text-zinc-500 text-xs mt-1 leading-relaxed">{h.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Auth panel */}
          <div id="auth" className="scroll-mt-28 w-full max-w-md mx-auto lg:mx-0 lg:justify-self-end p-7 sm:p-8 rounded-2xl border border-zinc-800 bg-zinc-900/60 backdrop-blur-md shadow-2xl">
            <div className="mb-6 text-center md:text-left">
              <h2 className="text-2xl font-bold text-white">
                {mode === 'signin' ? 'Log in' : 'Create your workspace'}
              </h2>
              <p className="text-zinc-400 text-sm mt-1">
                {mode === 'signin'
                  ? 'Access your business operations platform.'
                  : 'Sign up to get your own isolated workspace.'}
              </p>
            </div>

            {errorMsg && (
              <div className="mb-4 p-3 rounded-lg border border-red-500/20 bg-red-500/5 text-red-400 text-xs font-medium">
                {errorMsg}
              </div>
            )}
            {infoMsg && (
              <div className="mb-4 p-3 rounded-lg border border-emerald-500/20 bg-emerald-500/5 text-emerald-400 text-xs font-medium">
                {infoMsg}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogle}
              className="flex items-center justify-center gap-3 w-full py-3 px-4 bg-zinc-800 hover:bg-zinc-700/80 border border-zinc-700 text-zinc-200 font-medium rounded-lg transition"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" fill="#FBBC05" />
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" fill="#EA4335" />
              </svg>
              Continue with Google
            </button>

            <div className="relative my-6">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-zinc-800"></div>
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-zinc-900 px-3 text-zinc-500 font-medium">Or with email</span>
              </div>
            </div>

            <div className="flex gap-2 mb-5" role="tablist" aria-label="Sign in or sign up">
              {(['signin', 'signup'] as Mode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => {
                    setMode(m);
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className={`flex-1 py-2 rounded-lg text-sm font-medium transition ${
                    mode === m
                      ? 'bg-zinc-800 text-white border border-zinc-700'
                      : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                  }`}
                >
                  {m === 'signin' ? 'Sign in' : 'Sign up'}
                </button>
              ))}
            </div>

            <form onSubmit={handleEmailAuth} className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label htmlFor="auth-name" className="block text-zinc-400 text-xs font-semibold uppercase tracking-wider mb-2">
                    Your name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    autoComplete="name"
                    className={inputCls}
                    placeholder="Business owner name"
                  />
                </div>
              )}
              <div>
                <label htmlFor="auth-email" className="block text-zinc-400 text-xs font-semibold uppercase tracking-wider mb-2">
                  Email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                  className={inputCls}
                  placeholder="you@company.com"
                />
              </div>
              <div>
                <label htmlFor="auth-password" className="block text-zinc-400 text-xs font-semibold uppercase tracking-wider mb-2">
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={10}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  className={inputCls}
                  placeholder={mode === 'signup' ? 'At least 10 characters' : 'Your password'}
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 bg-gradient-to-r from-blue-500 to-indigo-600 hover:from-blue-600 hover:to-indigo-700 text-white font-semibold rounded-lg shadow-lg shadow-blue-500/20 hover:shadow-blue-500/35 transition flex items-center justify-center disabled:opacity-60"
              >
                {loading
                  ? 'Please wait…'
                  : mode === 'signup'
                    ? 'Create account & workspace'
                    : 'Sign in'}
              </button>
            </form>

            {mode === 'signin' && (
              <button
                type="button"
                onClick={handleForgot}
                className="mt-4 text-xs text-zinc-400 hover:text-zinc-200 underline underline-offset-4"
              >
                Forgot your password?
              </button>
            )}

            {DEMO_ENABLED && (
              <>
                <div className="relative my-6">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-zinc-800"></div>
                  </div>
                  <div className="relative flex justify-center text-xs uppercase">
                    <span className="bg-zinc-900 px-3 text-zinc-500 font-medium">Development only</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleDemo}
                  disabled={loading}
                  className="w-full py-2.5 bg-zinc-800/60 hover:bg-zinc-700/70 border border-zinc-700/80 text-zinc-300 text-sm font-medium rounded-lg transition disabled:opacity-60"
                >
                  Demo login (seeded workspace)
                </button>
              </>
            )}
          </div>
        </section>

        {/* ── Screenshots ──────────────────────────────────────────────── */}
        <section id="screenshots" className="scroll-mt-24 py-16 lg:py-20 border-t border-white/5">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">See DareXAI in action</h2>
            <p className="mt-3 text-zinc-400">
              A complete operations workspace — pipeline, agent, inbox and automations — in one place.
            </p>
          </div>
          <div className="grid md:grid-cols-3 gap-5">
            {SHOTS.map((shot) => (
              <figure key={shot.src} className="group">
                <div className="rounded-2xl border border-zinc-800 overflow-hidden bg-zinc-900/40 shadow-xl transition group-hover:border-zinc-700">
                  <Image
                    src={shot.src}
                    alt={shot.alt}
                    width={1680}
                    height={1050}
                    className="w-full h-auto object-cover object-top"
                  />
                </div>
                <figcaption className="mt-3 text-sm font-medium text-zinc-400 text-center">{shot.label}</figcaption>
              </figure>
            ))}
          </div>
        </section>

        {/* ── Features ─────────────────────────────────────────────────── */}
        <section id="features" className="scroll-mt-24 py-16 lg:py-20 border-t border-white/5">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">Everything an AI operations CRM needs</h2>
            <p className="mt-3 text-zinc-400">
              Production-hardened from database to deployment — and honest about what it does.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {FEATURES.map((f) => (
              <div key={f.title} className="p-6 rounded-2xl border border-zinc-800 bg-zinc-900/40 backdrop-blur hover:bg-zinc-900/60 hover:border-zinc-700 transition">
                <span className="inline-flex w-10 h-10 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400 items-center justify-center mb-4">
                  <f.icon className="w-5 h-5" />
                </span>
                <h3 className="font-semibold text-white">{f.title}</h3>
                <p className="text-zinc-400 text-sm mt-2 leading-relaxed">{f.text}</p>
              </div>
            ))}
          </div>

          <div className="mt-12 text-center">
            <button
              type="button"
              onClick={() => scrollToAuth('signup', setMode)}
              className="inline-flex items-center gap-2 px-7 py-3.5 rounded-xl bg-gradient-to-r from-blue-500 to-indigo-600 hover:from-blue-600 hover:to-indigo-700 text-white font-semibold shadow-lg shadow-blue-500/25 transition"
            >
              Start with your own workspace <ArrowRight className="w-4 h-4" />
            </button>
            <p className="mt-3 text-xs text-zinc-500">BYOK for AI providers — your keys never leave your workspace.</p>
          </div>
        </section>
      </main>

      {/* ── Footer ─────────────────────────────────────────────────────── */}
      <footer className="relative border-t border-white/5">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <Image
            src="/images/darexai-logo.png"
            alt="DAREXAI logo"
            width={1022}
            height={648}
            className="h-9 w-auto opacity-90"
          />
          <p className="text-xs text-zinc-500 text-center">
            © 2026 DareXAI · Autonomous Agentic Operations CRM
          </p>
          <div className="flex items-center gap-5 text-sm text-zinc-400">
            <a href={LIVE_DEMO_URL} target="_blank" rel="noreferrer" className="hover:text-white transition inline-flex items-center gap-1.5">
              <Globe className="w-4 h-4" /> Live demo
            </a>
            <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="hover:text-white transition inline-flex items-center gap-1.5">
              <Code className="w-4 h-4" /> GitHub
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
