'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronDown, LogOut, Menu, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { BrandLogo } from '@/components/brand-logo';
import { useAppSession } from '@/components/app-providers';
import type { UserRole } from '@/lib/types';

export interface WorkspaceNavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  badgeCount?: number;
  /** Optional sidebar group heading rendered above the first item that declares it. */
  group?: string;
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

interface NavGroup {
  name: string;
  items: WorkspaceNavItem[];
}

export function WorkspaceShell({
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
  const { logout } = useAppSession();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());

  const activeLabel = navItems.find((n) => n.id === activeTab)?.label ?? 'Overview';

  const { groups, ungrouped } = useMemo(() => {
    const grouped: NavGroup[] = [];
    const topLevel: WorkspaceNavItem[] = [];
    // `group` is a heading marker: it applies to every following item until the next marker.
    let currentGroup: NavGroup | null = null;

    for (const item of navItems) {
      if (item.group) {
        let group = grouped.find((g) => g.name === item.group);
        if (!group) {
          group = { name: item.group, items: [] };
          grouped.push(group);
        }
        currentGroup = group;
      }

      if (currentGroup) {
        currentGroup.items.push(item);
      } else {
        topLevel.push(item);
      }
    }

    return { groups: grouped, ungrouped: topLevel };
  }, [navItems]);

  const toggleGroup = (name: string) => {
    setCollapsedGroups((previous) => {
      const next = new Set(previous);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      router.push('/login');
      router.refresh();
      setLoggingOut(false);
    }
  };

  const renderNavButton = (item: WorkspaceNavItem) => {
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
            ? 'bg-sky-100 text-[#0E63B0]'
            : 'text-slate-600 hover:bg-sky-50 hover:text-[#0E63B0]'
        }`}
      >
        <span className="flex items-center gap-2.5 truncate">
          <Icon className={`size-4 shrink-0 ${isActive ? 'text-[#0E63B0]' : 'text-slate-400'}`} />
          <span className="truncate">{item.label}</span>
        </span>
        {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
          <span
            className={`ml-2 rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
              isActive ? 'bg-sky-200/70 text-[#0E63B0]' : 'bg-slate-100 text-slate-500'
            }`}
          >
            {item.badgeCount}
          </span>
        )}
      </button>
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <div className="border-b border-sky-100 pb-4">
          <div className="flex items-center gap-2">
            <BrandLogo size={24} />
            <p className="text-xs font-semibold tracking-wider text-[#0E63B0] uppercase">
              {roleTitle}
            </p>
          </div>
          <p className="mt-2 truncate text-base font-semibold text-[#0A1628]">{userName}</p>
          <p className="truncate text-xs text-slate-500">{userSubtitle}</p>
        </div>

        <nav className="mt-3 space-y-1" aria-label={`${roleTitle} navigation`}>
          {ungrouped.map(renderNavButton)}

          {groups.map((group) => {
            const collapsed = collapsedGroups.has(group.name);
            return (
              <div key={group.name} className="pt-1">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.name)}
                  aria-expanded={!collapsed}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-[10px] font-semibold tracking-wider text-slate-500 uppercase hover:bg-sky-50 hover:text-[#0E63B0]"
                >
                  <span>{group.name}</span>
                  <ChevronDown
                    className={`size-3.5 transition-transform ${collapsed ? '-rotate-90' : ''}`}
                  />
                </button>
                {!collapsed && (
                  <div className="mt-0.5 space-y-1 pl-1">{group.items.map(renderNavButton)}</div>
                )}
              </div>
            );
          })}
        </nav>
      </div>

      <div className="mt-6 space-y-3 border-t border-sky-100 pt-4">
        <Link
          href="/find-pro"
          className="block text-xs font-medium text-[#0E63B0] hover:underline"
        >
          ← Back to Specialists Map
        </Link>
        <button
          type="button"
          onClick={() => void handleLogout()}
          disabled={loggingOut}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
        >
          <LogOut className="size-3.5" />
          <span>{loggingOut ? 'Signing out…' : 'Logout'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <div className="mx-auto flex max-w-[1440px]">
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 border-r border-sky-100 bg-[#F0F7FF] lg:block">
          <div className="sticky top-0 h-screen overflow-y-auto">{sidebarContent}</div>
        </aside>

        {/* Mobile Sidebar Drawer */}
        {sidebarOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-[#0A1628]/40"
              onClick={() => setSidebarOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-10 flex w-64 flex-col bg-[#F0F7FF] shadow-xl">
              <div className="flex justify-end p-2">
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  aria-label="Close workspace navigation"
                  className="rounded-lg p-2 text-slate-500 hover:bg-sky-100"
                >
                  <X className="size-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto">{sidebarContent}</div>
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
