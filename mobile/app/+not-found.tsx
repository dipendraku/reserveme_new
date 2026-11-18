import { Link } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { BrandWordmark } from '@/components/brand-logo';
import { Screen } from '@/components/screen';
import { colors, spacing, typography } from '@/lib/theme';

export default function NotFoundScreen() {
  return (
    <Screen padded edges={['bottom', 'left', 'right']}>
      <View style={styles.container}>
        <BrandWordmark size={44} showTagline />
        <Text style={styles.title}>This screen doesn't exist</Text>
        <Text style={styles.body}>The link may have changed, or the studio is no longer listed.</Text>
        <Link href="/(tabs)/discover" style={styles.link}>
          Go to Discover
        </Link>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  title: { ...typography.title, color: colors.navy, textAlign: 'center' },
  body: { ...typography.caption, color: colors.muted, textAlign: 'center' },
  link: { ...typography.label, color: colors.blue, paddingVertical: spacing.sm },
});
