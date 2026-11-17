import { randomInt } from 'node:crypto';
import { getStore } from './store.server';
import { buildOtpAuthUrl, generateRecoveryCodes, generateTotpSecret, verifyTotp } from './totp';
import type { TwoFactorMethod, TwoFactorPolicy, UserAccount } from './types';

const CHALLENGE_TTL_MS = 10 * 60 * 1000;
const ENROLMENT_TTL_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;

interface LoginChallenge {
  id: string;
  userId: string;
  method: TwoFactorMethod;
  /** Present only for the email method. */
  code?: string;
  expiresAt: number;
  attempts: number;
  lastSentAt: number;
}

interface PendingEnrolment {
  userId: string;
  method: TwoFactorMethod;
  secret?: string;
  /** Present only for the email method (code the user must confirm). */
  code?: string;
  expiresAt: number;
  attempts: number;
}

const globalForTwoFactor = globalThis as typeof globalThis & {
  __reservemeTwoFactorChallenges?: Map<string, LoginChallenge>;
  __reservemeTwoFactorEnrolments?: Map<string, PendingEnrolment>;
};

function challengeStore() {
  if (!globalForTwoFactor.__reservemeTwoFactorChallenges) {
    globalForTwoFactor.__reservemeTwoFactorChallenges = new Map();
  }
  return globalForTwoFactor.__reservemeTwoFactorChallenges;
}

function enrolmentStore() {
  if (!globalForTwoFactor.__reservemeTwoFactorEnrolments) {
    globalForTwoFactor.__reservemeTwoFactorEnrolments = new Map();
  }
  return globalForTwoFactor.__reservemeTwoFactorEnrolments;
}

export function getTwoFactorPolicy(): TwoFactorPolicy {
  const policy = getStore().settings.twoFactorPolicy;
  return {
    enabled: Boolean(policy?.enabled),
    methods: {
      email: policy?.methods?.email !== false,
      authenticator: policy?.methods?.authenticator !== false,
    },
    requireFor: {
      admin: Boolean(policy?.requireFor?.admin),
      professional: Boolean(policy?.requireFor?.professional),
      customer: Boolean(policy?.requireFor?.customer),
    },
  };
}

/** True when this account must pass a second factor at sign-in. */
export function isTwoFactorRequiredFor(user: UserAccount, policy = getTwoFactorPolicy()): boolean {
  if (!policy.enabled) return false;
  if (user.twoFactor?.enabled) return policy.methods[user.twoFactor.method];
  return policy.requireFor[user.role] === true;
}

/** Which factor to use for this user, or null when no method is available. */
export function resolveChallengeMethod(
  user: UserAccount,
  policy = getTwoFactorPolicy()
): TwoFactorMethod | null {
  if (user.twoFactor?.enabled) {
    if (user.twoFactor.method === 'authenticator' && policy.methods.authenticator) {
      return 'authenticator';
    }
    if (user.twoFactor.method === 'email' && policy.methods.email) return 'email';
  }
  // Not enrolled (or its method was disabled by the admin): fall back to email OTP,
  // which needs no prior setup and keeps enforced roles protected.
  if (policy.methods.email) return 'email';
  if (policy.methods.authenticator && user.twoFactor?.enabled) return 'authenticator';
  return null;
}

export function maskEmail(email: string): string {
  const [name, domain] = email.split('@');
  if (!domain) return email;
  const visible = name.slice(0, Math.min(2, name.length));
  return `${visible}${'•'.repeat(Math.max(1, name.length - visible.length))}@${domain}`;
}

export function createLoginChallenge(
  user: UserAccount,
  method: TwoFactorMethod
): { challenge: LoginChallenge; code?: string } {
  const challenges = challengeStore();
  const now = Date.now();
  for (const [id, entry] of challenges) {
    if (entry.expiresAt < now) challenges.delete(id);
  }

  const code = method === 'email' ? String(randomInt(100000, 1000000)) : undefined;
  const challenge: LoginChallenge = {
    id: `2fa-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    userId: user.id,
    method,
    code,
    expiresAt: now + CHALLENGE_TTL_MS,
    attempts: 0,
    lastSentAt: now,
  };
  challenges.set(challenge.id, challenge);
  return { challenge, code };
}

export function getLoginChallenge(id: string): LoginChallenge | null {
  const entry = challengeStore().get(id);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    challengeStore().delete(id);
    return null;
  }
  return entry;
}

export function refreshLoginChallengeCode(id: string): string | null {
  const entry = challengeStore().get(id);
  if (!entry || entry.method !== 'email') return null;
  const code = String(randomInt(100000, 1000000));
  entry.code = code;
  entry.expiresAt = Date.now() + CHALLENGE_TTL_MS;
  entry.attempts = 0;
  entry.lastSentAt = Date.now();
  return code;
}

export function clearLoginChallenge(id: string): void {
  challengeStore().delete(id);
}

export function verifyLoginChallenge(
  id: string,
  code: string
): { ok: true; userId: string } | { ok: false; error: string } {
  const entry = getLoginChallenge(id);
  if (!entry) return { ok: false, error: 'This verification session expired. Sign in again.' };

  const user = getStore().users.find((candidate) => candidate.id === entry.userId);
  if (!user) return { ok: false, error: 'Account not found.' };

  const candidate = code.replace(/\s+/g, '');
  let valid = false;

  if (entry.method === 'authenticator') {
    const secrets = getStore().twoFactorSecrets[user.id];
    valid = Boolean(secrets?.secret) && verifyTotp(secrets!.secret!, candidate);
    if (!valid && secrets?.recoveryCodes?.includes(candidate)) {
      secrets.recoveryCodes = secrets.recoveryCodes.filter((c) => c !== candidate);
      valid = true;
    }
  } else {
    valid = Boolean(entry.code) && entry.code === candidate;
  }

  if (!valid) {
    entry.attempts += 1;
    if (entry.attempts >= MAX_ATTEMPTS) {
      challengeStore().delete(id);
      return { ok: false, error: 'Too many incorrect codes. Sign in again to continue.' };
    }
    return { ok: false, error: 'That code is not correct. Try again.' };
  }

  challengeStore().delete(id);
  user.lastActiveAt = new Date().toISOString();
  return { ok: true, userId: user.id };
}

export function startEnrolment(
  user: UserAccount,
  method: TwoFactorMethod
): { secret?: string; otpauthUrl?: string; code?: string; enrolment: PendingEnrolment } {
  const enrolments = enrolmentStore();
  const now = Date.now();
  for (const [id, entry] of enrolments) {
    if (entry.expiresAt < now) enrolments.delete(id);
  }

  const secret = method === 'authenticator' ? generateTotpSecret() : undefined;
  const code = method === 'email' ? String(randomInt(100000, 1000000)) : undefined;
  const enrolment: PendingEnrolment = {
    userId: user.id,
    method,
    secret,
    code,
    expiresAt: now + ENROLMENT_TTL_MS,
    attempts: 0,
  };
  enrolments.set(user.id, enrolment);

  return {
    secret,
    code,
    enrolment,
    otpauthUrl: secret
      ? buildOtpAuthUrl({ secret, account: user.email, issuer: 'ReserveMe' })
      : undefined,
  };
}

export function getPendingEnrolment(userId: string): PendingEnrolment | null {
  const entry = enrolmentStore().get(userId);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    enrolmentStore().delete(userId);
    return null;
  }
  return entry;
}

export function completeEnrolment(
  user: UserAccount,
  code: string
): { ok: true; recoveryCodes: string[] } | { ok: false; error: string } {
  const pending = getPendingEnrolment(user.id);
  if (!pending) {
    return { ok: false, error: 'Start the two-step setup again — this session expired.' };
  }
  const candidate = code.replace(/\s+/g, '');
  const valid =
    pending.method === 'authenticator'
      ? verifyTotp(pending.secret ?? '', candidate)
      : candidate === pending.code;

  if (!valid) {
    pending.attempts += 1;
    if (pending.attempts >= MAX_ATTEMPTS) enrolmentStore().delete(user.id);
    return { ok: false, error: 'That code is not correct. Check your app and try again.' };
  }

  const recoveryCodes = generateRecoveryCodes();
  user.twoFactor = {
    enabled: true,
    method: pending.method,
    enabledAt: new Date().toISOString(),
  };
  getStore().twoFactorSecrets[user.id] = {
    secret: pending.secret,
    recoveryCodes,
  };
  enrolmentStore().delete(user.id);
  return { ok: true, recoveryCodes };
}

export function disableTwoFactor(user: UserAccount): void {
  user.twoFactor = null;
  delete getStore().twoFactorSecrets[user.id];
  enrolmentStore().delete(user.id);
}

export function regenerateRecoveryCodes(user: UserAccount): string[] {
  const codes = generateRecoveryCodes();
  const store = getStore();
  store.twoFactorSecrets[user.id] = {
    ...(store.twoFactorSecrets[user.id] ?? {}),
    recoveryCodes: codes,
  };
  return codes;
}

export function getRecoveryCodeCount(userId: string): number {
  return getStore().twoFactorSecrets[userId]?.recoveryCodes?.length ?? 0;
}
