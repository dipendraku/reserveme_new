import { Image } from 'expo-image';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { APP_NAME } from '@/lib/config';
import { colors, radius, shadow, typography } from '@/lib/theme';

const logoSource = require('@/assets/images/logo.png');

interface BrandLogoProps {
  size?: number;
  style?: ViewStyle;
  /** Render the mark on the navy chrome (used inside hero headers). */
  onDark?: boolean;
}

/**
 * The ReserveMe "R" mark inside a rounded card — identical framing to the web
 * app's <BrandLogo /> so the two products share one visual identity.
 */
export function BrandLogo({ size = 32, style, onDark = false }: BrandLogoProps) {
  return (
    <View
      style={[
        styles.logoCard,
        {
          width: size,
          height: size,
          borderRadius: Math.max(radius.sm, size * 0.28),
          borderColor: onDark ? 'rgba(255,255,255,0.28)' : colors.border,
        },
        style,
      ]}
    >
      <Image
        source={logoSource}
        style={{ width: size * 0.92, height: size * 0.92 }}
        contentFit="contain"
        transition={120}
        accessibilityLabel={`${APP_NAME} logo`}
      />
    </View>
  );
}

interface BrandWordmarkProps {
  size?: number;
  onDark?: boolean;
  showTagline?: boolean;
}

export function BrandWordmark({ size = 30, onDark = false, showTagline = false }: BrandWordmarkProps) {
  return (
    <View style={styles.wordmarkRow}>
      <BrandLogo size={size} onDark={onDark} />
      <View>
        <Text style={[styles.wordmark, { color: onDark ? '#FFFFFF' : colors.navy, fontSize: size * 0.62 }]}>
          {APP_NAME}
        </Text>
        {showTagline ? (
          <Text style={[styles.tagline, { color: onDark ? 'rgba(255,255,255,0.72)' : colors.muted }]}>
            Local services, verified & bookable
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  logoCard: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3F3F3',
    borderWidth: StyleSheet.hairlineWidth * 2,
    overflow: 'hidden',
    ...shadow.card,
  },
  wordmarkRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  wordmark: { ...typography.title, letterSpacing: -0.4 },
  tagline: { ...typography.micro, fontWeight: '500', marginTop: 1 },
});
