import type { UserRole } from '@/lib/api/types';

/**
 * Landing route per role — customers discover, professionals land in their
 * cockpit and admins land on the marketplace overview.
 */
export function homeRouteForRole(role: UserRole | undefined): '/(tabs)/discover' | '/(tabs)/workspace' | '/(tabs)/overview' {
  if (role === 'professional') return '/(tabs)/workspace';
  if (role === 'admin') return '/(tabs)/overview';
  return '/(tabs)/discover';
}
