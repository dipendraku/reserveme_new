import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Button, Card, Field, SectionHeader } from '@/components/ui';
import { useAuth } from '@/lib/auth/auth-context';
import { DEFAULT_API_KEY, DEFAULT_API_ORIGIN, MOBILE_API_PREFIX } from '@/lib/config';
import { colors, radius, spacing, typography } from '@/lib/theme';

/** Returns to the previous screen, or the boot gate when opened from a deep link. */
function leaveScreen() {
  if (router.canGoBack()) {
    router.back();
    return;
  }
  router.replace('/');
}

/**
 * Runtime connection editor — lets a build point at any ReserveMe deployment and
 * paste the key generated in Admin → Settings → Mobile App.
 */
export default function ConnectionScreen() {
  const { connection, updateConnection, resetConnection, status, bootError } = useAuth();
  const [origin, setOrigin] = useState(connection.origin);
  const [apiKey, setApiKey] = useState(connection.apiKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!/^https?:\/\//i.test(origin.trim())) {
      setError('The API origin must start with http:// or https://');
      return;
    }
    if (!apiKey.trim()) {
      setError('Paste the mobile API key generated in the admin console.');
      return;
    }
    setBusy(true);
    setError(null);
    await updateConnection({ origin, apiKey });
    setBusy(false);
    leaveScreen();
  };

  return (
    <Screen scroll edges={['bottom', 'left', 'right']}>
      <Card style={styles.card}>
        <SectionHeader
          title="Deployment connection"
          subtitle="Generated in the web console under Settings → Mobile App"
        />
        <Field
          label="API origin"
          icon="globe"
          value={origin}
          onChangeText={setOrigin}
          placeholder="https://app.reserveme.org"
          autoCapitalize="none"
          keyboardType="url"
          hint={`Endpoints live under ${MOBILE_API_PREFIX}`}
        />
        <Field
          label="API key"
          icon="key"
          value={apiKey}
          onChangeText={setApiKey}
          placeholder="mob_…"
          autoCapitalize="none"
          secureTextEntry={false}
          hint="Sent as the x-api-key header on every request"
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {bootError && !error ? <Text style={styles.warn}>{bootError}</Text> : null}

        <Button label="Save & test connection" icon="check" loading={busy} onPress={() => void save()} />
        <View style={styles.actions}>
          <Button
            label="Restore build defaults"
            variant="secondary"
            icon="rotate-ccw"
            onPress={() => {
              setOrigin(DEFAULT_API_ORIGIN);
              setApiKey(DEFAULT_API_KEY);
            }}
          />
          <Button
            label="Forget saved connection"
            variant="ghost"
            icon="trash-2"
            onPress={() => {
              void resetConnection();
              leaveScreen();
            }}
          />
        </View>
      </Card>

      <Card style={styles.helpCard}>
        <View style={styles.helpRow}>
          <Feather name="info" size={14} color={colors.blue} />
          <Text style={styles.helpText}>
            For a physical device on the same network use your machine's LAN address, e.g.
            http://192.168.1.20:3000. The Android emulator reaches the host at http://10.0.2.2:3000.
          </Text>
        </View>
        <View style={styles.helpRow}>
          <Feather name="shield" size={14} color={colors.teal} />
          <Text style={styles.helpText}>
            Current status: {status === 'signedIn' ? 'healthy' : status}. Keys are stored in the
            device keychain and can be revoked at any time from the admin console.
          </Text>
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md, marginTop: spacing.md },
  error: { ...typography.micro, color: colors.danger },
  warn: { ...typography.micro, color: colors.warning },
  actions: { gap: spacing.sm },
  helpCard: { gap: spacing.sm, backgroundColor: colors.blueSoft, borderColor: '#CFE2F5' },
  helpRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  helpText: { ...typography.micro, color: colors.blueDark, flex: 1, lineHeight: 17, fontWeight: '500' },
  badge: { borderRadius: radius.pill },
});
