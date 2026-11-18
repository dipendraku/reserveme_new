import { useEffect, useRef } from 'react';
import { ActivityIndicator, Animated, Easing, StyleSheet, Text, View } from 'react-native';

import { BrandLogo } from '@/components/brand-logo';
import { colors, radius, shadow, spacing, typography } from '@/lib/theme';

interface BrandLoaderProps {
  label?: string;
  hint?: string;
}

/**
 * Branded full-screen loader, matching the web app's loading overlay: the logo
 * inside a white card, a pulsing blue halo and a "Loading…" pill with a spinner.
 */
export function BrandLoader({ label = 'Loading…', hint }: BrandLoaderProps) {
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: 1800,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.65] });
  const opacity = pulse.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0.55, 0.28, 0] });

  return (
    <View style={styles.container} accessibilityRole="progressbar" accessibilityLabel={label}>
      <View style={styles.markWrapper}>
        <Animated.View
          style={[styles.halo, { opacity, transform: [{ scale }] }]}
          pointerEvents="none"
        />
        <View style={styles.softSquare} pointerEvents="none" />
        <View style={styles.logoCard}>
          <BrandLogo size={58} />
        </View>
      </View>

      <View style={styles.pill}>
        <ActivityIndicator size="small" color={colors.blue} />
        <Text style={styles.pillLabel}>{label}</Text>
      </View>

      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xl,
    backgroundColor: colors.canvas,
    padding: spacing.xxl,
  },
  markWrapper: { alignItems: 'center', justifyContent: 'center', width: 150, height: 150 },
  halo: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: radius.xl,
    backgroundColor: '#7DD3FC',
  },
  softSquare: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: radius.xl,
    backgroundColor: colors.blueSoft,
  },
  logoCard: {
    width: 80,
    height: 80,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.floating,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  pillLabel: { ...typography.caption, color: colors.navy, letterSpacing: 0.3 },
  hint: { ...typography.caption, color: colors.muted, textAlign: 'center' },
});
