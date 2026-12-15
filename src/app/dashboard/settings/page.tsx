'use client';

import { useEffect, useState } from 'react';
import { KeyRound, MessageSquare, Bot, Save } from 'lucide-react';

interface SettingsState {
  groqApiKeyConfigured: boolean;
  groqApiKeyFromWorkspace: boolean;
  groqModel: string;
  whatsappAccessTokenConfigured: boolean;
  whatsappAccessTokenFromWorkspace: boolean;
  whatsappPhoneNumberId: string | null;
  whatsappAutoReply: boolean;
}

const inputCls =
  'w-full bg-zinc-950 border border-zinc-800 rounded-lg px-4 py-2.5 text-zinc-200 text-sm focus:outline-none focus:border-blue-500 transition';

function StatusBadge({ configured, fromWorkspace }: { configured: boolean; fromWorkspace: boolean }) {
  if (!configured)
    return <span className="text-[11px] px-2 py-0.5 rounded-full border border-zinc-700 text-zinc-400">Not configured (simulation)</span>;
  return (
    <span className="text-[11px] px-2 py-0.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-300">
      Configured{fromWorkspace ? ' · this workspace' : ' · platform default'}
    </span>
  );
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<SettingsState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const [groqKey, setGroqKey] = useState('');
  const [groqModel, setGroqModel] = useState('');
  const [waToken, setWaToken] = useState('');
  const [waPhoneId, setWaPhoneId] = useState('');
  const [waAutoReply, setWaAutoReply] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/settings');
        if (res.status === 403) {
          setError('Only workspace owners and admins can manage integration settings.');
          return;
        }
        if (!res.ok) throw new Error('Failed to load settings');
        const data = (await res.json()) as SettingsState;
        setSettings(data);
        setGroqModel(data.groqModel || '');
        setWaPhoneId(data.whatsappPhoneNumberId || '');
        setWaAutoReply(data.whatsappAutoReply);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load settings');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setInfo(null);
    try {
      const payload: Record<string, unknown> = {
        groqModel: groqModel || undefined,
        whatsappPhoneNumberId: waPhoneId || undefined,
        whatsappAutoReply: waAutoReply,
      };
      if (groqKey.trim()) payload.groqApiKey = groqKey.trim();
      if (waToken.trim()) payload.whatsappAccessToken = waToken.trim();
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || 'Failed to save settings');
      }
      setGroqKey('');
      setWaToken('');
      setInfo('Settings saved. Secrets are stored encrypted and never shown again.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="text-zinc-400 text-sm">Loading settings…</p>;

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Workspace Settings</h1>
        <p className="text-zinc-400 text-sm mt-1">
          Integration credentials for this workspace. Values saved here override platform defaults and are encrypted at rest.
        </p>
      </div>

      {error && <div className="p-3 rounded-lg border border-red-500/20 bg-red-500/5 text-red-400 text-xs font-medium">{error}</div>}
      {info && <div className="p-3 rounded-lg border border-emerald-500/20 bg-emerald-500/5 text-emerald-300 text-xs font-medium">{info}</div>}

      <form onSubmit={save} className="space-y-6">
        <section className="p-5 rounded-2xl border border-zinc-800 bg-zinc-900/40 backdrop-blur space-y-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Bot className="w-4 h-4 text-blue-400" /> AI Provider (Groq)
            {settings && <StatusBadge configured={settings.groqApiKeyConfigured} fromWorkspace={settings.groqApiKeyFromWorkspace} />}
          </h2>
          <div>
            <label htmlFor="groq-key" className="block text-zinc-400 text-xs font-semibold uppercase tracking-wider mb-2">Groq API key (leave blank to keep)</label>
            <input id="groq-key" type="password" value={groqKey} onChange={(e) => setGroqKey(e.target.value)} autoComplete="off" className={inputCls} placeholder="gsk_…" />
          </div>
          <div>
            <label htmlFor="groq-model" className="block text-zinc-400 text-xs font-semibold uppercase tracking-wider mb-2">Main model</label>
            <input id="groq-model" value={groqModel} onChange={(e) => setGroqModel(e.target.value)} className={inputCls} placeholder="openai/gpt-oss-120b" />
            <p className="text-zinc-500 text-xs mt-1">Production model on Groq. The previous default (llama-3.3-70b-versatile) was shut down in Aug 2026.</p>
          </div>
        </section>

        <section className="p-5 rounded-2xl border border-zinc-800 bg-zinc-900/40 backdrop-blur space-y-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <MessageSquare className="w-4 h-4 text-emerald-400" /> WhatsApp (Meta Cloud API)
            {settings && <StatusBadge configured={settings.whatsappAccessTokenConfigured} fromWorkspace={settings.whatsappAccessTokenFromWorkspace} />}
          </h2>
          <div>
            <label htmlFor="wa-token" className="block text-zinc-400 text-xs font-semibold uppercase tracking-wider mb-2">Access token (leave blank to keep)</label>
            <input id="wa-token" type="password" value={waToken} onChange={(e) => setWaToken(e.target.value)} autoComplete="off" className={inputCls} placeholder="EAAB…" />
          </div>
          <div>
            <label htmlFor="wa-phone" className="block text-zinc-400 text-xs font-semibold uppercase tracking-wider mb-2">Phone number ID</label>
            <input id="wa-phone" value={waPhoneId} onChange={(e) => setWaPhoneId(e.target.value)} className={inputCls} placeholder="123456789012345" />
            <p className="text-zinc-500 text-xs mt-1">Saving a phone number ID registers it as this workspace&apos;s webhook channel.</p>
          </div>
          <label className="flex items-center gap-3 text-sm text-zinc-300">
            <input type="checkbox" checked={waAutoReply} onChange={(e) => setWaAutoReply(e.target.checked)} className="w-4 h-4 accent-blue-500" />
            Auto-reply to inbound WhatsApp messages with AI
          </label>
        </section>

        <button type="submit" disabled={saving || !!error} className="inline-flex items-center gap-2 py-2.5 px-5 bg-gradient-to-r from-blue-500 to-indigo-600 text-white text-sm font-semibold rounded-lg disabled:opacity-50">
          <Save className="w-4 h-4" /> {saving ? 'Saving…' : 'Save settings'}
        </button>
        <p className="inline-flex items-center gap-2 text-xs text-zinc-500">
          <KeyRound className="w-3.5 h-3.5" /> Keys are encrypted (AES-256-GCM) at rest and masked in all responses.
        </p>
      </form>
    </div>
  );
}
