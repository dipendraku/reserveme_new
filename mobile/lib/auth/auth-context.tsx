import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, getCredentials, setCredentials } from '@/lib/api/client';
import type { MeResponse, MobileUser, UserRole } from '@/lib/api/types';
import { consumeBrowserAuthToken } from '@/lib/auth/web-auth';
import { DEFAULT_API_KEY, DEFAULT_API_ORIGIN } from '@/lib/config';
import {
  clearConnection,
  clearToken,
  loadConnection,
  loadToken,
  saveConnection,
  saveToken,
} from '@/lib/storage/secure';

export type AuthStatus =
  | 'booting'
  | 'signedOut'
  | 'signedIn'
  | 'unreachable'
  | 'disabled'
  | 'invalidKey';

interface SignInResult {
  ok: boolean;
  error?: string;
  verificationRequired?: boolean;
  role?: UserRole;
}

interface AuthContextValue {
  status: AuthStatus;
  user: MobileUser | null;
  me: MeResponse | null;
  connection: { origin: string; apiKey: string };
  usingBundledKey: boolean;
  bootError: string | null;
  signIn: (email: string, password: string, remember?: boolean) => Promise<SignInResult>;
  /** Completes a website sign-in (Google / password) that handed back a token. */
  signInWithToken: (token: string) => Promise<SignInResult>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
  /** Re-runs the health probe + session restore (used by the boot error screen). */
  retryConnection: () => Promise<void>;
  updateConnection: (next: { origin: string; apiKey: string }) => Promise<void>;
  resetConnection: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('booting');
  const [user, setUser] = useState<MobileUser | null>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [connection, setConnection] = useState({
    origin: DEFAULT_API_ORIGIN,
    apiKey: DEFAULT_API_KEY,
  });
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const applySession = useCallback((nextMe: MeResponse) => {
    if (!mounted.current) return;
    setMe(nextMe);
    setUser(nextMe.user);
    setStatus('signedIn');
    setBootError(null);
  }, []);

  const clearSessionState = useCallback(() => {
    if (!mounted.current) return;
    setMe(null);
    setUser(null);
    setStatus('signedOut');
  }, []);

  const bootstrap = useCallback(async () => {
    const stored = await loadConnection();
    const origin = (stored?.origin ?? DEFAULT_API_ORIGIN).replace(/\/+$/, '');
    const apiKey = stored?.apiKey ?? DEFAULT_API_KEY;
    setCredentials({ origin, apiKey });
    if (mounted.current) setConnection({ origin, apiKey });

    try {
      await api.health();
    } catch (error) {
      if (!mounted.current) return;
      if (error instanceof ApiError && error.kind === 'disabled') {
        setStatus('disabled');
        setBootError(error.message);
        return;
      }
      if (error instanceof ApiError && error.kind === 'unauthorized') {
        setStatus('invalidKey');
        setBootError('This build has an invalid or rotated mobile API key.');
        return;
      }
      setStatus('unreachable');
      setBootError(
        error instanceof ApiError ? error.message : 'Cannot reach the ReserveMe server.'
      );
      return;
    }

    // Browser preview: /auth/mobile-handoff bounces back with ?token=… — adopt it
    // before falling back to the stored session.
    const handedBack = consumeBrowserAuthToken();
    if (handedBack) {
      await saveToken(handedBack.token);
      setCredentials({ token: handedBack.token });
      try {
        const nextMe = await api.me();
        applySession(nextMe);
        return;
      } catch {
        await clearToken();
        setCredentials({ token: null });
      }
    }

    const token = await loadToken();
    if (!token) {
      clearSessionState();
      return;
    }

    setCredentials({ token });
    try {
      const nextMe = await api.me();
      applySession(nextMe);
    } catch (error) {
      if (!mounted.current) return;
      if (error instanceof ApiError && error.kind === 'disabled') {
        setStatus('disabled');
        setBootError(error.message);
        return;
      }
      await clearToken();
      setCredentials({ token: null });
      clearSessionState();
    }
  }, [applySession, clearSessionState]);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const retryConnection = useCallback(async () => {
    if (mounted.current) {
      setStatus('booting');
      setBootError(null);
    }
    await bootstrap();
  }, [bootstrap]);

  const signIn = useCallback<AuthContextValue['signIn']>(
    async (email, password, remember = true) => {
      try {
        const result = await api.login(email.trim(), password);
        if (remember) {
          await saveToken(result.token);
        } else {
          // "Remember me" off: keep the session in memory for this run only.
          await clearToken();
        }
        setCredentials({ token: result.token });
        const nextMe = await api.me();
        applySession(nextMe);
        return {
          ok: true,
          verificationRequired: nextMe.verification.bothVerified === false,
          role: nextMe.user.role,
        };
      } catch (error) {
        if (error instanceof ApiError) {
          if (error.kind === 'disabled') setStatus('disabled');
          return { ok: false, error: error.message };
        }
        return { ok: false, error: 'Sign in failed. Please try again.' };
      }
    },
    [applySession]
  );

  const signInWithToken = useCallback<AuthContextValue['signInWithToken']>(
    async (handedBackToken) => {
      await saveToken(handedBackToken);
      setCredentials({ token: handedBackToken });
      try {
        const nextMe = await api.me();
        applySession(nextMe);
        return {
          ok: true,
          verificationRequired: nextMe.verification.bothVerified === false,
          role: nextMe.user.role,
        };
      } catch (error) {
        await clearToken();
        setCredentials({ token: null });
        return {
          ok: false,
          error:
            error instanceof ApiError ? error.message : 'Could not complete sign-in. Please try again.',
        };
      }
    },
    [applySession]
  );

  const signOut = useCallback(async () => {
    await clearToken();
    setCredentials({ token: null });
    if (mounted.current) {
      setMe(null);
      setUser(null);
      setStatus('signedOut');
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const nextMe = await api.me();
      applySession(nextMe);
    } catch (error) {
      if (error instanceof ApiError && error.kind === 'unauthorized') {
        await signOut();
        return;
      }
      if (error instanceof ApiError && error.kind === 'disabled') {
        setStatus('disabled');
        setBootError(error.message);
        return;
      }
      throw error;
    }
  }, [applySession, signOut]);

  const updateConnection = useCallback(
    async (next: { origin: string; apiKey: string }) => {
      const origin = next.origin.trim().replace(/\/+$/, '');
      const apiKey = next.apiKey.trim();
      setCredentials({ origin, apiKey, token: null });
      await saveConnection({ origin, apiKey });
      await clearToken();
      if (mounted.current) {
        setConnection({ origin, apiKey });
        setMe(null);
        setUser(null);
        setStatus('booting');
      }
      await bootstrap();
    },
    [bootstrap]
  );

  const resetConnection = useCallback(async () => {
    await clearConnection();
    setCredentials({ origin: DEFAULT_API_ORIGIN, apiKey: DEFAULT_API_KEY, token: null });
    await clearToken();
    if (mounted.current) {
      setConnection({ origin: DEFAULT_API_ORIGIN, apiKey: DEFAULT_API_KEY });
      setMe(null);
      setUser(null);
      setStatus('booting');
    }
    await bootstrap();
  }, [bootstrap]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      me,
      connection,
      usingBundledKey: getCredentials().apiKey === DEFAULT_API_KEY,
      bootError,
      signIn,
      signInWithToken,
      signOut,
      refresh,
      retryConnection,
      updateConnection,
      resetConnection,
    }),
    [
      status,
      user,
      me,
      connection,
      bootError,
      signIn,
      signInWithToken,
      signOut,
      refresh,
      retryConnection,
      updateConnection,
      resetConnection,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
