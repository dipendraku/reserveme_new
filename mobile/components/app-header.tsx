import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BrandLogo } from '@/components/brand-logo';
import { colors, spacing, typography } from '@/lib/theme';

interface AppHeaderProps {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onDark?: boolean;
}

/** In-page header used by every tab: brand mark, screen title and an action slot. */
export function AppHeader({ title, subtitle, right, onDark = false }: AppHeaderProps) {
  return (
    <View style={styles.header}>
      <BrandLogo size={34} onDark={onDark} />
      <View style={styles.textBlock}>
        <Text style={[styles.title, onDark && styles.titleOnDark]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.subtitle, onDark && styles.subtitleOnDark]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  textBlock: { flex: 1, gap: 1 },
  title: { ...typography.title, fontSize: 19, color: colors.navy },
  titleOnDark: { color: '#FFFFFF' },
  subtitle: { ...typography.micro, color: colors.muted, fontWeight: '500' },
  subtitleOnDark: { color: 'rgba(255,255,255,0.7)' },
  right: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
