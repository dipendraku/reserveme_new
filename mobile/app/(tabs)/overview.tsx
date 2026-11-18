import { Feather } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppHeader } from '@/components/app-header';
import { ErrorNotice } from '@/components/feedback';
import { Avatar, Rating } from '@/components/rating';
import { Screen } from '@/components/screen';
import { Badge, Button, Card, SectionHeader, StatCard } from '@/components/ui';
import { webUrl } from '@/lib/api/client';
import { useProviders } from '@/lib/api/hooks';
import { useAuth } from '@/lib/auth/auth-context';
import { colors, radius, spacing, typography } from '@/lib/theme';

/**
 * Admin overview: marketplace health from the mobile API. Destructive admin
 * actions remain in the web console (documented v1 boundary).
 */
export default function OverviewScreen() {
  const { user } = useAuth();
  const { data, isLoading, error, refetch } = useProviders({ limit: 100, sort: 'rating' });
  const providers = data?.providers ?? [];

  const summary = useMemo(() => {
    const verified = providers.filter((provider) => provider.verified).length;
    const bookable = providers.filter((provider) => provider.bookingEnabled).length;
    const queue = providers.reduce((total, provider) => total + provider.queueCount, 0);
    const rating =
      providers.length === 0
        ? 0
        : providers.reduce((total, provider) => total + provider.averageRating, 0) / providers.length;
    return { verified, bookable, queue, rating };
  }, [providers]);

  return (
    <Screen scroll>
      <AppHeader
        title="Marketplace overview"
        subtitle={`${user?.name ?? 'Administrator'} · admin console`}
        right={<Avatar name={user?.name ?? 'Admin'} url={user?.avatarUrl} size={38} />}
      />

      {error ? (
        <ErrorNotice
          message={error instanceof Error ? error.message : 'Could not load marketplace data.'}
          onRetry={() => void refetch()}
        />
      ) : null}

      <Card style={styles.card}>
        <SectionHeader
          title="Provider network"
          subtitle={isLoading ? 'Loading…' : `${data?.total ?? 0} listed studios`}
        />
        <View style={styles.statsRow}>
          <StatCard label="Providers" value={String(providers.length)} icon="briefcase" tone="info" />
          <StatCard label="Verified" value={String(summary.verified)} icon="shield" tone="verified" />
          <StatCard label="Bookable" value={String(summary.bookable)} icon="calendar" tone="neutral" />
        </View>
        <View style={styles.statsRow}>
          <StatCard label="In queue" value={String(summary.queue)} icon="users" tone="warning" />
          <StatCard
            label="Avg rating"
            value={summary.rating.toFixed(2)}
            icon="star"
            tone="warning"
          />
          <StatCard
            label="Categories"
            value={String(data?.categories.length ?? 0)}
            icon="layers"
            tone="neutral"
          />
        </View>
      </Card>

      <Card style={styles.card}>
        <SectionHeader title="Categories" subtitle="Live service taxonomy" />
        <View style={styles.categoryWrap}>
          {(data?.categories ?? []).map((category) => (
            <Badge key={category} label={category} tone="info" />
          ))}
        </View>
      </Card>

      <Card style={styles.card}>
        <SectionHeader title="Top rated studios" subtitle="Sorted by customer rating" />
        {providers.slice(0, 6).map((provider) => (
          <View key={provider.id} style={styles.providerRow}>
            <Avatar name={provider.businessName} url={provider.avatarUrl} size={38} />
            <View style={styles.providerText}>
              <Text style={styles.providerName} numberOfLines={1}>
                {provider.businessName}
              </Text>
              <Rating value={provider.averageRating} count={provider.reviewCount} size={10} />
            </View>
            <Badge
              label={provider.verified ? 'Verified' : 'Pending'}
              tone={provider.verified ? 'verified' : 'warning'}
            />
          </View>
        ))}
        {providers.length === 0 ? <Text style={styles.empty}>No providers loaded.</Text> : null}
      </Card>

      <Card style={styles.consoleCard}>
        <View style={styles.consoleHeader}>
          <View style={styles.consoleIcon}>
            <Feather name="monitor" size={16} color={colors.blue} />
          </View>
          <View style={styles.consoleText}>
            <Text style={styles.consoleTitle}>Full admin console on the web</Text>
            <Text style={styles.consoleBody}>
              User moderation, commission settlement, SMS/SMTP and mobile API keys are managed in the
              web console.
            </Text>
          </View>
        </View>
        <View style={styles.actions}>
          <Button
            label="Open admin console"
            icon="external-link"
            onPress={() => void WebBrowser.openBrowserAsync(webUrl('/admin'))}
          />
          <Pressable
            style={styles.refreshRow}
            onPress={() => void refetch()}
            accessibilityRole="button"
          >
            <Feather name="refresh-cw" size={13} color={colors.blue} />
            <Text style={styles.refreshText}>Refresh marketplace data</Text>
          </Pressable>
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  statsRow: { flexDirection: 'row', gap: spacing.sm },
  categoryWrap: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  providerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  providerText: { flex: 1, gap: 3 },
  providerName: { ...typography.label, color: colors.navy, fontSize: 13 },
  empty: { ...typography.caption, color: colors.muted },
  consoleCard: { gap: spacing.md, backgroundColor: colors.blueSoft, borderColor: '#CFE2F5' },
  consoleHeader: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  consoleIcon: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#CFE2F5',
  },
  consoleText: { flex: 1, gap: 3 },
  consoleTitle: { ...typography.label, color: colors.navy, fontSize: 13 },
  consoleBody: { ...typography.micro, color: colors.blueDark, lineHeight: 17, fontWeight: '500' },
  actions: { gap: spacing.sm },
  refreshRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  refreshText: { ...typography.micro, color: colors.blue },
});
