import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Badge, Button, Card, SectionHeader } from '@/components/ui';
import { webUrl } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/auth-context';
import { homeRouteForRole } from '@/lib/routing';
import { colors, radius, spacing, typography } from '@/lib/theme';

/**
 * Booking is only allowed once the customer satisfies the admin's verification
 * policy (one verified contact, or both) — the API enforces it, and this screen
 * explains and resolves it.
 */
export default function VerifyScreen() {
  const { me, user, refresh, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const emailVerified = me?.verification.email.verified ?? user?.emailVerified ?? false;
  const phoneVerified = me?.verification.phone.verified ?? user?.phoneVerified ?? false;
  const eitherMode = me?.verification.mode === 'either';

  const openWeb = async () => {
    setMessage(null);
    await WebBrowser.openBrowserAsync(webUrl('/verify'), {
      presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
    });
  };

  const recheck = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await refresh();
      setMessage('Verification status refreshed.');
    } catch {
      setMessage('Could not reach the server. Try again in a moment.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.header}>
        <View style={styles.iconBadge}>
          <Feather name="shield" size={20} color={colors.blue} />
        </View>
        <Text style={styles.title}>Verification required</Text>
        <Text style={styles.subtitle}>
          ReserveMe only lets verified customers book services.{' '}
          {eitherMode
            ? 'Verify your email address or your mobile number to unlock booking.'
            : 'Verify both your email address and mobile number to unlock booking.'}
        </Text>
      </View>

      <Card style={styles.statusCard}>
        <SectionHeader
          title="Your verification"
          subtitle={eitherMode ? 'One check is enough' : 'Both checks are required'}
        />
        <StatusRow
          icon="mail"
          label="Email address"
          value={me?.verification.email.value ?? user?.email ?? '—'}
          verified={emailVerified}
        />
        <StatusRow
          icon="smartphone"
          label="Mobile number"
          value={me?.verification.phone.value ?? user?.phone ?? '—'}
          verified={phoneVerified}
        />
        {!me?.verification.smsEnabled ? (
          <Text style={styles.note}>
            SMS delivery is currently disabled by the administrator. Contact support if you cannot
            receive a code.
          </Text>
        ) : null}
      </Card>

      {message ? <Text style={styles.message}>{message}</Text> : null}

      <View style={styles.actions}>
        <Button label="Open verification page" icon="external-link" onPress={() => void openWeb()} />
        <Button
          label="I've verified — refresh status"
          icon="refresh-cw"
          variant="secondary"
          loading={busy}
          onPress={() => void recheck()}
        />
      </View>

      <Card style={styles.tipCard}>
        <View style={styles.tipRow}>
          <Feather name="info" size={14} color={colors.blue} />
          <Text style={styles.tipText}>
            Codes arrive by email and SMS from the ReserveMe web app. Keep this app open and tap
            refresh once both show as verified.
          </Text>
        </View>
      </Card>

      <Button
        label={me?.verification.satisfied !== false ? 'Continue' : 'Browse while you verify'}
        variant="ghost"
        icon="arrow-right"
        onPress={() => router.replace(homeRouteForRole(user?.role))}
      />
      <Button label="Sign out" variant="ghost" icon="log-out" onPress={() => void signOut()} />
    </Screen>
  );
}

function StatusRow({
  icon,
  label,
  value,
  verified,
}: {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  value: string;
  verified: boolean;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowIcon}>
        <Feather name={icon} size={15} color={colors.navy} />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowLabel}>{label}</Text>
        <Text style={styles.rowValue} numberOfLines={1}>
          {value}
        </Text>
      </View>
      <Badge
        label={verified ? 'Verified' : 'Pending'}
        tone={verified ? 'verified' : 'warning'}
        icon={verified ? 'check-circle' : 'alert-circle'}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.sm, paddingTop: spacing.lg },
  iconBadge: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { ...typography.display, fontSize: 24, color: colors.navy },
  subtitle: { ...typography.caption, color: colors.body, lineHeight: 19 },
  statusCard: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowIcon: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowText: { flex: 1, gap: 1 },
  rowLabel: { ...typography.micro, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.4 },
  rowValue: { ...typography.caption, color: colors.navy },
  note: { ...typography.micro, color: colors.warning, lineHeight: 16 },
  message: { ...typography.caption, color: colors.success, textAlign: 'center' },
  actions: { gap: spacing.sm },
  tipCard: { backgroundColor: colors.blueSoft, borderColor: '#CFE2F5' },
  tipRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  tipText: { ...typography.micro, color: colors.blueDark, flex: 1, lineHeight: 17, fontWeight: '500' },
});
