import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyState, ErrorNotice } from '@/components/feedback';
import { Avatar } from '@/components/rating';
import { Badge, Button, Card, Divider, Field, SectionHeader } from '@/components/ui';
import { ApiError } from '@/lib/api/client';
import { useCreateBooking, useProvider } from '@/lib/api/hooks';
import type { Booking } from '@/lib/api/types';
import { useAuth } from '@/lib/auth/auth-context';
import {
  formatDateLong,
  formatDuration,
  formatMoney,
  formatTimeLabel,
  isoDate,
} from '@/lib/format';
import { colors, radius, spacing, typography } from '@/lib/theme';

const paymentLabels: Record<string, string> = {
  cash: 'Pay at studio',
  card: 'Card',
  wallet: 'ReserveMe wallet',
  apple_pay: 'Apple Pay',
  upi: 'UPI',
  bank_transfer: 'Bank transfer',
};

const dateOptions = Array.from({ length: 14 }, (_, index) => isoDate(index));

export default function BookScreen() {
  const params = useLocalSearchParams<{
    providerId: string;
    serviceId?: string;
    date?: string;
    time?: string;
  }>();
  const providerId = typeof params.providerId === 'string' ? params.providerId : '';
  const { me, user } = useAuth();

  const [date, setDate] = useState(params.date ?? isoDate(0));
  const [serviceId, setServiceId] = useState<string | undefined>(params.serviceId);
  const [time, setTime] = useState(params.time ?? '');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<string>('cash');
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<Booking | null>(null);

  const { data, isLoading, refetch } = useProvider(providerId, date, serviceId);
  const provider = data?.provider;
  const createBooking = useCreateBooking();

  const service = useMemo(() => {
    if (!data) return null;
    return (
      data.provider.services.find((item) => item.id === data.selectedServiceId) ??
      data.provider.services[0] ??
      null
    );
  }, [data]);

  const totals = useMemo(() => {
    if (!service || !data) return null;
    const subtotal = service.priceCents;
    const tax = Math.round((subtotal * Math.max(0, data.pricing.taxPercent)) / 100);
    const fee = Math.max(0, data.pricing.platformFeeCents);
    return { subtotal, tax, fee, total: subtotal + tax + fee };
  }, [service, data]);

  const paymentOptions = useMemo(() => {
    const methods = provider?.paymentMethods?.length
      ? provider.paymentMethods
      : ['cash', 'card', 'wallet'];
    return methods.map((method) => ({ value: method, label: paymentLabels[method] ?? method }));
  }, [provider?.paymentMethods]);

  // Default to a method the studio actually accepts.
  useEffect(() => {
    if (paymentOptions.length === 0) return;
    if (!paymentOptions.some((option) => option.value === paymentMethod)) {
      setPaymentMethod(paymentOptions[0]?.value ?? 'cash');
    }
  }, [paymentOptions, paymentMethod]);

  const submit = async () => {
    if (!service || !time) {
      setError('Choose a service and a time slot to continue.');
      return;
    }
    setError(null);
    try {
      const result = await createBooking.mutateAsync({
        providerId,
        serviceId: service.id,
        date,
        time,
        paymentMethod,
        notes: notes.trim() || undefined,
      });
      setConfirmed(result.booking);
    } catch (bookingError) {
      if (bookingError instanceof ApiError) {
        if (bookingError.kind === 'verification') {
          router.push('/(auth)/verify');
          return;
        }
        if (bookingError.kind === 'slotTaken') {
          setTime('');
          void refetch();
        }
        setError(bookingError.message);
        return;
      }
      setError('Booking failed. Please try again.');
    }
  };

  if (confirmed) {
    return (
      <SafeAreaView style={styles.safe} edges={['bottom', 'left', 'right']}>
        <ScrollView contentContainerStyle={styles.successWrap}>
          <View style={styles.successIcon}>
            <Feather name="check" size={30} color={colors.success} />
          </View>
          <Text style={styles.successTitle}>You're booked!</Text>
          <Text style={styles.successBody}>
            {confirmed.serviceName} at {confirmed.providerBusinessName}
          </Text>

          <Card style={styles.successCard}>
            <Row label="Date" value={formatDateLong(confirmed.date)} />
            <Row label="Time" value={formatTimeLabel(confirmed.time)} />
            <Row label="Queue position" value={`#${confirmed.queueOrder}`} />
            <Row label="Estimated wait" value={`~${confirmed.queueMinutes} min`} />
            <Divider />
            <Row label="Total" value={formatMoney(confirmed.priceCents, confirmed.currency)} strong />
            <Row
              label="Payment"
              value={confirmed.paymentStatus === 'paid' ? 'Paid' : paymentLabels[confirmed.paymentMethod] ?? confirmed.paymentMethod}
            />
          </Card>

          <View style={styles.successActions}>
            <Button
              label="View my bookings"
              icon="calendar"
              onPress={() => router.replace('/(tabs)/bookings')}
            />
            <Button
              label="Back to discover"
              variant="ghost"
              icon="compass"
              onPress={() => router.replace('/(tabs)/discover')}
            />
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safe} edges={['bottom', 'left', 'right']}>
        <View style={styles.loadingWrap}>
          <Text style={styles.muted}>Preparing your booking…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!provider || !data) {
    return (
      <SafeAreaView style={styles.safe} edges={['bottom', 'left', 'right']}>
        <View style={styles.loadingWrap}>
          <EmptyState
            icon="alert-circle"
            title="Booking unavailable"
            message="We could not load this studio. Please go back and try again."
            actionLabel="Go back"
            onAction={() => router.back()}
          />
        </View>
      </SafeAreaView>
    );
  }

  const needsVerification = user?.role === 'customer' && me?.verification.satisfied === false;

  return (
    <SafeAreaView style={styles.safe} edges={['bottom', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card style={styles.headerCard}>
          <Avatar name={provider.businessName} url={provider.avatarUrl} size={48} />
          <View style={styles.headerText}>
            <Text style={styles.businessName} numberOfLines={1}>
              {provider.businessName}
            </Text>
            <Text style={styles.headerMeta} numberOfLines={1}>
              {provider.district || provider.address}
            </Text>
          </View>
          <Badge label={provider.verified ? 'Verified' : 'Unverified'} tone={provider.verified ? 'verified' : 'warning'} />
        </Card>

        {needsVerification ? (
          <Pressable style={styles.verifyBanner} onPress={() => router.push('/(auth)/verify')}>
            <Feather name="shield-off" size={15} color={colors.warning} />
            <Text style={styles.verifyText}>
              Verify your email and mobile number before confirming this booking.
            </Text>
            <Feather name="chevron-right" size={15} color={colors.warning} />
          </Pressable>
        ) : null}

        <Card style={styles.card}>
          <SectionHeader title="Service" />
          {provider.services.map((item) => {
            const active = item.id === (data.selectedServiceId ?? service?.id);
            return (
              <Pressable
                key={item.id}
                onPress={() => {
                  setServiceId(item.id);
                  setTime('');
                }}
                style={[styles.serviceRow, active && styles.serviceRowActive]}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
              >
                <View style={styles.serviceText}>
                  <Text style={styles.serviceName}>{item.name}</Text>
                  <Text style={styles.serviceMeta}>{formatDuration(item.durationMin)}</Text>
                </View>
                <Text style={styles.servicePrice}>{formatMoney(item.priceCents, provider.currency)}</Text>
                {active ? <Feather name="check-circle" size={15} color={colors.blue} /> : null}
              </Pressable>
            );
          })}
        </Card>

        <Card style={styles.card}>
          <SectionHeader title="Date" subtitle={formatDateLong(date)} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {dateOptions.map((option) => {
              const active = option === date;
              return (
                <Pressable
                  key={option}
                  onPress={() => {
                    setDate(option);
                    setTime('');
                  }}
                  style={[styles.chip, active && styles.chipActive]}
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {new Date(`${option}T12:00:00`).getDate()}
                  </Text>
                  <Text style={[styles.chipSub, active && styles.chipTextActive]}>
                    {new Date(`${option}T12:00:00`).toLocaleDateString(undefined, { month: 'short' })}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <SectionHeader title="Time" subtitle={time ? formatTimeLabel(time) : 'Select a slot'} />
          {data.availableSlots.length === 0 ? (
            <Text style={styles.muted}>No open slots on this day — pick another date.</Text>
          ) : (
            <View style={styles.slotGrid}>
              {data.availableSlots.map((slot) => {
                const active = slot === time;
                return (
                  <Pressable
                    key={slot}
                    onPress={() => setTime(slot)}
                    style={[styles.slot, active && styles.slotActive]}
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={[styles.slotText, active && styles.slotTextActive]}>{slot}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </Card>

        <Card style={styles.card}>
          <SectionHeader title="Payment method" />
          <View style={styles.paymentWrap}>
            {paymentOptions.map((option) => {
              const active = option.value === paymentMethod;
              return (
                <Pressable
                  key={option.value}
                  onPress={() => setPaymentMethod(option.value)}
                  style={[styles.paymentChip, active && styles.chipActive]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.paymentLabel, active && styles.chipTextActive]}>
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {paymentMethod === 'wallet' ? (
            <Text style={styles.muted}>
              Wallet balance: {formatMoney(me?.wallet.balanceCents ?? 0, provider.currency)}
            </Text>
          ) : null}
        </Card>

        <Card style={styles.card}>
          <SectionHeader title="Notes for the studio" subtitle="Optional" />
          <Field
            label="Anything we should know?"
            icon="edit-3"
            value={notes}
            onChangeText={setNotes}
            placeholder="Allergies, preferences, arrival time…"
            multiline
            numberOfLines={3}
            style={styles.notesInput}
          />
        </Card>

        {totals ? (
          <Card style={styles.card}>
            <SectionHeader title="Price summary" />
            <Row label={service?.name ?? 'Service'} value={formatMoney(totals.subtotal, provider.currency)} />
            {data.pricing.taxPercent > 0 ? (
              <Row
                label={`Tax (${data.pricing.taxPercent}%)`}
                value={formatMoney(totals.tax, provider.currency)}
              />
            ) : null}
            <Row label="Platform fee" value={formatMoney(totals.fee, provider.currency)} />
            <Divider />
            <Row label="Total" value={formatMoney(totals.total, provider.currency)} strong />
          </Card>
        ) : null}

        {error ? <ErrorNotice message={error} onRetry={() => void submit()} /> : null}
      </ScrollView>

      <View style={styles.stickyBar}>
        <View style={styles.stickyPrice}>
          <Text style={styles.stickyLabel}>
            {time ? `${formatTimeLabel(time)} · ${formatDateLong(date).split(',')[0]}` : 'Select a time'}
          </Text>
          <Text style={styles.stickyValue}>
            {totals ? formatMoney(totals.total, provider.currency) : '—'}
          </Text>
        </View>
        <Button
          label="Confirm booking"
          icon="check"
          fullWidth={false}
          loading={createBooking.isPending}
          disabled={!time || !service || !provider.bookingEnabled || needsVerification}
          onPress={() => void submit()}
          style={styles.stickyButton}
        />
      </View>
    </SafeAreaView>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, strong && styles.rowLabelStrong]} numberOfLines={1}>
        {label}
      </Text>
      <Text style={[styles.rowValue, strong && styles.rowValueStrong]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: 130 },
  loadingWrap: { flex: 1, justifyContent: 'center', padding: spacing.lg },
  headerCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  headerText: { flex: 1, gap: 2 },
  businessName: { ...typography.section, color: colors.navy },
  headerMeta: { ...typography.micro, color: colors.muted, fontWeight: '500' },
  verifyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: '#FDE68A',
    backgroundColor: colors.warningSoft,
  },
  verifyText: { ...typography.micro, color: colors.warning, flex: 1, fontWeight: '500', lineHeight: 16 },
  card: { gap: spacing.md },
  serviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  serviceRowActive: { borderColor: colors.blue, backgroundColor: colors.blueSoft },
  serviceText: { flex: 1, gap: 1 },
  serviceName: { ...typography.label, color: colors.navy, fontSize: 13 },
  serviceMeta: { ...typography.micro, color: colors.muted, fontWeight: '500' },
  servicePrice: { ...typography.label, color: colors.navy, fontSize: 13 },
  chipRow: { gap: spacing.sm },
  chip: {
    width: 54,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    gap: 1,
  },
  chipActive: { backgroundColor: colors.navy, borderColor: colors.navy },
  chipText: { ...typography.label, color: colors.navy, fontSize: 15 },
  chipSub: { ...typography.micro, color: colors.muted, fontWeight: '500' },
  chipTextActive: { color: '#FFFFFF' },
  slotGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  slot: {
    minWidth: 74,
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  slotActive: { backgroundColor: colors.teal, borderColor: colors.teal },
  slotText: { ...typography.micro, color: colors.navy },
  slotTextActive: { color: '#FFFFFF' },
  paymentWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  paymentChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  paymentLabel: { ...typography.micro, color: colors.navy },
  notesInput: { minHeight: 68, textAlignVertical: 'top', paddingTop: spacing.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },
  rowLabel: { ...typography.caption, color: colors.muted, flex: 1 },
  rowLabelStrong: { ...typography.label, color: colors.navy },
  rowValue: { ...typography.caption, color: colors.navy },
  rowValueStrong: { ...typography.label, color: colors.navy, fontSize: 15 },
  muted: { ...typography.caption, color: colors.muted },
  stickyBar: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    bottom: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stickyPrice: { flex: 1, gap: 1 },
  stickyLabel: { ...typography.micro, color: colors.muted, fontWeight: '500' },
  stickyValue: { ...typography.title, fontSize: 17, color: colors.navy },
  stickyButton: { paddingHorizontal: spacing.lg },
  successWrap: { padding: spacing.xl, gap: spacing.md, alignItems: 'center', paddingTop: spacing.xxl },
  successIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  successTitle: { ...typography.display, fontSize: 24, color: colors.navy },
  successBody: { ...typography.caption, color: colors.body, textAlign: 'center' },
  successCard: { width: '100%', gap: spacing.sm, marginTop: spacing.sm },
  successActions: { width: '100%', gap: spacing.sm, marginTop: spacing.md },
});
