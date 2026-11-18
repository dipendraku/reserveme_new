import { Feather } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/rating';
import { Badge } from '@/components/ui';
import type { Booking } from '@/lib/api/types';
import { formatDateLong, formatMoney, formatTimeLabel } from '@/lib/format';
import { colors, radius, shadow, spacing, typography } from '@/lib/theme';

const statusTone: Record<Booking['status'], 'verified' | 'info' | 'neutral' | 'warning' | 'danger'> = {
  pending: 'warning',
  confirmed: 'info',
  checked_in: 'info',
  completed: 'verified',
  cancelled: 'neutral',
};

const statusLabel: Record<Booking['status'], string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  checked_in: 'Checked in',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export function BookingCard({
  booking,
  onCancel,
  onOpenProvider,
  cancelling,
}: {
  booking: Booking;
  onCancel?: () => void;
  onOpenProvider?: () => void;
  cancelling?: boolean;
}) {
  const active = booking.status === 'pending' || booking.status === 'confirmed' || booking.status === 'checked_in';

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Avatar name={booking.providerBusinessName} url={booking.providerAvatarUrl} size={46} />
        <View style={styles.headerText}>
          <Text style={styles.service} numberOfLines={1}>
            {booking.serviceName}
          </Text>
          <Text style={styles.provider} numberOfLines={1}>
            {booking.providerBusinessName}
          </Text>
        </View>
        <Badge label={statusLabel[booking.status]} tone={statusTone[booking.status]} />
      </View>

      <View style={styles.metaGrid}>
        <Meta icon="calendar" label="Date" value={formatDateLong(booking.date)} />
        <Meta icon="clock" label="Time" value={formatTimeLabel(booking.time)} />
      </View>

      {active ? (
        <View style={styles.queueStrip}>
          <View style={styles.queueItem}>
            <Text style={styles.queueValue}>#{booking.queueOrder}</Text>
            <Text style={styles.queueLabel}>Queue position</Text>
          </View>
          <View style={styles.queueDivider} />
          <View style={styles.queueItem}>
            <Text style={styles.queueValue}>~{booking.queueMinutes} min</Text>
            <Text style={styles.queueLabel}>Estimated wait</Text>
          </View>
          <View style={styles.queueDivider} />
          <View style={styles.queueItem}>
            <Text style={styles.queueValue}>{formatMoney(booking.priceCents, booking.currency)}</Text>
            <Text style={styles.queueLabel}>{booking.paymentStatus === 'paid' ? 'Paid' : 'Pay at studio'}</Text>
          </View>
        </View>
      ) : (
        <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>Total</Text>
          <Text style={styles.totalValue}>{formatMoney(booking.priceCents, booking.currency)}</Text>
        </View>
      )}

      {booking.notes ? (
        <Text style={styles.notes} numberOfLines={2}>
          “{booking.notes}”
        </Text>
      ) : null}

      <View style={styles.actions}>
        {onOpenProvider ? (
          <Pressable style={styles.actionButton} onPress={onOpenProvider} accessibilityRole="button">
            <Feather name="external-link" size={13} color={colors.blue} />
            <Text style={styles.actionLabel}>View studio</Text>
          </Pressable>
        ) : null}
        {active && onCancel ? (
          <Pressable
            style={[styles.actionButton, styles.cancelButton]}
            onPress={onCancel}
            disabled={cancelling}
            accessibilityRole="button"
          >
            <Feather name="x-circle" size={13} color={colors.danger} />
            <Text style={[styles.actionLabel, styles.cancelLabel]}>
              {cancelling ? 'Cancelling…' : 'Cancel'}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function Meta({
  icon,
  label,
  value,
}: {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.meta}>
      <Feather name={icon} size={12} color={colors.muted} />
      <View>
        <Text style={styles.metaLabel}>{label}</Text>
        <Text style={styles.metaValue}>{value}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  header: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  headerText: { flex: 1, gap: 2 },
  service: { ...typography.section, color: colors.navy },
  provider: { ...typography.micro, color: colors.muted, fontWeight: '500' },
  metaGrid: { flexDirection: 'row', gap: spacing.xl, flexWrap: 'wrap' },
  meta: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  metaLabel: { ...typography.micro, color: colors.faint, textTransform: 'uppercase', letterSpacing: 0.4 },
  metaValue: { ...typography.caption, color: colors.navy },
  queueStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
  },
  queueItem: { flex: 1, gap: 1 },
  queueValue: { ...typography.label, color: colors.navy, fontSize: 14 },
  queueLabel: { ...typography.micro, color: colors.muted, fontWeight: '500' },
  queueDivider: { width: 1, height: 26, backgroundColor: colors.border },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalLabel: { ...typography.micro, color: colors.muted },
  totalValue: { ...typography.label, color: colors.navy },
  notes: { ...typography.micro, color: colors.body, fontStyle: 'italic', lineHeight: 16 },
  actions: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  actionButton: {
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
  actionLabel: { ...typography.micro, color: colors.blue },
  cancelButton: { borderColor: '#FECACA', backgroundColor: colors.dangerSoft },
  cancelLabel: { color: colors.danger },
});
