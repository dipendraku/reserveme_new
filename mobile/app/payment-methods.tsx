import { Feather } from '@expo/vector-icons';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Button, Card, Field, SectionHeader, Badge } from '@/components/ui';
import { api, ApiError } from '@/lib/api/client';
import type { SavedPaymentMethod } from '@/lib/api/types';
import { useAuth } from '@/lib/auth/auth-context';
import { colors, radius, spacing, typography } from '@/lib/theme';

const TYPES: { value: SavedPaymentMethod['type']; label: string; icon: keyof typeof Feather.glyphMap }[] = [
  { value: 'card', label: 'Card', icon: 'credit-card' },
  { value: 'wallet', label: 'Wallet', icon: 'briefcase' },
  { value: 'upi', label: 'UPI', icon: 'smartphone' },
  { value: 'bank', label: 'Bank', icon: 'home' },
  { value: 'apple_pay', label: 'Apple Pay', icon: 'credit-card' },
];

/** Saved cards / wallets used at checkout, managed from the app. */
export default function PaymentMethodsScreen() {
  const { me, refresh } = useAuth();
  const [label, setLabel] = useState('');
  const [last4, setLast4] = useState('');
  const [expiry, setExpiry] = useState('');
  const [type, setType] = useState<SavedPaymentMethod['type']>('card');
  const [busy, setBusy] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const methods = me?.wallet.paymentMethods ?? [];

  const add = async () => {
    if (!label.trim()) {
      setError('Give this payment method a label, e.g. “Nabil Visa”.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.addPaymentMethod({
        label: label.trim(),
        paymentType: type,
        last4: last4.trim() || undefined,
        expiry: expiry.trim() || undefined,
        makeDefault: methods.length === 0,
      });
      setLabel('');
      setLast4('');
      setExpiry('');
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The payment method could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  const makeDefault = async (method: SavedPaymentMethod) => {
    if (method.isDefault) return;
    setPendingId(method.id);
    setError(null);
    try {
      await api.setDefaultPaymentMethod(method.id);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update the default method.');
    } finally {
      setPendingId(null);
    }
  };

  const remove = (method: SavedPaymentMethod) => {
    Alert.alert('Remove payment method?', method.label, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          setPendingId(method.id);
          setError(null);
          try {
            await api.removePaymentMethod(method.id);
            await refresh();
          } catch (err) {
            setError(
              err instanceof ApiError ? err.message : 'The payment method could not be removed.'
            );
          } finally {
            setPendingId(null);
          }
        },
      },
    ]);
  };

  return (
    <Screen scroll edges={['bottom', 'left', 'right']}>
      <Card style={styles.card}>
        <SectionHeader
          title="Saved payment methods"
          subtitle="Used for wallet top-ups and pay-at-checkout"
        />
        {methods.length === 0 ? (
          <Text style={styles.empty}>
            No saved methods yet. Add the card or wallet you want to pay with.
          </Text>
        ) : (
          methods.map((method) => {
            const meta = TYPES.find((entry) => entry.value === method.type);
            return (
              <View key={method.id} style={styles.methodRow}>
                <View style={styles.methodIcon}>
                  <Feather name={meta?.icon ?? 'credit-card'} size={15} color={colors.blue} />
                </View>
                <View style={styles.methodText}>
                  <Text style={styles.methodLabel}>{method.label}</Text>
                  <Text style={styles.methodMeta}>
                    {meta?.label ?? method.type}
                    {method.last4 ? ` · •••• ${method.last4}` : ''}
                    {method.expiry ? ` · ${method.expiry}` : ''}
                  </Text>
                </View>
                {method.isDefault ? <Badge label="Default" tone="verified" /> : null}
                <Pressable
                  onPress={() => void makeDefault(method)}
                  disabled={method.isDefault || pendingId === method.id}
                  accessibilityLabel={`Make ${method.label} the default`}
                  style={styles.iconAction}
                >
                  <Feather
                    name={method.isDefault ? 'check-circle' : 'circle'}
                    size={17}
                    color={method.isDefault ? colors.success : colors.faint}
                  />
                </Pressable>
                <Pressable
                  onPress={() => remove(method)}
                  disabled={pendingId === method.id}
                  accessibilityLabel={`Remove ${method.label}`}
                  style={styles.iconAction}
                >
                  <Feather name="trash-2" size={16} color={colors.danger} />
                </Pressable>
              </View>
            );
          })
        )}
      </Card>

      <Card style={styles.card}>
        <SectionHeader title="Add a payment method" subtitle="Stored on your ReserveMe account" />

        <View style={styles.typeRow}>
          {TYPES.map((entry) => {
            const active = entry.value === type;
            return (
              <Pressable
                key={entry.value}
                onPress={() => setType(entry.value)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[styles.typeChip, active && styles.typeChipActive]}
              >
                <Feather
                  name={entry.icon}
                  size={12}
                  color={active ? '#FFFFFF' : colors.body}
                />
                <Text style={[styles.typeLabel, active && styles.typeLabelActive]}>
                  {entry.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Field
          label="Label"
          icon="tag"
          value={label}
          onChangeText={setLabel}
          placeholder="Nabil Visa"
        />
        {type === 'card' ? (
          <View style={styles.split}>
            <View style={styles.splitItem}>
              <Field
                label="Last 4 digits"
                value={last4}
                onChangeText={setLast4}
                keyboardType="number-pad"
                maxLength={4}
                placeholder="4242"
              />
            </View>
            <View style={styles.splitItem}>
              <Field
                label="Expiry"
                value={expiry}
                onChangeText={setExpiry}
                placeholder="08/28"
              />
            </View>
          </View>
        ) : null}

        <Button label="Save payment method" icon="plus" loading={busy} onPress={() => void add()} />
      </Card>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Text style={styles.note}>
        ReserveMe never stores full card numbers — only the label, the last four digits and the
        expiry you type here.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  empty: { ...typography.caption, color: colors.muted },
  methodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  methodIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    backgroundColor: colors.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  methodText: { flex: 1, gap: 1 },
  methodLabel: { ...typography.label, color: colors.navy, fontSize: 12.5 },
  methodMeta: { ...typography.micro, color: colors.muted, fontWeight: '500' },
  iconAction: { padding: 6 },
  typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  typeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  typeChipActive: { backgroundColor: colors.navy, borderColor: colors.navy },
  typeLabel: { ...typography.micro, color: colors.body, fontWeight: '600' },
  typeLabelActive: { color: '#FFFFFF' },
  split: { flexDirection: 'row', gap: spacing.sm },
  splitItem: { flex: 1 },
  error: {
    ...typography.caption,
    color: colors.danger,
    backgroundColor: colors.dangerSoft,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  note: { ...typography.micro, color: colors.faint, lineHeight: 16 },
});
