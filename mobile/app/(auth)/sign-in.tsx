import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BrandWordmark } from '@/components/brand-logo';
import { Screen } from '@/components/screen';
import { Card, Field, SectionHeader } from '@/components/ui';
import { Button } from '@/components/ui';
import { useAuth } from '@/lib/auth/auth-context';
import { DEMO_ACCOUNTS, DEMO_PASSWORD_HINT } from '@/lib/config';
import { homeRouteForRole } from '@/lib/routing';
import { colors, radius, spacing, typography } from '@/lib/theme';

const highlights = [
  { icon: 'shield' as const, label: 'Verified specialists only' },
  { icon: 'clock' as const, label: 'Live queue & average wait' },
  { icon: 'calendar' as const, label: 'Instant confirmed bookings' },
];

export default function SignInScreen() {
  const { status, user, signIn, bootError } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reveal, setReveal] = useState(false);

  if (status === 'signedIn') {
    return <Redirect href={homeRouteForRole(user?.role)} />;
  }

  const submit = async () => {
    if (!email.trim() || !password) {
      setError('Enter your email and password to continue.');
      return;
    }
    setBusy(true);
    setError(null);
    const result = await signIn(email, password);
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? 'Sign in failed.');
      return;
    }
    router.replace(result.verificationRequired ? '/(auth)/verify' : homeRouteForRole(result.role));
  };

  const connectionIssue =
    status === 'disabled' || status === 'invalidKey' || status === 'unreachable' ? bootError : null;

  return (
    <Screen scroll padded={false} keyboardAware edges={['top', 'left', 'right']}>
      <LinearGradient
        colors={['#0A1628', '#0E3D6B', '#0E63B0']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}
      >
        <BrandWordmark size={40} onDark showTagline />
        <Text style={styles.headline}>Book trusted local services in seconds.</Text>
        <View style={styles.highlightList}>
          {highlights.map((item) => (
            <View key={item.label} style={styles.highlight}>
              <View style={styles.highlightIcon}>
                <Feather name={item.icon} size={13} color="#7DD3FC" />
              </View>
              <Text style={styles.highlightLabel}>{item.label}</Text>
            </View>
          ))}
        </View>
      </LinearGradient>

      <View style={styles.body}>
        <Card style={styles.formCard}>
          <SectionHeader title="Sign in" subtitle="Use your ReserveMe account credentials" />

          <Field
            label="Email address"
            icon="mail"
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            textContentType="emailAddress"
          />

          <Field
            label="Password"
            icon="lock"
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            secureTextEntry={!reveal}
            autoCapitalize="none"
            textContentType="password"
            trailing={
              <Pressable onPress={() => setReveal((v) => !v)} accessibilityLabel="Toggle password">
                <Feather name={reveal ? 'eye-off' : 'eye'} size={16} color={colors.faint} />
              </Pressable>
            }
          />

          {error ? (
            <View style={styles.errorBox}>
              <Feather name="alert-circle" size={14} color={colors.danger} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {connectionIssue ? (
            <View style={styles.warnBox}>
              <Feather name="wifi-off" size={14} color={colors.warning} />
              <Text style={styles.warnText}>{connectionIssue}</Text>
            </View>
          ) : null}

          <Button label="Sign in" icon="arrow-right" onPress={() => void submit()} loading={busy} />

          <Pressable onPress={() => router.push('/connection')} style={styles.linkRow}>
            <Feather name="sliders" size={13} color={colors.blue} />
            <Text style={styles.linkText}>API connection settings</Text>
          </Pressable>
        </Card>

        <Card style={styles.demoCard}>
          <Text style={styles.demoTitle}>Demo accounts</Text>
          <Text style={styles.demoHint}>Password for every demo account: {DEMO_PASSWORD_HINT}</Text>
          <View style={styles.demoRow}>
            {DEMO_ACCOUNTS.map((account) => (
              <Pressable
                key={account.email}
                style={styles.demoChip}
                onPress={() => {
                  setEmail(account.email);
                  setPassword(DEMO_PASSWORD_HINT);
                  setError(null);
                }}
              >
                <Text style={styles.demoChipRole}>{account.role}</Text>
                <Text style={styles.demoChipEmail}>{account.email}</Text>
              </Pressable>
            ))}
          </View>
        </Card>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xxl,
    paddingBottom: spacing.xxl,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    gap: spacing.lg,
  },
  headline: { ...typography.display, fontSize: 26, color: '#FFFFFF', lineHeight: 32 },
  highlightList: { gap: spacing.sm },
  highlight: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  highlightIcon: {
    width: 24,
    height: 24,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(125,211,252,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  highlightLabel: { ...typography.caption, color: 'rgba(255,255,255,0.86)' },
  body: { padding: spacing.lg, gap: spacing.md },
  formCard: { gap: spacing.md },
  errorBox: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'flex-start',
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  errorText: { ...typography.caption, color: colors.danger, flex: 1, lineHeight: 18 },
  warnBox: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'flex-start',
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  warnText: { ...typography.caption, color: colors.warning, flex: 1, lineHeight: 18 },
  linkRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingTop: 2 },
  linkText: { ...typography.micro, color: colors.blue },
  demoCard: { gap: spacing.sm },
  demoTitle: { ...typography.label, color: colors.navy },
  demoHint: { ...typography.micro, color: colors.muted, fontWeight: '500' },
  demoRow: { gap: spacing.sm },
  demoChip: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 1,
  },
  demoChipRole: { ...typography.micro, color: colors.blue },
  demoChipEmail: { ...typography.caption, color: colors.navy },
});
