'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAppSession } from '@/components/app-providers';
import { BrandLogo } from '@/components/brand-logo';
import type { UserRole } from '@/lib/types';

export interface WorkspaceNavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  badgeCount?: number;
}

interface WorkspaceShellProps {
  role: UserRole;
  roleTitle: string;
  userName: string;
  userSubtitle: string;
  navItems: WorkspaceNavItem[];
  activeTab: string;
  onTabChange: (id: string) => void;
  primaryAction?: React.ReactNode;
  children: React.ReactNode;
}

const ROLE_TARGETS: { role: UserRole; label: string; href: string }[] = [
  { role: 'customer', label: 'Customer', href: '/customer' },
  { role: 'professional', label: 'Professional', href: '/dashboard' },
  { role: 'admin', label: 'Admin', href: '/admin' },
];

export function WorkspaceShell({
  role,
  roleTitle,
  userName,
  userSubtitle,
  navItems,
  activeTab,
  onTabChange,
  primaryAction,
  children,
}: WorkspaceShellProps) {
  const router = useRouter();
  const { switchRole } = useAppSession();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const activeLabel = navItems.find((n) => n.id === activeTab)?.label ?? 'Overview';

  const handleSwitch = async (targetRole: UserRole, href: string) => {
    if (targetRole === role) return;
    await switchRole(targetRole);
    router.push(href);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <div className="border-b border-slate-200 pb-4">
          <div className="flex items-center gap-2">
            <BrandLogo size={24} />
            <p className="text-xs font-semibold tracking-wider text-[#0E63B0] uppercase">
              {roleTitle}
            </p>
          </div>
          <p className="mt-2 truncate text-base font-semibold text-[#0A1628]">{userName}</p>
          <p className="truncate text-xs text-slate-500">{userSubtitle}</p>
        </div>

        <nav className="mt-4 space-y-1" aria-label={`${roleTitle} navigation`}>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onTabChange(item.id);
                  setSidebarOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[#0A1628] text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-[#0A1628]'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon
                    className={`size-4 shrink-0 ${isActive ? 'text-sky-300' : 'text-slate-400'}`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                  <span
                    className={`ml-2 font-mono text-xs tabular-nums ${
                      isActive ? 'text-sky-200' : 'text-slate-500'
                    }`}
                  >
                    {item.badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Switch Workspace Portal */}
      <div className="mt-6 border-t border-slate-200 pt-4">
        <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
          Switch Dashboard
        </p>
        <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
          {ROLE_TARGETS.map((item) => (
            <button
              key={item.role}
              type="button"
              onClick={() => void handleSwitch(item.role, item.href)}
              className={`rounded-md py-1.5 text-[11px] font-semibold transition-colors ${
                role === item.role
                  ? 'bg-white text-[#0A1628] shadow-xs'
                  : 'text-slate-600 hover:text-[#0A1628]'
              }`}
            >
              {item.label === 'Professional' ? 'Pro' : item.label}
            </button>
          ))}
        </div>
        <Link
          href="/find-pro"
          className="mt-3 block text-xs font-medium text-[#0E63B0] hover:underline"
        >
          ← Back to Specialists Map
        </Link>
      </div>
    </div>
  );

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#F8FAFC]">
      <div className="mx-auto flex max-w-[1440px]">
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:block">
          <div className="sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto">
            {sidebarContent}
          </div>
        </aside>

        {/* Mobile Sidebar Drawer */}
        {sidebarOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-[#0A1628]/40"
              onClick={() => setSidebarOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-10 w-64 bg-white shadow-xl">
              <div className="flex justify-end p-2">
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  aria-label="Close workspace navigation"
                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                >
                  <X className="size-4" />
                </button>
              </div>
              {sidebarContent}
            </div>
          </div>
        )}

        {/* Main Viewport */}
        <div className="min-w-0 flex-1">
          {/* Top Breadcrumb Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 py-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open workspace navigation"
                className="inline-flex size-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden"
              >
                <Menu className="size-4" />
              </button>
              <div className="text-sm text-slate-500">
                <span>Workspace</span>
                <span className="mx-2 text-slate-300">/</span>
                <span>{roleTitle}</span>
                <span className="mx-2 text-slate-300">/</span>
                <span className="font-semibold text-[#0A1628]">{activeLabel}</span>
              </div>
            </div>
            {primaryAction && <div className="shrink-0">{primaryAction}</div>}
          </div>

          <div className="p-4 sm:p-6 lg:p-8">{children}</div>
        </div>
      </div>
    </div>
  );
}
