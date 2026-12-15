'use client';

import { useEffect, useState } from 'react';
import { Bot, KeyRound, MessageSquare, Save, PlugZap, Users, UserPlus, Trash2 } from 'lucide-react';
import { authClient } from '@/lib/auth-client';

interface AIProviderMeta {
  id: string;
  label: string;
  requiresKey: boolean;
  requiresBaseUrl: boolean;
  defaultModel: string;
  defaultFastModel: string;
  defaultBaseUrl: string | null;
  envConfigured: boolean;
  keyPlaceholder: string;
  hint: string;
}

interface AIState {
  provider: string;
  model: string;
  fastModel: string;
  baseUrl: string | null;
  configured: boolean;
  apiKeyFromWorkspace: boolean;
  providers: AIProviderMeta[];
}

interface SettingsState {
  ai: AIState;
  whatsappAccessTokenConfigured: boolean;
  whatsappAccessTokenFromWorkspace: boolean;
  whatsappPhoneNumberId: string | null;
  whatsappAutoReply: boolean;
}

interface TeamMember {
  id: string;
  userId: string;
  role: string;
  user?: { email?: string; name?: string } | null;
}

interface TestResult {
  ok: boolean;
  provider: string;
  model: string;
  latencyMs?: number;
  replySample?: string;
  error?: string;
}

const inputCls =
  'w-full bg-zinc-950 border border-zinc-800 rounded-lg px-4 py-2.5 text-zinc-200 text-sm focus:outline-none focus:border-blue-500 transition';

function StatusBadge({ configured, fromWorkspace }: { configured: boolean; fromWorkspace?: boolean }) {
  if (!configured)
    return <span className="text-[11px] px-2 py-0.5 rounded-full border border-zinc-700 text-zinc-400">Not configured (fallbacks active)</span>;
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
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<TestResult | null>(null);

  // AI form state
  const [aiProvider, setAiProvider] = useState('groq');
  const [aiApiKey, setAiApiKey] = useState('');
  const [aiModel, setAiModel] = useState('');
  const [aiFastModel, setAiFastModel] = useState('');
  const [aiBaseUrl, setAiBaseUrl] = useState('');

  // Team state
  const [orgId, setOrgId] = useState<string | null>(null);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'member' | 'admin' | 'owner'>('member');
  const [teamBusy, setTeamBusy] = useState(false);

  // WhatsApp form state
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
        setAiProvider(data.ai?.provider || 'groq');
        setAiModel(data.ai?.model || '');
        setAiFastModel(data.ai?.fastModel || '');
        setAiBaseUrl(data.ai?.baseUrl || '');
        setWaPhoneId(data.whatsappPhoneNumberId || '');
        setWaAutoReply(data.whatsappAutoReply);
        // Team: resolve active workspace, then list its members.
        try {
          const meRes = await fetch('/api/auth/me');
          if (meRes.ok) {
            const me = (await meRes.json()) as { tenant?: { id: string } | null };
            const tid = me.tenant?.id || null;
            setOrgId(tid);
            if (tid) {
              const listRes = await authClient.organization.listMembers({
                query: { organizationId: tid, limit: 100 },
              });
              const raw = listRes.data as unknown as
                | TeamMember[]
                | { members?: TeamMember[] }
                | null;
              const list = Array.isArray(raw) ? raw : raw?.members || [];
              setMembers(list);
            }
          }
        } catch {
          // Team panel is best-effort; settings above remain usable.
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load settings');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const selectedProvider = settings?.ai.providers.find((p) => p.id === aiProvider);

  const aiPayload = () => {
    const payload: Record<string, unknown> = { aiProvider };
    if (aiApiKey.trim()) payload.aiApiKey = aiApiKey.trim();
    if (aiModel.trim()) payload.aiModel = aiModel.trim();
    if (aiFastModel.trim()) payload.aiFastModel = aiFastModel.trim();
    if (aiBaseUrl.trim()) payload.aiBaseUrl = aiBaseUrl.trim();
    return payload;
  };

  const refreshMembers = async () => {
    if (!orgId) return;
    const listRes = await authClient.organization.listMembers({
      query: { organizationId: orgId, limit: 100 },
    });
    const raw = listRes.data as unknown as TeamMember[] | { members?: TeamMember[] } | null;
    setMembers(Array.isArray(raw) ? raw : raw?.members || []);
  };

  const inviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setTeamBusy(true);
    setError(null);
    setInfo(null);
    try {
      const { error: inviteError } = await authClient.organization.inviteMember({
        email: inviteEmail.trim(),
        role: inviteRole,
        organizationId: orgId,
      });
      if (inviteError) throw inviteError;
      setInviteEmail('');
      setInfo(`Invitation sent to ${inviteEmail.trim()} (they will receive an email link).`);
      await refreshMembers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send invitation (admin/owner role required).');
    } finally {
      setTeamBusy(false);
    }
  };

  const removeMember = async (member: TeamMember) => {
    if (!orgId) return;
    if (!window.confirm(`Remove ${member.user?.email || 'this member'} from the workspace?`)) return;
    setTeamBusy(true);
    setError(null);
    try {
      const { error: removeError } = await authClient.organization.removeMember({
        memberIdOrEmail: member.id,
        organizationId: orgId,
      });
      if (removeError) throw removeError;
      await refreshMembers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove member.');
    } finally {
      setTeamBusy(false);
    }
  };

  const changeMemberRole = async (member: TeamMember, role: string) => {
    if (!orgId) return;
    setError(null);
    const prev = members;
    setMembers((ms) => ms.map((m) => (m.id === member.id ? { ...m, role } : m)));
    const { error: roleError } = await authClient.organization.updateMemberRole({
      memberId: member.id,
      role: role as 'owner' | 'admin' | 'member',
      organizationId: orgId,
    });
    if (roleError) {
      setMembers(prev);
      setError(roleError.message || 'Failed to update role (owner required for some changes).');
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setInfo(null);
    try {
      const payload: Record<string, unknown> = {
        ...aiPayload(),
        whatsappPhoneNumberId: waPhoneId || undefined,
        whatsappAutoReply: waAutoReply,
      };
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
      setAiApiKey('');
      setWaToken('');
      setInfo('Settings saved. Secrets are stored encrypted and never shown again.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const testConnection = async () => {
    setTesting(true);
    setTestResult(null);
    setError(null);
    try {
      const res = await fetch('/api/settings/ai-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(aiPayload()),
      });
      const data = (await res.json().catch(() => ({}))) as TestResult & { error?: string };
      setTestResult(data.ok ? data : { ok: false, provider: data.provider || aiProvider, model: data.model || aiModel, error: data.error || 'Test failed' });
    } catch (err) {
      setTestResult({
        ok: false,
        provider: aiProvider,
        model: aiModel,
        error: err instanceof Error ? err.message : 'Test failed',
      });
    } finally {
      setTesting(false);
    }
  };

  if (loading) return <p className="text-zinc-400 text-sm">Loading settings…</p>;

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Workspace Settings</h1>
        <p className="text-zinc-400 text-sm mt-1">
          Bring your own key (BYOK): provider keys you save here are encrypted and stay in this workspace only — the hosted platform ships with no shared API keys.
        </p>
      </div>

      {error && <div className="p-3 rounded-lg border border-red-500/20 bg-red-500/5 text-red-400 text-xs font-medium">{error}</div>}
      {info && <div className="p-3 rounded-lg border border-emerald-500/20 bg-emerald-500/5 text-emerald-300 text-xs font-medium">{info}</div>}

      <form onSubmit={save} className="space-y-6">
        <section className="p-5 rounded-2xl border border-zinc-800 bg-zinc-900/40 backdrop-blur space-y-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white flex-wrap">
            <Bot className="w-4 h-4 text-blue-400" /> AI Provider
            {settings && <StatusBadge configured={settings.ai.configured} fromWorkspace={settings.ai.apiKeyFromWorkspace} />}
          </h2>

          <div>
            <label htmlFor="ai-provider" className="block text-zinc-400 text-xs font-semibold uppercase tracking-wider mb-2">Provider</label>
            <select
              id="ai-provider"
              value={aiProvider}
              onChange={(e) => {
                setAiProvider(e.target.value);
                const def = settings?.ai.providers.find((p) => p.id === e.target.value);
                if (def) {
                  setAiModel(def.defaultModel);
                  setAiFastModel(def.defaultFastModel);
                  setAiBaseUrl(def.defaultBaseUrl || '');
                }
                setTestResult(null);
              }}
              className={inputCls}
            >
              {(settings?.ai.providers || []).map((p) => (
                <option key={p.id} value={p.id} className="bg-zinc-950">
                  {p.label}{p.envConfigured ? '' : ' (no platform key)'}
                </option>
              ))}
            </select>
            {selectedProvider && <p className="text-zinc-500 text-xs mt-1.5">{selectedProvider.hint}</p>}
          </div>

          {selectedProvider?.requiresKey && (
            <div>
              <label htmlFor="ai-key" className="block text-zinc-400 text-xs font-semibold uppercase tracking-wider mb-2">
                API key (leave blank to keep saved/platform key)
              </label>
              <input
                id="ai-key"
                type="password"
                value={aiApiKey}
                onChange={(e) => setAiApiKey(e.target.value)}
                autoComplete="off"
                className={inputCls}
                placeholder={selectedProvider.keyPlaceholder}
              />
            </div>
          )}

          <div className="grid md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ai-model" className="block text-zinc-400 text-xs font-semibold uppercase tracking-wider mb-2">Main model (agent, qualification)</label>
              <input id="ai-model" value={aiModel} onChange={(e) => setAiModel(e.target.value)} className={inputCls} placeholder={selectedProvider?.defaultModel || 'model-name'} />
            </div>
            <div>
              <label htmlFor="ai-fast-model" className="block text-zinc-400 text-xs font-semibold uppercase tracking-wider mb-2">Fast model (classification, auto-reply)</label>
              <input id="ai-fast-model" value={aiFastModel} onChange={(e) => setAiFastModel(e.target.value)} className={inputCls} placeholder={selectedProvider?.defaultFastModel || 'fast-model'} />
            </div>
          </div>

          <div>
            <label htmlFor="ai-base-url" className="block text-zinc-400 text-xs font-semibold uppercase tracking-wider mb-2">
              Base URL {selectedProvider?.requiresBaseUrl ? '(required for this provider)' : '(advanced)'}
            </label>
            <input id="ai-base-url" value={aiBaseUrl} onChange={(e) => setAiBaseUrl(e.target.value)} className={inputCls} placeholder={selectedProvider?.defaultBaseUrl || 'https://…/v1'} />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={testConnection}
              disabled={testing}
              className="inline-flex items-center gap-2 py-2 px-4 bg-zinc-800 hover:bg-zinc-700/80 border border-zinc-700 text-zinc-100 text-sm font-medium rounded-lg disabled:opacity-50"
            >
              <PlugZap className="w-4 h-4" /> {testing ? 'Testing…' : 'Test connection'}
            </button>
            {testResult && (
              <span className={`text-xs font-medium ${testResult.ok ? 'text-emerald-300' : 'text-red-300'}`}>
                {testResult.ok
                  ? `Connected to ${testResult.provider}/${testResult.model} in ${testResult.latencyMs}ms — “${testResult.replySample}”`
                  : `Failed (${testResult.provider}/${testResult.model}): ${testResult.error}`}
              </span>
            )}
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

      <section className="p-5 rounded-2xl border border-zinc-800 bg-zinc-900/40 backdrop-blur space-y-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
          <Users className="w-4 h-4 text-violet-400" /> Team Members
          <span className="text-[11px] px-2 py-0.5 rounded-full border border-zinc-700 text-zinc-400">{members.length} member{members.length === 1 ? '' : 's'}</span>
        </h2>

        <ul className="divide-y divide-zinc-800">
          {members.length === 0 ? (
            <li className="py-3 text-sm text-zinc-500">Loading members…</li>
          ) : (
            members.map((member) => (
              <li key={member.id} className="py-3 flex flex-wrap items-center gap-3">
                <div className="flex-1 min-w-40">
                  <p className="text-sm font-medium text-zinc-100">{member.user?.name || 'Workspace member'}</p>
                  <p className="text-xs text-zinc-500">{member.user?.email || member.userId}</p>
                </div>
                <select
                  aria-label={`Role for ${member.user?.email || 'member'}`}
                  value={member.role}
                  onChange={(e) => void changeMemberRole(member, e.target.value)}
                  className="bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-zinc-200 text-xs focus:outline-none focus:border-blue-500"
                >
                  <option value="owner">Owner</option>
                  <option value="admin">Admin</option>
                  <option value="member">Member</option>
                </select>
                <button
                  type="button"
                  aria-label={`Remove ${member.user?.email || 'member'}`}
                  disabled={teamBusy}
                  onClick={() => void removeMember(member)}
                  className="p-1.5 rounded-md text-zinc-500 hover:text-red-300 hover:bg-zinc-800 transition disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            ))
          )}
        </ul>

        <form onSubmit={inviteMember} className="flex flex-wrap gap-3 items-end pt-2 border-t border-zinc-800/60">
          <div className="flex-1 min-w-52">
            <label htmlFor="invite-email" className="block text-zinc-400 text-xs font-semibold uppercase tracking-wider mb-2">Invite by email</label>
            <input id="invite-email" type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} required className={inputCls} placeholder="teammate@company.com" />
          </div>
          <div>
            <label htmlFor="invite-role" className="block text-zinc-400 text-xs font-semibold uppercase tracking-wider mb-2">Role</label>
            <select id="invite-role" value={inviteRole} onChange={(e) => setInviteRole(e.target.value as 'member' | 'admin' | 'owner')} className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2.5 text-zinc-200 text-sm focus:outline-none focus:border-blue-500">
              <option value="member">Member</option>
              <option value="admin">Admin</option>
              <option value="owner">Owner</option>
            </select>
          </div>
          <button type="submit" disabled={teamBusy || !orgId} className="inline-flex items-center gap-2 py-2.5 px-4 bg-zinc-800 hover:bg-zinc-700/80 border border-zinc-700 text-zinc-100 text-sm font-medium rounded-lg disabled:opacity-50">
            <UserPlus className="w-4 h-4" /> {teamBusy ? 'Sending…' : 'Send invite'}
          </button>
        </form>
        <p className="text-xs text-zinc-500">Invited teammates get an email link to join this workspace. Inviting requires an admin or owner role.</p>
      </section>
    </div>
  );
}
