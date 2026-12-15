'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { authClient } from '@/lib/auth-client';
import PasswordField from '@/components/PasswordField';
import { meetsPasswordPolicy } from '@/lib/password';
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
    if (!meetsPasswordPolicy(password)) {
      setError('Please choose a stronger password: 10+ characters, at least 3 of upper/lowercase, number, symbol — and not a common password.');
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
      <PasswordField
        id="new-password"
        label="New password"
        value={password}
        onChange={setPassword}
        required
        autoComplete="new-password"
        placeholder="At least 10 characters"
        showStrength
      />
      <PasswordField
        id="confirm-password"
        label="Confirm password"
        value={confirm}
        onChange={setConfirm}
        required
        autoComplete="new-password"
      />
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
