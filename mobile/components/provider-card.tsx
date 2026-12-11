import { Feather } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar, Rating } from '@/components/rating';
import { Badge } from '@/components/ui';
import { formatDuration, formatMoney } from '@/lib/format';
import { categoryAccents, colors, radius, shadow, spacing, typography } from '@/lib/theme';
import type { ProviderSummary } from '@/lib/api/types';

interface ProviderCardProps {
  provider: ProviderSummary;
  onPress: () => void;
}

/** Directory card — mirrors the website's provider card hierarchy. */
export function ProviderCard({ provider, onPress }: ProviderCardProps) {
  const accent = categoryAccents[provider.category] ?? colors.blue;
  const cheapest = provider.services.reduce<number | null>((min, service) => {
    if (typeof min !== 'number') return service.priceCents;
    return Math.min(min, service.priceCents);
  }, provider.startingPriceCents);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${provider.businessName}, ${provider.category}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.header}>
        <Avatar name={provider.businessName} url={provider.avatarUrl} size={58} />
        <View style={styles.headerText}>
          <View style={styles.nameRow}>
            <Text style={styles.businessName} numberOfLines={1}>
              {provider.businessName}
            </Text>
            {provider.verified ? <Feather name="shield" size={13} color={colors.teal} /> : null}
          </View>
          <Text style={styles.specialist} numberOfLines={1}>
            {provider.name} · {provider.category}
          </Text>
          <Rating value={provider.averageRating} count={provider.reviewCount} />
        </View>
      </View>

      {provider.tagline ? (
        <Text style={styles.tagline} numberOfLines={2}>
          {provider.tagline}
        </Text>
      ) : null}

      <View style={styles.metaRow}>
        <View style={styles.metaItem}>
          <Feather name="map-pin" size={12} color={colors.muted} />
          <Text style={styles.metaText} numberOfLines={1}>
            {provider.landmark || provider.district || provider.address}
          </Text>
        </View>
        <View style={styles.metaItem}>
          <Feather name="clock" size={12} color={colors.muted} />
          <Text style={styles.metaText}>~{provider.averageWaitMinutes} min wait</Text>
        </View>
      </View>

      <View style={styles.footer}>
        <View style={styles.priceBlock}>
          <Text style={styles.priceLabel}>From</Text>
          <Text style={styles.price}>{formatMoney(cheapest, provider.currency)}</Text>
          <Text style={styles.priceMeta}>
            {provider.services.length} service{provider.services.length === 1 ? '' : 's'}
            {provider.services[0] ? ` · ${formatDuration(provider.services[0].durationMin)}` : ''}
          </Text>
        </View>
        <View style={styles.footerRight}>
          {provider.queueCount > 0 ? (
            <Badge label={`${provider.queueCount} in queue`} tone="info" icon="users" />
          ) : (
            <Badge label="Available now" tone="verified" icon="check-circle" />
          )}
          {!provider.bookingEnabled ? <Badge label="Paused" tone="warning" icon="pause-circle" /> : null}
          <View style={[styles.accentDot, { backgroundColor: accent }]} />
        </View>
      </View>

      {/* Inside the card's Pressable, so a tap opens the provider profile. */}
      <View style={styles.profileLink}>
        <Feather name="user" size={13} color={colors.blue} />
        <Text style={styles.profileLinkLabel}>View Profile</Text>
        <Feather name="chevron-right" size={14} color={colors.blue} />
      </View>
    </Pressable>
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
  pressed: { opacity: 0.9, transform: [{ scale: 0.997 }] },
  header: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  headerText: { flex: 1, gap: 3 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  businessName: { ...typography.section, color: colors.navy, flexShrink: 1 },
  specialist: { ...typography.micro, color: colors.muted, fontWeight: '500' },
  tagline: { ...typography.caption, color: colors.body, lineHeight: 18 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '60%' },
  metaText: { ...typography.micro, color: colors.muted, fontWeight: '500' },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  priceBlock: { gap: 1 },
  priceLabel: { ...typography.micro, color: colors.faint, textTransform: 'uppercase', letterSpacing: 0.5 },
  price: { ...typography.title, fontSize: 17, color: colors.navy },
  priceMeta: { ...typography.micro, color: colors.muted, fontWeight: '500' },
  footerRight: { alignItems: 'flex-end', gap: 6 },
  accentDot: { width: 8, height: 8, borderRadius: 4 },
  profileLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: '#0E63B033',
    backgroundColor: '#0E63B00F',
  },
  profileLinkLabel: { ...typography.micro, color: colors.blue, fontWeight: '700', letterSpacing: 0.3 },
});
