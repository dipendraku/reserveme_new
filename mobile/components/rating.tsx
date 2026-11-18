import { Feather } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { assetUrl } from '@/lib/api/client';
import { initialsOf } from '@/lib/format';
import { colors, radius, typography } from '@/lib/theme';

export function Avatar({
  name,
  url,
  size = 48,
}: {
  name: string;
  url?: string | null;
  size?: number;
}) {
  const resolved = assetUrl(url);
  return (
    <View
      style={[
        styles.avatar,
        { width: size, height: size, borderRadius: size / 2.6 },
      ]}
    >
      {resolved ? (
        <Image
          source={{ uri: resolved }}
          style={{ width: '100%', height: '100%' }}
          contentFit="cover"
          transition={180}
          accessibilityLabel={`${name} profile photo`}
        />
      ) : (
        <Text style={[styles.initials, { fontSize: size * 0.34 }]}>{initialsOf(name)}</Text>
      )}
    </View>
  );
}

export function Rating({
  value,
  count,
  size = 12,
}: {
  value: number;
  count?: number;
  size?: number;
}) {
  const rounded = Math.round(value * 2) / 2;
  return (
    <View style={styles.ratingRow} accessibilityLabel={`Rated ${value.toFixed(1)} out of 5`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Feather
          key={star}
          name="star"
          size={size}
          color={star <= rounded ? '#F59E0B' : colors.borderStrong}
        />
      ))}
      <Text style={[styles.ratingValue, { fontSize: size }]}>{value.toFixed(1)}</Text>
      {typeof count === 'number' ? (
        <Text style={[styles.ratingCount, { fontSize: size }]}>({count})</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: {
    overflow: 'hidden',
    backgroundColor: colors.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  initials: { ...typography.section, color: colors.blue },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  ratingValue: { ...typography.micro, color: colors.navy, marginLeft: 4 },
  ratingCount: { ...typography.micro, color: colors.faint, fontWeight: '500' },
  pill: { borderRadius: radius.pill },
});
