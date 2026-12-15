'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { authClient } from '@/lib/auth-client';
import Link from 'next/link';

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { error: resetError } = await authClient.resetPassword({
        token,
        newPassword: password,
      });
      if (resetError) throw resetError;
      router.push('/dashboard');
    } catch (err) {
      setError(
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message?: unknown }).message)
          : 'Reset failed. The link may have expired — request a new one from the sign-in page.',
      );
    } finally {
      setLoading(false);
    }
  };

  if (!token) {
    return (
      <p className="text-red-400 text-sm">
        Missing reset token. Request a new password reset link from the sign-in page.
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {error && (
        <div className="p-3 rounded-lg border border-red-500/20 bg-red-500/5 text-red-400 text-xs font-medium">
          {error}
        </div>
      )}
      <div>
        <label htmlFor="new-password" className="block text-zinc-400 text-xs font-semibold uppercase tracking-wider mb-2">New password</label>
        <input
          id="new-password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={10}
          autoComplete="new-password"
          className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-4 py-2.5 text-zinc-200 text-sm focus:outline-none focus:border-blue-500"
          placeholder="At least 10 characters"
        />
      </div>
      <div>
        <label htmlFor="confirm-password" className="block text-zinc-400 text-xs font-semibold uppercase tracking-wider mb-2">Confirm password</label>
        <input
          id="confirm-password"
          type="password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          required
          minLength={10}
          autoComplete="new-password"
          className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-4 py-2.5 text-zinc-200 text-sm focus:outline-none focus:border-blue-500"
        />
      </div>
      <button
        type="submit"
        disabled={loading}
        className="w-full py-3 bg-gradient-to-r from-blue-500 to-indigo-600 text-white font-semibold rounded-lg disabled:opacity-60"
      >
        {loading ? 'Resetting…' : 'Set new password'}
      </button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen bg-zinc-950 flex items-center justify-center px-4">
      <div className="w-full max-w-md p-8 rounded-2xl border border-zinc-800 bg-zinc-900/60 backdrop-blur-md">
        <h1 className="text-2xl font-bold text-white mb-2">Reset your password</h1>
        <p className="text-zinc-400 text-sm mb-6">Choose a new password for your DareXAI account.</p>
        <Suspense fallback={<p className="text-zinc-400 text-sm">Loading…</p>}>
          <ResetPasswordForm />
        </Suspense>
        <p className="mt-6">
          <Link href="/" className="text-xs text-zinc-400 hover:text-zinc-200 underline underline-offset-4">
            Back to sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
