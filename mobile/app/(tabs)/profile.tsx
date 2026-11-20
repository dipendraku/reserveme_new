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
          <Pressable
            onPress={() => router.push('/profile-edit')}
            accessibilityLabel="Edit profile"
            style={styles.editButton}
          >
            <Feather name="edit-3" size={14} color={colors.navy} />
          </Pressable>
        </View>

        <Divider />
        <KeyValue label="Mobile number" value={user?.phone || '—'} />
        <KeyValue label="Address" value={[user?.city, user?.state].filter(Boolean).join(', ') || '—'} />
        <KeyValue label="Wallet balance" value={formatMoney(me?.wallet.balanceCents ?? 0, me?.flags.defaultCurrency ?? 'USD')} />
      </Card>

      <Card style={styles.card}>
        <SectionHeader title="Profile & account" subtitle="Everything here updates your account instantly" />
        <View style={styles.linkList}>
          <ActionRow
            icon="user"
            label="Edit profile details"
            hint="Name, phone, address and photo"
            onPress={() => router.push('/profile-edit')}
          />
          <ActionRow
            icon="lock"
            label="Change password"
            hint="Keep your account secure"
            onPress={() => router.push('/change-password')}
          />
          <ActionRow
            icon="credit-card"
            label="Payment methods"
            hint={`${me?.wallet.paymentMethods.length ?? 0} saved`}
            onPress={() => router.push('/payment-methods')}
          />
        </View>
      </Card>

      <Card style={styles.card}>
        <SectionHeader
          title="Verification"
          subtitle={
            me?.verification.mode === 'either'
              ? 'Verify one contact (email or mobile) to book'
              : 'Both checks are required before booking'
          }
          action={
            <Badge
              label={me?.verification.satisfied ? 'Ready to book' : 'Action needed'}
              tone={me?.verification.satisfied ? 'verified' : 'warning'}
            />
          }
        />
        <VerificationRow icon="mail" label="Email" value={me?.verification.email.value ?? '—'} verified={emailVerified} />
        <VerificationRow icon="smartphone" label="Mobile" value={me?.verification.phone.value ?? '—'} verified={phoneVerified} />
        {me?.verification.satisfied === false ? (
          <Button
            label="Verify now"
            icon="shield"
            onPress={() => router.push('/(auth)/verify')}
          />
        ) : null}
      </Card>

      <Card style={styles.card}>
        <SectionHeader title="App & web" subtitle="Connection used by this build" />
        <View style={styles.linkList}>
          <ActionRow
            icon="sliders"
            label="API connection settings"
            hint={connection.origin}
            onPress={() => router.push('/connection')}
          />
          <ActionRow
            icon="globe"
            label="Open the web console"
            hint="Manage bookings, security and history"
            onPress={() => void WebBrowser.openBrowserAsync(webUrl('/customer'))}
          />
          <ActionRow
            icon="refresh-cw"
            label={busy ? 'Refreshing…' : 'Refresh account data'}
            hint="Pull the latest verification state"
            onPress={async () => {
              setBusy(true);
              await refresh().catch(() => undefined);
              setBusy(false);
            }}
          />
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

function ActionRow({
  icon,
  label,
  hint,
  onPress,
}: {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  hint?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={styles.linkRow}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <View style={styles.rowIcon}>
        <Feather name={icon} size={14} color={colors.navy} />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.linkLabel}>{label}</Text>
        {hint ? (
          <Text style={styles.rowValue} numberOfLines={1}>
            {hint}
          </Text>
        ) : null}
      </View>
      <Feather name="chevron-right" size={15} color={colors.faint} />
    </Pressable>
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
  editButton: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
