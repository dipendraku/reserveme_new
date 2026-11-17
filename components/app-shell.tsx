'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';

const FULLSCREEN_ROUTES = ['/admin', '/dashboard', '/customer'];

function isFullscreenRoute(pathname: string): boolean {
  return FULLSCREEN_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

/**
 * Renders the site header/footer on public pages and hides them on the
 * full-screen workspace dashboards (admin, professional, customer).
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const fullscreen = isFullscreenRoute(pathname ?? '/');

  if (fullscreen) {
    return <>{children}</>;
  }

  return (
    <>
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </>
  );
}
