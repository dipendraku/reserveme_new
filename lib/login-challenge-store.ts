'use client';

import type { UserRole } from '@/lib/types';

export interface PendingLoginChallenge {
  challengeId: string;
  method: 'email' | 'authenticator';
  maskedEmail: string;
  role: UserRole;
  name: string;
  message?: string;
}

const STORAGE_KEY = 'reserveme:pending-login-challenge';

/**
 * Google sign-in finishes on /auth/callback, but a second factor must still be
 * entered on /login. The challenge is handed over through sessionStorage so it
 * never appears in the URL.
 */
export function storePendingLoginChallenge(challenge: PendingLoginChallenge): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(challenge));
  } catch {
    // Private browsing / disabled storage: the user can simply sign in again.
  }
}

export function takePendingLoginChallenge(): PendingLoginChallenge | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(STORAGE_KEY);
    const parsed = JSON.parse(raw) as Partial<PendingLoginChallenge>;
    if (!parsed?.challengeId) return null;
    return {
      challengeId: String(parsed.challengeId),
      method: parsed.method === 'authenticator' ? 'authenticator' : 'email',
      maskedEmail: String(parsed.maskedEmail ?? ''),
      role: (parsed.role as UserRole) ?? 'customer',
      name: String(parsed.name ?? ''),
      message: parsed.message ? String(parsed.message) : undefined,
    };
  } catch {
    return null;
  }
}
