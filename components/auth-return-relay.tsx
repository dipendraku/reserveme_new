'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

const CALLBACK_PATH = '/auth/callback';

/**
 * OAuth return safety net.
 *
 * Supabase only redirects to a URL that is registered, otherwise it falls back to
 * the project's Site URL — which drops `/auth/callback` and lands the user on the
 * home page with `?code=…` (PKCE) or `#access_token=…` (implicit). This component
 * forwards such a return to the real callback route so the session is still
 * completed instead of silently lost.
 */
export function AuthReturnRelay() {
  const pathname = usePathname();

  useEffect(() => {
    if (pathname === CALLBACK_PATH) return;
    const { search, hash } = window.location;
    const hasCode = /[?&]code=/.test(search);
    const hasError = /[?&]error(_description)?=/.test(search);
    const hasHashToken = /access_token=|error_description=/.test(hash);
    if (!hasCode && !hasError && !hasHashToken) return;

    const target = `${CALLBACK_PATH}${search}${hash}`;
    window.location.replace(target);
  }, [pathname]);

  return null;
}
