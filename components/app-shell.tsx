'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { AuthBrandBar } from '@/components/auth-brand-bar';
import { AuthReturnRelay } from '@/components/auth-return-relay';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import type { MobileAppRelease, SocialLinks } from '@/lib/types';

const FULLSCREEN_ROUTES = ['/admin', '/dashboard', '/customer'];

/** Auth pages show only the brand bar (logo → home): no menu, no footer. */
const AUTH_ROUTES = ['/login', '/signup', '/forgot-password'];
const AUTH_PREFIXES = ['/auth/'];

function matches(pathname: string, routes: string[]): boolean {
  return routes.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

function isFullscreenRoute(pathname: string): boolean {
  return matches(pathname, FULLSCREEN_ROUTES);
}

function isAuthRoute(pathname: string): boolean {
  return (
    matches(pathname, AUTH_ROUTES) || AUTH_PREFIXES.some((prefix) => pathname.startsWith(prefix))
  );
}

/**
 * Renders the site header/footer on public pages, hides them on the full-screen
 * workspace dashboards (admin, professional, customer), and trims the chrome to a
 * brand-only bar on the authentication pages (also used by the mobile webview).
 */
export function AppShell({
  children,
  androidApp,
  socialLinks,
}: {
  children: React.ReactNode;
  androidApp?: MobileAppRelease;
  socialLinks?: SocialLinks;
}) {
  const pathname = usePathname() ?? '/';

  if (isFullscreenRoute(pathname)) {
    return (
      <>
        <AuthReturnRelay />
        {children}
      </>
    );
  }

  if (isAuthRoute(pathname)) {
    return (
      <>
        <AuthReturnRelay />
        <AuthBrandBar />
        <main className="flex-1">{children}</main>
      </>
    );
  }

  return (
    <>
      <AuthReturnRelay />
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter androidApp={androidApp} socialLinks={socialLinks} />
    </>
  );
}
