import { Feather } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui';
import { colors, radius, spacing, typography } from '@/lib/theme';

export function EmptyState({
  title,
  message,
  icon = 'inbox',
  actionLabel,
  onAction,
}: {
  title: string;
  message: string;
  icon?: keyof typeof Feather.glyphMap;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.container}>
      <View style={styles.iconWrap}>
        <Feather name={icon} size={22} color={colors.blue} />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.message}>{message}</Text>
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} variant="secondary" fullWidth={false} style={styles.action} />
      ) : null}
    </View>
  );
}

export function ErrorNotice({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.errorCard}>
      <Feather name="alert-triangle" size={16} color={colors.warning} />
      <View style={styles.errorBody}>
        <Text style={styles.errorText}>{message}</Text>
        {onRetry ? (
          <Text style={styles.retry} onPress={onRetry} accessibilityRole="button">
            Tap to retry
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export function Skeleton({ height = 16, width = '100%' as const }: { height?: number; width?: number | `${number}%` }) {
  return <View style={[styles.skeleton, { height, width }]} />;
}

export function ProviderSkeleton() {
  return (
    <View style={styles.skeletonCard}>
      <View style={styles.skeletonRow}>
        <Skeleton height={56} width={56} />
        <View style={styles.skeletonColumn}>
          <Skeleton height={14} width="72%" />
          <Skeleton height={10} width="48%" />
          <Skeleton height={10} width="60%" />
        </View>
      </View>
      <Skeleton height={10} width="88%" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.lg,
  },
  iconWrap: {
    width: 54,
    height: 54,
    borderRadius: radius.lg,
    backgroundColor: colors.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { ...typography.section, color: colors.navy, marginTop: spacing.xs, textAlign: 'center' },
  message: { ...typography.caption, color: colors.muted, textAlign: 'center', lineHeight: 18 },
  action: { marginTop: spacing.sm },

  errorCard: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'flex-start',
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: '#FDE68A',
    backgroundColor: colors.warningSoft,
  },
  errorBody: { flex: 1, gap: 4 },
  errorText: { ...typography.caption, color: colors.warning, lineHeight: 18 },
  retry: { ...typography.micro, color: colors.blue, textDecorationLine: 'underline' },

  skeleton: { backgroundColor: '#E9EEF5', borderRadius: radius.sm },
  skeletonCard: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  skeletonRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  skeletonColumn: { flex: 1, gap: 6 },
});
