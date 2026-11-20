import { Feather } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from 'react-native';

import { colors, radius, shadow, spacing, typography } from '@/lib/theme';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'teal' | 'blue';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: keyof typeof Feather.glyphMap;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  style?: ViewStyle;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  loading = false,
  disabled = false,
  fullWidth = true,
  style,
}: ButtonProps) {
  const palette = buttonPalettes[variant];
  const isDisabled = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      accessibilityLabel={label}
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: palette.background, borderColor: palette.border },
        fullWidth && styles.fullWidth,
        isDisabled && styles.buttonDisabled,
        pressed && !isDisabled && styles.buttonPressed,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={palette.label} />
      ) : (
        <>
          {icon ? <Feather name={icon} size={16} color={palette.label} /> : null}
          <Text style={[styles.buttonLabel, { color: palette.label }]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

const buttonPalettes: Record<ButtonVariant, { background: string; label: string; border: string }> = {
  primary: { background: colors.navy, label: '#FFFFFF', border: colors.navy },
  secondary: { background: colors.card, label: colors.navy, border: colors.border },
  ghost: { background: 'transparent', label: colors.blue, border: 'transparent' },
  danger: { background: colors.dangerSoft, label: colors.danger, border: '#FECACA' },
  teal: { background: colors.teal, label: '#FFFFFF', border: colors.teal },
  blue: { background: colors.blue, label: '#FFFFFF', border: colors.blue },
};

interface CardProps {
  children: ReactNode;
  style?: ViewStyle;
  padded?: boolean;
}

export function Card({ children, style, padded = true }: CardProps) {
  return <View style={[styles.card, padded && styles.cardPadded, style]}>{children}</View>;
}

type BadgeTone = 'neutral' | 'verified' | 'warning' | 'danger' | 'info';

export function Badge({
  label,
  tone = 'neutral',
  icon,
}: {
  label: string;
  tone?: BadgeTone;
  icon?: keyof typeof Feather.glyphMap;
}) {
  const toneStyle = badgeTones[tone];
  return (
    <View style={[styles.badge, { backgroundColor: toneStyle.background }]}>
      {icon ? <Feather name={icon} size={11} color={toneStyle.label} /> : null}
      <Text style={[styles.badgeLabel, { color: toneStyle.label }]}>{label}</Text>
    </View>
  );
}

const badgeTones: Record<BadgeTone, { background: string; label: string }> = {
  neutral: { background: '#F1F5F9', label: colors.body },
  verified: { background: colors.tealSoft, label: colors.success },
  warning: { background: colors.warningSoft, label: colors.warning },
  danger: { background: colors.dangerSoft, label: colors.danger },
  info: { background: colors.blueSoft, label: colors.blue },
};

interface FieldProps extends TextInputProps {
  label: string;
  icon?: keyof typeof Feather.glyphMap;
  hint?: string;
  error?: string;
  trailing?: ReactNode;
}

export function Field({ label, icon, hint, error, trailing, style, ...rest }: FieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={[styles.inputRow, error ? styles.inputRowError : null]}>
        {icon ? <Feather name={icon} size={16} color={colors.faint} /> : null}
        <TextInput
          placeholderTextColor={colors.faint}
          style={[styles.input, style]}
          accessibilityLabel={label}
          {...rest}
        />
        {trailing}
      </View>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      {!error && hint ? <Text style={styles.hintText}>{hint}</Text> : null}
    </View>
  );
}

export function SectionHeader({
  title,
  action,
  subtitle,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.sectionHeaderText}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}
      </View>
      {action}
    </View>
  );
}

export function StatCard({
  label,
  value,
  icon,
  tone = 'info',
}: {
  label: string;
  value: string;
  icon: keyof typeof Feather.glyphMap;
  tone?: BadgeTone;
}) {
  const toneStyle = badgeTones[tone];
  return (
    <View style={styles.statCard}>
      <View style={[styles.statIcon, { backgroundColor: toneStyle.background }]}>
        <Feather name={icon} size={14} color={toneStyle.label} />
      </View>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

export function Divider({ style }: { style?: ViewStyle }) {
  return <View style={[styles.divider, style]} />;
}

export function KeyValue({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.keyValue}>
      <Text style={styles.keyValueLabel}>{label}</Text>
      <Text style={styles.keyValueValue} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  fullWidth: { alignSelf: 'stretch' },
  buttonDisabled: { opacity: 0.55 },
  buttonPressed: { opacity: 0.86, transform: [{ scale: 0.995 }] },
  buttonLabel: { ...typography.label, fontSize: 14, letterSpacing: 0.1 },

  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  cardPadded: { padding: spacing.lg },

  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
    alignSelf: 'flex-start',
  },
  badgeLabel: { ...typography.micro, letterSpacing: 0.2 },

  field: { gap: 6 },
  fieldLabel: { ...typography.caption, color: colors.body, fontWeight: '600' },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    height: 48,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  inputRowError: { borderColor: colors.danger },
  input: { flex: 1, ...typography.body, color: colors.navy, paddingVertical: 0 },
  errorText: { ...typography.micro, color: colors.danger, fontWeight: '500' },
  hintText: { ...typography.micro, color: colors.muted, fontWeight: '500' },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  sectionHeaderText: { flex: 1, gap: 2 },
  sectionTitle: { ...typography.section, color: colors.navy },
  sectionSubtitle: { ...typography.micro, color: colors.muted, fontWeight: '500' },

  statCard: {
    flex: 1,
    minWidth: 100,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
  },
  statIcon: {
    width: 26,
    height: 26,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statValue: { ...typography.title, fontSize: 18, color: colors.navy },
  statLabel: { ...typography.micro, color: colors.muted, fontWeight: '500' },

  divider: { height: 1, backgroundColor: colors.border },
  keyValue: { gap: 2 },
  keyValueLabel: { ...typography.micro, color: colors.faint, letterSpacing: 0.4, textTransform: 'uppercase' },
  keyValueValue: { ...typography.caption, color: colors.navy },
});
