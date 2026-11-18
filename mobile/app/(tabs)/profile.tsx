import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { AppHeader } from '@/components/app-header';
import { Avatar } from '@/components/rating';
import { Screen } from '@/components/screen';
import { Badge, Button, Card, Divider, KeyValue, SectionHeader } from '@/components/ui';
import { webUrl } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/auth-context';
import { APP_VERSION, SUPPORT_EMAIL } from '@/lib/config';
import { formatMoney } from '@/lib/format';
import { colors, radius, spacing, typography } from '@/lib/theme';

export default function ProfileScreen() {
  const { me, user, connection, signOut, refresh } = useAuth();
  const [busy, setBusy] = useState(false);

  const emailVerified = me?.verification.email.verified ?? user?.emailVerified ?? false;
  const phoneVerified = me?.verification.phone.verified ?? user?.phoneVerified ?? false;
  const role = user?.role ?? 'customer';
  const maskedKey = connection.apiKey
    ? `${connection.apiKey.slice(0, 8)}••••${connection.apiKey.slice(-4)}`
    : 'not set';

  const handleSignOut = () => {
    Alert.alert('Sign out?', 'You will need your password to sign back in.', [
      { text: 'Stay', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
    ]);
  };

  return (
    <Screen scroll>
      <AppHeader
        title="Profile"
        subtitle="Account, verification and app settings"
        right={
          <Pressable
            style={styles.iconButton}
            onPress={async () => {
              setBusy(true);
              await refresh().catch(() => undefined);
              setBusy(false);
            }}
            accessibilityLabel="Refresh profile"
          >
            <Feather name="refresh-cw" size={15} color={colors.navy} />
          </Pressable>
        }
      />

      <Card style={styles.identityCard}>
        <View style={styles.identityRow}>
          <Avatar name={user?.name ?? 'Guest'} url={user?.avatarUrl} size={66} />
          <View style={styles.identityText}>
            <Text style={styles.name}>{user?.name ?? 'Guest'}</Text>
            <Text style={styles.email}>{user?.email ?? '—'}</Text>
            <Badge
              label={role.charAt(0).toUpperCase() + role.slice(1)}
              tone={role === 'admin' ? 'danger' : role === 'professional' ? 'info' : 'neutral'}
              icon={role === 'admin' ? 'key' : role === 'professional' ? 'briefcase' : 'user'}
            />
          </View>
        </View>

        <Divider />
        <KeyValue label="Mobile number" value={user?.phone || '—'} />
        <KeyValue label="Wallet balance" value={formatMoney(me?.wallet.balanceCents ?? 0, me?.flags.defaultCurrency ?? 'USD')} />
      </Card>

      <Card style={styles.card}>
        <SectionHeader
          title="Verification"
          subtitle="Both checks are required before booking"
          action={
            <Badge
              label={emailVerified && phoneVerified ? 'Fully verified' : 'Action needed'}
              tone={emailVerified && phoneVerified ? 'verified' : 'warning'}
            />
          }
        />
        <VerificationRow icon="mail" label="Email" value={me?.verification.email.value ?? '—'} verified={emailVerified} />
        <VerificationRow icon="smartphone" label="Mobile" value={me?.verification.phone.value ?? '—'} verified={phoneVerified} />
        {!(emailVerified && phoneVerified) ? (
          <Button
            label="Verify now"
            icon="shield"
            onPress={() => router.push('/(auth)/verify')}
          />
        ) : null}
      </Card>

      <Card style={styles.card}>
        <SectionHeader title="Deployment" subtitle="Mobile API connection used by this build" />
        <KeyValue label="API origin" value={connection.origin} />
        <KeyValue label="API key" value={maskedKey} />
        <View style={styles.rowActions}>
          <Button
            label="Change connection"
            variant="secondary"
            icon="sliders"
            style={styles.flex}
            onPress={() => router.push('/connection')}
          />
          <Button
            label={busy ? 'Refreshing…' : 'Test'}
            variant="secondary"
            icon="activity"
            style={styles.flex}
            loading={busy}
            onPress={async () => {
              setBusy(true);
              await refresh().catch(() => undefined);
              setBusy(false);
            }}
          />
        </View>
      </Card>

      <Card style={styles.card}>
        <SectionHeader title="Web account" subtitle="Manage the full profile on the website" />
        <View style={styles.linkList}>
          <LinkRow icon="user" label="Edit contact details" url={webUrl('/customer')} />
          <LinkRow icon="shield" label="Security & two-step authentication" url={webUrl('/customer')} />
          <LinkRow icon="file-text" label="Booking history" url={webUrl('/customer')} />
        </View>
      </Card>

      <Card style={styles.card}>
        <SectionHeader title="About" />
        <KeyValue label="App version" value={APP_VERSION} />
        <KeyValue label="Support" value={SUPPORT_EMAIL} />
        <KeyValue label="Docs" value="mobile api Guide.md · mobile app prompt.md" />
      </Card>

      <Button label="Sign out" variant="danger" icon="log-out" onPress={handleSignOut} />
    </Screen>
  );
}

function VerificationRow({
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
        <Feather name={icon} size={14} color={colors.navy} />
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

function LinkRow({
  icon,
  label,
  url,
}: {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  url: string;
}) {
  return (
    <Pressable
      style={styles.linkRow}
      onPress={() => void WebBrowser.openBrowserAsync(url)}
      accessibilityRole="link"
      accessibilityLabel={label}
    >
      <Feather name={icon} size={14} color={colors.blue} />
      <Text style={styles.linkLabel}>{label}</Text>
      <Feather name="chevron-right" size={15} color={colors.faint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  iconButton: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityCard: { gap: spacing.md },
  identityRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  identityText: { flex: 1, gap: 3 },
  name: { ...typography.title, fontSize: 19, color: colors.navy },
  email: { ...typography.caption, color: colors.muted },
  card: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1, gap: 1 },
  rowLabel: { ...typography.micro, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.4 },
  rowValue: { ...typography.caption, color: colors.navy },
  rowActions: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
  linkList: { gap: 2 },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  linkLabel: { ...typography.caption, color: colors.navy, flex: 1 },
});
