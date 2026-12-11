import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Badge, Button, Card, SectionHeader } from '@/components/ui';
import { api } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/auth-context';
import { homeRouteForRole } from '@/lib/routing';
import { colors, radius, spacing, typography } from '@/lib/theme';

type Channel = 'email' | 'phone';

/**
 * Verification happens inside the app: the same email/SMS codes the website
 * issues are requested and confirmed here, so the customer never has to leave
 * the app to unlock booking.
 */
export default function VerifyScreen() {
  const { me, user, refresh, signOut } = useAuth();
  const [channel, setChannel] = useState<Channel>('email');
  const [code, setCode] = useState('');
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const emailVerified = me?.verification.email.verified ?? user?.emailVerified ?? false;
  const phoneVerified = me?.verification.phone.verified ?? user?.phoneVerified ?? false;
  const eitherMode = me?.verification.mode === 'either';
  const phoneAvailable = me?.verification.smsConfigured === true;
  const target = channel === 'email' ? (me?.verification.email.value ?? user?.email ?? '') : (me?.verification.phone.value ?? user?.phone ?? '');
  const channelVerified = channel === 'email' ? emailVerified : phoneVerified;

  const sendCode = async () => {
    setSending(true);
    setMessage(null);
    setError(null);
    try {
      const result = await api.sendVerificationCode(channel);
      await refresh();
      setMessage(result.verification.satisfied ? 'Verified — booking is unlocked.' : `Code sent to ${target}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the code. Try again.');
    } finally {
      setSending(false);
    }
  };

  const submitCode = async () => {
    if (!/^\d{4,8}$/.test(code.trim())) {
      setError('Enter the numeric code from the message.');
      return;
    }
    setVerifying(true);
    setMessage(null);
    setError(null);
    try {
      await api.confirmVerificationCode(code.trim(), channel);
      await refresh();
      setCode('');
      setMessage(channel === 'email' ? 'Email verified.' : 'Mobile number verified.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That code was not accepted.');
    } finally {
      setVerifying(false);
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
        {!phoneAvailable ? (
          <Text style={styles.note}>
            SMS delivery is currently disabled by the administrator, so verify your email address.
          </Text>
        ) : null}
      </Card>

      <Card style={styles.codeCard}>
        <SectionHeader title="Verify in the app" subtitle="No need to open the website" />

        {phoneAvailable ? (
          <View style={styles.channelRow}>
            <ChannelChip
              label="Email"
              icon="mail"
              active={channel === 'email'}
              done={emailVerified}
              onPress={() => {
                setChannel('email');
                setCode('');
                setError(null);
                setMessage(null);
              }}
            />
            <ChannelChip
              label="Mobile"
              icon="smartphone"
              active={channel === 'phone'}
              done={phoneVerified}
              onPress={() => {
                setChannel('phone');
                setCode('');
                setError(null);
                setMessage(null);
              }}
            />
          </View>
        ) : null}

        <Text style={styles.targetLabel}>
          {channel === 'email' ? 'We email a 6-digit code to' : 'We text a 6-digit code to'}
        </Text>
        <Text style={styles.target} numberOfLines={1}>
          {target || '—'}
        </Text>

        <TextInput
          value={code}
          onChangeText={(value) => setCode(value.replace(/[^0-9]/g, '').slice(0, 8))}
          placeholder="000000"
          placeholderTextColor={colors.faint}
          keyboardType="number-pad"
          maxLength={8}
          style={styles.input}
          accessibilityLabel="Verification code"
          editable={!verifying && !sending}
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {message ? <Text style={styles.message}>{message}</Text> : null}

        <View style={styles.codeActions}>
          <Button
            label={channelVerified ? 'Send a new code' : 'Send code'}
            icon="send"
            variant="secondary"
            loading={sending}
            onPress={() => void sendCode()}
          />
          <Button
            label="Verify code"
            icon="check-circle"
            loading={verifying}
            disabled={code.length < 4}
            onPress={() => void submitCode()}
          />
        </View>
      </Card>

      <Card style={styles.tipCard}>
        <View style={styles.tipRow}>
          <Feather name="info" size={14} color={colors.blue} />
          <Text style={styles.tipText}>
            Codes are valid for a few minutes. Tap “Send code” again if it expires — the newest code
            is the only one that works.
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

function ChannelChip({
  label,
  icon,
  active,
  done,
  onPress,
}: {
  label: string;
  icon: keyof typeof Feather.glyphMap;
  active: boolean;
  done: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={[styles.chip, active && styles.chipActive]}
    >
      <Feather name={icon} size={13} color={active ? '#FFFFFF' : colors.body} />
      <Text style={[styles.chipLabel, active && styles.chipLabelActive]}>{label}</Text>
      {done ? (
        <Feather name="check" size={12} color={active ? '#FFFFFF' : colors.success} />
      ) : null}
    </Pressable>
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
  codeCard: { gap: spacing.sm },
  channelRow: { flexDirection: 'row', gap: spacing.sm, paddingVertical: 2 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  chipActive: { backgroundColor: colors.navy, borderColor: colors.navy },
  chipLabel: { ...typography.micro, color: colors.body, fontWeight: '600' },
  chipLabelActive: { color: '#FFFFFF' },
  targetLabel: { ...typography.micro, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.4 },
  target: { ...typography.caption, color: colors.navy, fontWeight: '600' },
  input: {
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    fontSize: 20,
    letterSpacing: 6,
    color: colors.navy,
    backgroundColor: colors.canvas,
  },
  error: { ...typography.micro, color: colors.danger, lineHeight: 16 },
  message: { ...typography.micro, color: colors.success, lineHeight: 16, fontWeight: '600' },
  codeActions: { gap: spacing.sm, marginTop: spacing.xs },
  tipCard: { backgroundColor: colors.blueSoft, borderColor: '#CFE2F5' },
  tipRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  tipText: { ...typography.micro, color: colors.blueDark, flex: 1, lineHeight: 17, fontWeight: '500' },
});
