'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { authClient } from '@/lib/auth-client';

type Mode = 'signin' | 'signup';

const DEMO_ENABLED = process.env.NEXT_PUBLIC_DEMO_LOGIN === 'true';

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
    <div className="min-h-screen bg-zinc-950 flex flex-col items-center justify-center px-4 relative overflow-hidden bg-grid-pattern">
      <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl -z-10 animate-pulse"></div>
      <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-indigo-600/10 rounded-full blur-3xl -z-10 animate-pulse delay-700"></div>

      <div className="w-full max-w-5xl flex flex-col md:flex-row items-center gap-12 md:gap-16 z-10 py-12">
        {/* Left Side: Product Intro */}
        <div className="flex-1 text-center md:text-left">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-blue-500/20 bg-blue-500/5 text-blue-400 text-xs font-semibold mb-6">
            <span className="w-2 h-2 rounded-full bg-emerald-500 pulse-green"></span>
            DareXAI Operations Center
          </div>
          <h1 className="text-4xl md:text-6xl font-bold tracking-tight bg-gradient-to-r from-white via-zinc-200 to-zinc-500 bg-clip-text text-transparent">
            Intelligent AI <br />
            <span className="bg-gradient-to-r from-blue-400 to-indigo-500 bg-clip-text">Business Agent</span>
          </h1>
          <p className="mt-6 text-zinc-400 text-lg leading-relaxed max-w-lg">
            Streamline customer relationships, trigger natural language automations, and manage business workflows in a unified tenant-isolated dashboard.
          </p>

          <div className="mt-8 grid grid-cols-2 gap-4 max-w-md">
            <div className="p-4 rounded-xl border border-zinc-800 bg-zinc-900/40 backdrop-blur">
              <h3 className="font-semibold text-white text-sm">Secure Sign-in</h3>
              <p className="text-zinc-500 text-xs mt-1">Google or email/password, verified sessions, workspace roles.</p>
            </div>
            <div className="p-4 rounded-xl border border-zinc-800 bg-zinc-900/40 backdrop-blur">
              <h3 className="font-semibold text-white text-sm">Streaming Agent</h3>
              <p className="text-zinc-500 text-xs mt-1">Streaming responses &amp; real database tool-calling.</p>
            </div>
            <div className="p-4 rounded-xl border border-zinc-800 bg-zinc-900/40 backdrop-blur">
              <h3 className="font-semibold text-white text-sm">Unified Inbox</h3>
              <p className="text-zinc-500 text-xs mt-1">WhatsApp, Email, Calls timeline logs.</p>
            </div>
            <div className="p-4 rounded-xl border border-zinc-800 bg-zinc-900/40 backdrop-blur">
              <h3 className="font-semibold text-white text-sm">Lead Automation</h3>
              <p className="text-zinc-500 text-xs mt-1">Lead qualification score logic and hooks.</p>
            </div>
          </div>
        </div>

        {/* Right Side: Authentication Panel */}
        <div className="w-full max-w-md p-8 rounded-2xl border border-zinc-800 bg-zinc-900/60 backdrop-blur-md shadow-2xl">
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
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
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
      </div>
    </div>
  );
}
