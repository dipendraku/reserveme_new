import { Redirect, router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { BrandSplash } from '@/components/brand-splash';
import { Button } from '@/components/ui';
import { Screen } from '@/components/screen';
import { useAuth } from '@/lib/auth/auth-context';
import { homeRouteForRole } from '@/lib/routing';
import { colors, spacing, typography } from '@/lib/theme';

/**
 * Boot gate: restores the stored session, verifies the deployment key and then
 * forwards to the right home for the signed-in role.
 */
export default function BootScreen() {
  const { status, user, bootError, refresh } = useAuth();

  if (status === 'booting') return <BrandSplash />;

  if (status === 'signedIn') {
    return <Redirect href={homeRouteForRole(user?.role)} />;
  }

  if (status === 'disabled' || status === 'invalidKey' || status === 'unreachable') {
    const title =
      status === 'disabled'
        ? 'Mobile access is switched off'
        : status === 'invalidKey'
          ? 'API key not accepted'
          : 'Server unreachable';

    return (
      <Screen padded={false}>
        <View style={styles.container}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>
            {bootError ??
              'The app could not reach the ReserveMe API. Check the connection settings and try again.'}
          </Text>
          {status === 'disabled' ? (
            <Text style={styles.hint}>
              An administrator can re-enable access in the web console under Settings → Mobile App.
            </Text>
          ) : null}
          <View style={styles.actions}>
            <Button label="Try again" icon="refresh-cw" onPress={() => void refresh().catch(() => undefined)} />
            <Button
              label="API connection settings"
              icon="settings"
              variant="secondary"
              onPress={() => router.push('/connection')}
            />
          </View>
        </View>
      </Screen>
    );
  }

  return <Redirect href="/(auth)/sign-in" />;
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', gap: spacing.md, padding: spacing.xl },
  title: { ...typography.display, color: colors.navy },
  message: { ...typography.body, color: colors.body, lineHeight: 21 },
  hint: { ...typography.caption, color: colors.muted, lineHeight: 18 },
  actions: { gap: spacing.sm, marginTop: spacing.lg },
});
