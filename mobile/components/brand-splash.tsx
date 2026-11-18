import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';

import { BrandLogo } from '@/components/brand-logo';
import { APP_NAME, APP_TAGLINE } from '@/lib/config';
import { colors, radius, spacing, typography } from '@/lib/theme';

/**
 * Navy launch screen used while the app restores its session — the same navy
 * (#0A1628) as the native splash so the hand-off is invisible.
 */
export function BrandSplash() {
  const fade = useRef(new Animated.Value(0)).current;
  const lift = useRef(new Animated.Value(12)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fade, {
        toValue: 1,
        duration: 520,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
      Animated.timing(lift, {
        toValue: 0,
        duration: 520,
        easing: Easing.out(Easing.out(Easing.cubic)),
        useNativeDriver: true,
      }),
    ]).start();
  }, [fade, lift]);

  return (
    <View style={styles.container}>
      <Animated.View style={{ opacity: fade, transform: [{ translateY: lift }] }}>
        <View style={styles.card}>
          <BrandLogo size={104} onDark />
        </View>
      </Animated.View>

      <Animated.View style={[styles.textBlock, { opacity: fade }]}>
        <Text style={styles.name}>{APP_NAME}</Text>
        <Text style={styles.tagline}>{APP_TAGLINE}</Text>
      </Animated.View>

      <View style={styles.footer}>
        <View style={styles.dot} />
        <Text style={styles.footerText}>Preparing your workspace</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xxl,
  },
  card: {
    padding: spacing.lg,
    borderRadius: radius.xl,
    backgroundColor: colors.navySoft,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  textBlock: { marginTop: spacing.xl, alignItems: 'center' },
  name: { ...typography.display, color: '#FFFFFF', letterSpacing: -0.8 },
  tagline: {
    ...typography.caption,
    color: 'rgba(255,255,255,0.68)',
    marginTop: spacing.xs,
    letterSpacing: 0.4,
  },
  footer: {
    position: 'absolute',
    bottom: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.teal },
  footerText: { ...typography.micro, color: 'rgba(255,255,255,0.55)', letterSpacing: 0.6 },
});
