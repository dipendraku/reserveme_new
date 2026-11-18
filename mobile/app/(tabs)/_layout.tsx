import { Feather } from '@expo/vector-icons';
import { Redirect, Tabs } from 'expo-router';
import { Platform } from 'react-native';

import { BrandSplash } from '@/components/brand-splash';
import { useAuth } from '@/lib/auth/auth-context';
import { colors } from '@/lib/theme';

/** `tabBarIcon` hands us a ColorValue; Feather only accepts strings. */
function iconColor(value: unknown): string {
  return typeof value === 'string' ? value : colors.navy;
}

/**
 * One app, three roles: tabs are gated by the signed-in account so customers,
 * professionals and admins each get the navigation that matches their job.
 */
export default function TabsLayout() {
  const { user, status } = useAuth();
  const role = user?.role ?? 'customer';

  // Never render the signed-in shell without a session (e.g. after a restart).
  if (status === 'booting') return <BrandSplash />;
  if (status !== 'signedIn') return <Redirect href="/(auth)/sign-in" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.navy,
        tabBarInactiveTintColor: colors.faint,
        tabBarStyle: {
          backgroundColor: colors.card,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: Platform.OS === 'ios' ? 88 : 64,
          paddingTop: 6,
          paddingBottom: Platform.OS === 'ios' ? 28 : 8,
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        tabBarItemStyle: { gap: 2 },
      }}
    >
      <Tabs.Screen
        name="discover"
        options={{
          title: role === 'customer' ? 'Discover' : 'Marketplace',
          tabBarIcon: ({ color, focused }) => (
            <Feather name="compass" size={focused ? 21 : 19} color={iconColor(color)} />
          ),
        }}
      />
      <Tabs.Screen
        name="bookings"
        options={{
          title: 'Bookings',
          tabBarIcon: ({ color, focused }) => (
            <Feather name="calendar" size={focused ? 21 : 19} color={iconColor(color)} />
          ),
        }}
      />
      <Tabs.Screen
        name="workspace"
        options={{
          title: 'Cockpit',
          href: role === 'professional' ? undefined : null,
          tabBarIcon: ({ color, focused }) => (
            <Feather name="grid" size={focused ? 21 : 19} color={iconColor(color)} />
          ),
        }}
      />
      <Tabs.Screen
        name="overview"
        options={{
          title: 'Overview',
          href: role === 'admin' ? undefined : null,
          tabBarIcon: ({ color, focused }) => (
            <Feather name="bar-chart-2" size={focused ? 21 : 19} color={iconColor(color)} />
          ),
        }}
      />
      <Tabs.Screen
        name="share"
        options={{
          title: 'Share',
          href: role === 'customer' ? null : undefined,
          tabBarIcon: ({ color, focused }) => (
            <Feather name="share-2" size={focused ? 21 : 19} color={iconColor(color)} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, focused }) => (
            <Feather name="user" size={focused ? 21 : 19} color={iconColor(color)} />
          ),
        }}
      />
    </Tabs>
  );
}
