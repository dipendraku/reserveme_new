import { Redirect, router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { BrandSplash } from '@/components/brand-splash';
import { Button, KeyValue } from '@/components/ui';
import { Screen } from '@/components/screen';
import { useAuth } from '@/lib/auth/auth-context';
import { MOBILE_API_PREFIX } from '@/lib/config';
import { homeRouteForRole } from '@/lib/routing';
import { colors, radius, spacing, typography } from '@/lib/theme';

/**
 * Boot gate: restores the stored session, verifies the deployment key and then
 * forwards to the right home for the signed-in role.
 */
export default function BootScreen() {
  const { status, user, bootError, connection, retryConnection } = useAuth();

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

    const hint =
      status === 'disabled'
        ? 'An administrator can re-enable access in the web console under Settings → Mobile App.'
        : status === 'invalidKey'
          ? 'Generate a new key in Settings → Mobile App on the deployment you are pointing at, then update the connection settings.'
          : 'On a physical device use your computer\'s LAN address (for example http://192.168.1.20:3000), allow inbound TCP 3000 through the firewall, and keep both devices on the same Wi-Fi.';

    return (
      <Screen padded={false}>
        <View style={styles.container}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>
            {bootError ?? 'The app could not reach the ReserveMe API.'}
          </Text>

          <View style={styles.targetCard}>
            <KeyValue label="API origin" value={connection.origin} />
            <KeyValue label="Endpoint" value={`${MOBILE_API_PREFIX}/health`} />
            <KeyValue
              label="API key"
              value={
                connection.apiKey
                  ? `${connection.apiKey.slice(0, 8)}••••${connection.apiKey.slice(-4)}`
                  : 'not set'
              }
            />
          </View>

          <Text style={styles.hint}>{hint}</Text>

          <View style={styles.actions}>
            <Button
              label="Try again"
              icon="refresh-cw"
              onPress={() => void retryConnection()}
            />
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
  targetCard: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  hint: { ...typography.caption, color: colors.muted, lineHeight: 18 },
  actions: { gap: spacing.sm, marginTop: spacing.lg },
});
