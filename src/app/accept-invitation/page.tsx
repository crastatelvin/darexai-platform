'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { authClient } from '@/lib/auth-client';
import Link from 'next/link';

function AcceptInvitation() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const invitationId = searchParams.get('id') || '';
  const { data: session, isPending } = authClient.useSession();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const missingIdError = !invitationId
    ? 'Missing invitation id. Open the link from your invitation email.'
    : null;

  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      const { error: acceptError } = await authClient.organization.acceptInvitation({
        invitationId,
      });
      if (acceptError) throw acceptError;
      setDone(true);
      router.push('/dashboard');
    } catch (err) {
      setError(
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message?: unknown }).message)
          : 'Could not accept this invitation (it may have expired).',
      );
    } finally {
      setBusy(false);
    }
  };

  if (isPending) return <p className="text-zinc-400 text-sm">Checking your session…</p>;

  if (done) return <p className="text-emerald-300 text-sm">Invitation accepted — welcome aboard!</p>;

  if (!session) {
    return (
      <div className="space-y-4">
        <p className="text-zinc-300 text-sm">
          Sign in with the invited email address first, then return to this link to join the workspace.
        </p>
        <Link
          href="/"
          className="inline-block py-2.5 px-5 bg-gradient-to-r from-blue-500 to-indigo-600 text-white text-sm font-semibold rounded-lg"
        >
          Go to sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {(error || missingIdError) && (
        <div className="p-3 rounded-lg border border-red-500/20 bg-red-500/5 text-red-400 text-xs font-medium">
          {error || missingIdError}
        </div>
      )}
      <p className="text-zinc-300 text-sm">Accept this workspace invitation for {session.user.email}?</p>
      <button
        type="button"
        onClick={accept}
        disabled={busy || !invitationId}
        className="py-2.5 px-5 bg-gradient-to-r from-blue-500 to-indigo-600 text-white text-sm font-semibold rounded-lg disabled:opacity-60"
      >
        {busy ? 'Accepting…' : 'Accept invitation'}
      </button>
    </div>
  );
}

export default function AcceptInvitationPage() {
  return (
    <div className="min-h-screen bg-zinc-950 flex items-center justify-center px-4">
      <div className="w-full max-w-md p-8 rounded-2xl border border-zinc-800 bg-zinc-900/60 backdrop-blur-md">
        <h1 className="text-2xl font-bold text-white mb-2">Workspace invitation</h1>
        <p className="text-zinc-400 text-sm mb-6">Join a DareXAI workspace you were invited to.</p>
        <Suspense fallback={<p className="text-zinc-400 text-sm">Loading…</p>}>
          <AcceptInvitation />
        </Suspense>
      </div>
    </div>
  );
}
