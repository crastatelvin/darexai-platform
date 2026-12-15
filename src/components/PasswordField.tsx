'use client';

import { useState } from 'react';
import { Check, Eye, EyeOff, X } from 'lucide-react';
import { assessPassword, type PasswordChecks } from '@/lib/password';

interface PasswordFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
  placeholder?: string;
  required?: boolean;
  /** Show strength meter + requirement checklist (sign-up / reset flows). */
  showStrength?: boolean;
}

const SCORE_BARS = ['bg-red-500', 'bg-orange-500', 'bg-amber-400', 'bg-emerald-500'];
const SCORE_TEXT = ['text-red-400', 'text-orange-400', 'text-amber-300', 'text-emerald-400'];

function Requirement({ ok, text }: { ok: boolean; text: string }) {
  return (
    <li className={`flex items-center gap-1.5 text-[11px] ${ok ? 'text-emerald-400' : 'text-zinc-500'}`}>
      {ok ? <Check className="w-3.5 h-3.5 shrink-0" /> : <X className="w-3.5 h-3.5 shrink-0" />}
      {text}
    </li>
  );
}

function StrengthMeter({ checks, score, label }: { checks: PasswordChecks; score: number; label: string }) {
  const segments = Math.max(1, score);
  return (
    <div className="mt-2.5 space-y-2.5">
      <div className="flex items-center gap-3" aria-live="polite">
        <div className="flex gap-1 flex-1" role="progressbar" aria-valuemin={0} aria-valuemax={4} aria-valuenow={score} aria-label={`Password strength: ${label}`}>
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={`h-1.5 flex-1 rounded-full transition-colors ${i < segments ? SCORE_BARS[Math.min(score, 3)] : 'bg-zinc-800'}`}
            />
          ))}
        </div>
        <span className={`text-[11px] font-semibold ${SCORE_TEXT[Math.min(score, 3)]}`}>{label}</span>
      </div>
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
        <Requirement ok={checks.length} text="At least 10 characters" />
        <Requirement ok={checks.mixedCase} text="Upper & lowercase letters" />
        <Requirement ok={checks.digit} text="A number" />
        <Requirement ok={checks.symbol} text="A symbol (!@#$…)" />
        <Requirement ok={checks.notCommon} text="Not a common password" />
        <Requirement ok={checks.lengthLong} text="14+ characters (bonus)" />
      </ul>
    </div>
  );
}

export default function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  placeholder,
  required,
  showStrength = false,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const assessment = assessPassword(value);

  return (
    <div>
      <label htmlFor={id} className="block text-zinc-400 text-xs font-semibold uppercase tracking-wider mb-2">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={required}
          autoComplete={autoComplete}
          placeholder={placeholder}
          className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-4 py-2.5 pr-11 text-zinc-200 text-sm focus:outline-none focus:border-blue-500 transition"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          tabIndex={-1}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800/80 transition"
        >
          {visible ? <EyeOff className="w-4.5 h-4.5" /> : <Eye className="w-4.5 h-4.5" />}
        </button>
      </div>
      {showStrength && value.length > 0 && (
        <StrengthMeter checks={assessment.checks} score={assessment.score} label={assessment.label} />
      )}
    </div>
  );
}
