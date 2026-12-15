/**
 * Client-side password strength assessment (no dependencies).
 * Server remains the authority: Better Auth enforces PASSWORD_MIN_LENGTH.
 * This scorer powers the meter/checklist UX and early feedback only.
 */

export const PASSWORD_MIN_LENGTH = 10;

export interface PasswordChecks {
  /** At least PASSWORD_MIN_LENGTH characters (server minimum). */
  length: boolean;
  /** Bonus: 14+ characters. */
  lengthLong: boolean;
  /** Both upper- and lowercase letters. */
  mixedCase: boolean;
  digit: boolean;
  symbol: boolean;
  notCommon: boolean;
}

export interface PasswordAssessment {
  /** 0 (very weak) .. 4 (strong) */
  score: 0 | 1 | 2 | 3 | 4;
  label: "Too weak" | "Weak" | "Fair" | "Good" | "Strong";
  checks: PasswordChecks;
  /** Number of character categories present (0-4). */
  categories: number;
}

/** Exact-match common passwords (the whole password equals one of these). */
const COMMON_EXACT = new Set([
  "password",
  "123456",
  "123456789",
  "12345678",
  "qwerty",
  "admin",
  "letmein",
  "welcome",
  "monkey",
  "dragon",
  "football",
  "iloveyou",
  "darexai",
]);

/** Ultra-common substrings that taint an otherwise varied password. */
const COMMON_SUBSTRINGS = [
  "password",
  "123456",
  "qwerty",
  "abc123",
  "111111",
  "letmein",
];

export function assessPassword(password: string): PasswordAssessment {
  const pw = password ?? "";
  const lower = pw.toLowerCase();

  const hasLower = /[a-z]/.test(pw);
  const hasUpper = /[A-Z]/.test(pw);
  const hasDigit = /\d/.test(pw);
  const hasSymbol = /[^A-Za-z0-9]/.test(pw);
  const categories = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;

  const checks: PasswordChecks = {
    length: pw.length >= PASSWORD_MIN_LENGTH,
    lengthLong: pw.length >= 14,
    mixedCase: hasLower && hasUpper,
    digit: hasDigit,
    symbol: hasSymbol,
    notCommon:
      !COMMON_EXACT.has(lower) &&
      !COMMON_SUBSTRINGS.some((c) => lower.includes(c)),
  };

  let score = 0;
  if (pw.length > 0) score = 1;
  if (checks.length) score += 1;
  if (checks.lengthLong) score += 1;
  if (categories >= 3) score += 1;
  if (categories === 4 && checks.length) score += 1;
  if (!checks.notCommon) score = Math.min(score, 2);
  if (pw.length < 6) score = Math.min(score, 1);
  score = Math.max(0, Math.min(4, score));

  const labels: PasswordAssessment["label"][] = [
    "Too weak",
    "Weak",
    "Fair",
    "Good",
    "Strong",
  ];

  return { score: score as PasswordAssessment["score"], label: labels[score], checks, categories };
}

/**
 * Policy enforced before submitting a sign-up/reset:
 * server minimum length + at least 3 character categories + not common.
 */
export function meetsPasswordPolicy(password: string): boolean {
  const a = assessPassword(password);
  return a.checks.length && a.categories >= 3 && a.checks.notCommon;
}
