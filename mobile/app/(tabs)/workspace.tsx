import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { StyleSheet, Text, View } from 'react-native';

import { AppHeader } from '@/components/app-header';
import { EmptyState, ErrorNotice } from '@/components/feedback';
import { Avatar, Rating } from '@/components/rating';
import { Screen } from '@/components/screen';
import { Badge, Button, Card, Divider, KeyValue, SectionHeader, StatCard } from '@/components/ui';
import { webUrl } from '@/lib/api/client';
import { useProvider } from '@/lib/api/hooks';
import { useAuth } from '@/lib/auth/auth-context';
import { formatMoney, isoDate, relativeTime } from '@/lib/format';
import { colors, radius, spacing, typography } from '@/lib/theme';

/**
 * Professional cockpit: the studio at a glance. Queue actions and service
 * editing stay in the web console (mobile API v1 is read-only for providers).
 */
export default function WorkspaceScreen() {
  const { me, user } = useAuth();
  const providerId = me?.providerId ?? null;
  const { data, isLoading, error, refetch } = useProvider(providerId ?? undefined, isoDate(0));
  const provider = data?.provider;

  return (
    <Screen scroll>
      <AppHeader
        title="Studio cockpit"
        subtitle={provider?.businessName ?? 'Your workspace'}
        right={<Avatar name={user?.name ?? 'You'} url={user?.avatarUrl} size={38} />}
      />

      {!providerId ? (
        <EmptyState
          icon="briefcase"
          title="No studio linked yet"
          message="An administrator needs to connect a provider profile to this account. Contact support if this looks wrong."
          actionLabel="Open profile"
          onAction={() => router.push('/(tabs)/profile')}
        />
      ) : isLoading ? (
        <Card>
          <Text style={styles.loading}>Loading studio insights…</Text>
        </Card>
      ) : error || !provider ? (
        <ErrorNotice
          message={error instanceof Error ? error.message : 'Could not load your studio.'}
          onRetry={() => void refetch()}
        />
      ) : (
        <>
          <Card style={styles.heroCard}>
            <View style={styles.heroRow}>
              <Avatar name={provider.businessName} url={provider.avatarUrl} size={62} />
              <View style={styles.heroText}>
                <Text style={styles.businessName} numberOfLines={2}>
                  {provider.businessName}
                </Text>
                <Text style={styles.specialist}>{provider.name}</Text>
                <View style={styles.badgeRow}>
                  <Badge
                    label={provider.verified ? 'Verified' : 'Verification pending'}
                    tone={provider.verified ? 'verified' : 'warning'}
                    icon={provider.verified ? 'shield' : 'clock'}
                  />
                  <Badge
                    label={provider.bookingEnabled ? 'Bookings open' : 'Bookings paused'}
                    tone={provider.bookingEnabled ? 'info' : 'neutral'}
                    icon="calendar"
                  />
                </View>
              </View>
            </View>

            <Divider />

            <View style={styles.statsRow}>
              <StatCard
                label="Rating"
                value={provider.averageRating.toFixed(1)}
                icon="star"
                tone="warning"
              />
              <StatCard
                label="Reviews"
                value={String(provider.reviewCount)}
                icon="message-circle"
                tone="info"
              />
              <StatCard
                label="In queue"
                value={String(provider.queueCount)}
                icon="users"
                tone="verified"
              />
            </View>

            <View style={styles.statsRow}>
              <StatCard
                label="From"
                value={formatMoney(provider.startingPriceCents, provider.currency)}
                icon="tag"
                tone="neutral"
              />
              <StatCard
                label="Avg wait"
                value={`${provider.averageWaitMinutes} min`}
                icon="clock"
                tone="neutral"
              />
              <StatCard
                label="Services"
                value={String(provider.services.length)}
                icon="list"
                tone="neutral"
              />
            </View>
          </Card>

          <Card style={styles.sectionCard}>
            <SectionHeader
              title="Today's availability"
              subtitle={`${data?.availableSlots.length ?? 0} open slots for ${data?.date ?? isoDate(0)}`}
            />
            {data && data.availableSlots.length > 0 ? (
              <View style={styles.slotWrap}>
                {data.availableSlots.slice(0, 12).map((slot) => (
                  <View key={slot} style={styles.slotChip}>
                    <Text style={styles.slotText}>{slot}</Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.emptyText}>
                No open slots today — check your weekly hours in the web console.
              </Text>
            )}
          </Card>

          <Card style={styles.sectionCard}>
            <SectionHeader
              title="Latest reviews"
              subtitle={`Average ${provider.averageRating.toFixed(1)} from ${provider.reviewCount} reviews`}
              action={<Rating value={provider.averageRating} size={11} />}
            />
            {(data?.reviews ?? []).slice(0, 3).map((review) => (
              <View key={review.id} style={styles.reviewRow}>
                <View style={styles.reviewHeader}>
                  <Text style={styles.reviewName}>{review.customerName}</Text>
                  <Text style={styles.reviewMeta}>{relativeTime(review.createdAt)}</Text>
                </View>
                <Rating value={review.rating} size={11} />
                <Text style={styles.reviewComment} numberOfLines={3}>
                  {review.comment}
                </Text>
                {review.reply ? (
                  <View style={styles.replyBox}>
                    <Feather name="corner-down-right" size={12} color={colors.teal} />
                    <Text style={styles.replyText} numberOfLines={2}>
                      {review.reply}
                    </Text>
                  </View>
                ) : null}
              </View>
            ))}
            {(data?.reviews ?? []).length === 0 ? (
              <Text style={styles.emptyText}>No published reviews yet.</Text>
            ) : null}
          </Card>

          <Card style={styles.sectionCard}>
            <SectionHeader title="Studio details" subtitle="Synced from your web profile" />
            <KeyValue label="Category" value={provider.category} />
            <KeyValue label="Address" value={`${provider.address}, ${provider.district}`} />
            <KeyValue label="Contact" value={provider.phone ?? provider.email ?? '—'} />
            <KeyValue label="Currency" value={provider.currency} />
          </Card>

          <View style={styles.actions}>
            <Button
              label="Share my studio page"
              icon="share-2"
              onPress={() => router.push('/(tabs)/share')}
            />
            <Button
              label="Open public page"
              variant="secondary"
              icon="external-link"
              onPress={() => void WebBrowser.openBrowserAsync(webUrl(`/provider/${provider.id}`))}
            />
            <Button
              label="Manage studio in web console"
              variant="ghost"
              icon="monitor"
              onPress={() => void WebBrowser.openBrowserAsync(webUrl('/dashboard'))}
            />
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: { ...typography.caption, color: colors.muted },
  heroCard: { gap: spacing.md },
  heroRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  heroText: { flex: 1, gap: 3 },
  businessName: { ...typography.title, fontSize: 18, color: colors.navy },
  specialist: { ...typography.micro, color: colors.muted, fontWeight: '500' },
  badgeRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 4 },
  statsRow: { flexDirection: 'row', gap: spacing.sm },
  sectionCard: { gap: spacing.md },
  slotWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  slotChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
  },
  slotText: { ...typography.micro, color: colors.navy },
  emptyText: { ...typography.caption, color: colors.muted, lineHeight: 18 },
  reviewRow: { gap: 4, paddingBottom: spacing.sm },
  reviewHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  reviewName: { ...typography.label, color: colors.navy, fontSize: 12 },
  reviewMeta: { ...typography.micro, color: colors.faint, fontWeight: '500' },
  reviewComment: { ...typography.caption, color: colors.body, lineHeight: 18 },
  replyBox: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'flex-start',
    padding: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.tealSoft,
  },
  replyText: { ...typography.micro, color: colors.success, flex: 1, lineHeight: 16 },
  actions: { gap: spacing.sm, marginTop: spacing.sm },
});
