import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyState, ErrorNotice, ProviderSkeleton } from '@/components/feedback';
import { ProviderCard } from '@/components/provider-card';
import { Avatar, Rating } from '@/components/rating';
import { Segmented } from '@/components/segmented';
import { Badge } from '@/components/ui';
import { useBookings, useProviders } from '@/lib/api/hooks';
import type { ProviderFilters, ProviderSummary } from '@/lib/api/types';
import { useAuth } from '@/lib/auth/auth-context';
import { formatDateLabel, formatMoney, formatTimeLabel, isoDate } from '@/lib/format';
import { colors, radius, shadow, spacing, typography } from '@/lib/theme';

type SortKey = 'rating' | 'price' | 'wait';

const CATEGORY_ICONS: { test: RegExp; icon: keyof typeof Feather.glyphMap; tint: string }[] = [
  { test: /beauty|groom/i, icon: 'scissors', tint: '#DB2777' },
  { test: /health|wellness/i, icon: 'heart', tint: '#0D9488' },
  { test: /fitness|movement/i, icon: 'activity', tint: '#7C3AED' },
  { test: /creative|photo/i, icon: 'camera', tint: '#0E63B0' },
  { test: /education|music/i, icon: 'music', tint: '#B45309' },
  { test: /home|consult/i, icon: 'home', tint: '#0F766E' },
];

function categoryIcon(category: string) {
  return CATEGORY_ICONS.find((entry) => entry.test.test(category)) ?? {
    icon: 'grid' as const,
    tint: colors.blue,
  };
}

/**
 * Mobile-first home: profile identity + a dedicated professional search, quick
 * category entry points, the customer's next appointment and the specialist feed.
 */
export default function HomeScreen() {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [sort, setSort] = useState<SortKey>('rating');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [bookableOnly, setBookableOnly] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 350);
    return () => clearTimeout(timer);
  }, [search]);

  const filters = useMemo<ProviderFilters>(
    () => ({
      q: query || undefined,
      category: category === 'all' ? undefined : category,
      sort,
      verified: verifiedOnly || undefined,
      bookable: bookableOnly || undefined,
      limit: 50,
    }),
    [query, category, sort, verifiedOnly, bookableOnly]
  );

  const { data, isLoading, isRefetching, refetch, error } = useProviders(filters);
  const { data: bookingData } = useBookings('all');

  const providers = data?.providers ?? [];

  const featured = useMemo(() => providers.filter((item) => item.verified).slice(0, 6), [providers]);

  const nextBooking = useMemo(() => {
    if (user?.role !== 'customer') return null;
    return (
      (bookingData?.bookings ?? [])
        .filter(
          (booking) =>
            booking.status === 'pending' ||
            booking.status === 'confirmed' ||
            booking.status === 'checked_in'
        )
        .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`))[0] ?? null
    );
  }, [bookingData?.bookings, user?.role]);

  const categories = useMemo(() => {
    const available = data?.categories ?? [];
    return [{ value: 'all', label: 'All' }, ...available.map((c) => ({ value: c, label: c }))];
  }, [data?.categories]);

  const onRefresh = useCallback(() => {
    void refetch();
  }, [refetch]);

  const firstName = user?.name?.split(' ')[0] ?? 'there';
  const today = formatDateLabel(isoDate(0));

  const openProvider = (id: string) =>
    router.push({ pathname: '/provider/[id]', params: { id } });

  const header = (
    <View style={styles.header}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => router.push('/(tabs)/profile')}
          accessibilityLabel="Open profile"
          style={styles.identity}
        >
          <Avatar name={user?.name ?? 'You'} url={user?.avatarUrl} size={46} />
          <View style={styles.identityText}>
            <Text style={styles.greeting}>Hi {firstName}</Text>
            <View style={styles.locationRow}>
              <Feather name="map-pin" size={11} color={colors.muted} />
              <Text style={styles.location}>Near you · {today}</Text>
            </View>
          </View>
        </Pressable>
        <Pressable
          onPress={() => router.push('/(tabs)/bookings')}
          accessibilityLabel="My bookings"
          style={styles.bell}
        >
          <Feather name="bell" size={17} color={colors.navy} />
          {nextBooking ? <View style={styles.bellDot} /> : null}
        </Pressable>
      </View>

      <LinearGradient
        colors={['#0A1628', '#10376A', '#0E63B0']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}
      >
        <Text style={styles.heroKicker}>Book verified specialists</Text>
        <Text style={styles.heroTitle}>What service{'\n'}do you need today?</Text>

        <View style={styles.searchBox}>
          <Feather name="search" size={17} color={colors.faint} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search professionals, studios, services"
            placeholderTextColor={colors.faint}
            style={styles.searchInput}
            accessibilityLabel="Search professionals"
            returnKeyType="search"
          />
          {search ? (
            <Pressable onPress={() => setSearch('')} accessibilityLabel="Clear search" hitSlop={8}>
              <Feather name="x" size={16} color={colors.faint} />
            </Pressable>
          ) : (
            <View style={styles.searchFilter}>
              <Feather name="sliders" size={14} color={colors.blue} />
            </View>
          )}
        </View>

        <View style={styles.heroMeta}>
          <View style={styles.heroMetaItem}>
            <Feather name="shield" size={12} color="#7DD3FC" />
            <Text style={styles.heroMetaText}>
              {data ? `${data.total} verified pros` : 'Verified pros'}
            </Text>
          </View>
          <View style={styles.heroMetaItem}>
            <Feather name="clock" size={12} color="#7DD3FC" />
            <Text style={styles.heroMetaText}>Live queue times</Text>
          </View>
        </View>
      </LinearGradient>

      <View style={styles.categories}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryRow}>
          {categories.map((item) => {
            const active = item.value === category;
            const { icon, tint } = categoryIcon(item.label);
            return (
              <Pressable
                key={item.value}
                onPress={() => setCategory(item.value)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={styles.categoryTile}
              >
                <View
                  style={[
                    styles.categoryIcon,
                    { backgroundColor: active ? tint : `${tint}1A` },
                  ]}
                >
                  <Feather
                    name={item.value === 'all' ? 'grid' : icon}
                    size={17}
                    color={active ? '#FFFFFF' : tint}
                  />
                </View>
                <Text style={[styles.categoryLabel, active && styles.categoryLabelActive]} numberOfLines={1}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {nextBooking ? (
        <Pressable
          onPress={() => router.push('/(tabs)/bookings')}
          accessibilityRole="button"
          accessibilityLabel="Next appointment"
          style={styles.nextCard}
        >
          <View style={styles.nextIcon}>
            <Feather name="calendar" size={16} color={colors.teal} />
          </View>
          <View style={styles.nextText}>
            <Text style={styles.nextKicker}>Next appointment</Text>
            <Text style={styles.nextTitle} numberOfLines={1}>
              {nextBooking.serviceName}
            </Text>
            <Text style={styles.nextMeta} numberOfLines={1}>
              {nextBooking.providerBusinessName} · {formatDateLabel(nextBooking.date)} ·{' '}
              {formatTimeLabel(nextBooking.time)}
            </Text>
          </View>
          <View style={styles.nextRight}>
            <Badge label={`#${nextBooking.queueOrder}`} tone="verified" />
            <Text style={styles.nextPrice}>
              {formatMoney(nextBooking.priceCents, nextBooking.currency)}
            </Text>
          </View>
        </Pressable>
      ) : null}

      <View style={styles.controls}>
        <Segmented
          options={[
            { value: 'rating', label: 'Top rated' },
            { value: 'price', label: 'Lowest price' },
            { value: 'wait', label: 'Shortest wait' },
          ]}
          value={sort}
          onChange={setSort}
        />
        <View style={styles.toggleRow}>
          <Toggle
            label="Verified"
            icon="shield"
            value={verifiedOnly}
            onChange={() => setVerifiedOnly((v) => !v)}
          />
          <Toggle
            label="Bookable now"
            icon="calendar"
            value={bookableOnly}
            onChange={() => setBookableOnly((v) => !v)}
          />
        </View>
      </View>

      {data && data.mapEnabled === false ? (
        <View style={styles.mapNote}>
          <Feather name="map" size={13} color={colors.muted} />
          <Text style={styles.mapNoteText}>
            Map view is turned off. Search, filters and booking still work everywhere.
          </Text>
        </View>
      ) : null}

      {featured.length > 0 && category === 'all' && !query ? (
        <View style={styles.featuredBlock}>
          <View style={styles.sectionRow}>
            <Text style={styles.sectionTitle}>Featured near you</Text>
            <Text style={styles.sectionHint}>Top rated</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.featuredRow}>
            {featured.map((provider) => (
              <FeaturedCard key={provider.id} provider={provider} onPress={() => openProvider(provider.id)} />
            ))}
          </ScrollView>
        </View>
      ) : null}

      <View style={styles.sectionRow}>
        <Text style={styles.sectionTitle}>
          {query || category !== 'all' ? 'Search results' : 'All specialists'}
        </Text>
        <Text style={styles.sectionHint}>{isLoading ? 'Loading…' : `${data?.total ?? 0} found`}</Text>
      </View>

      {error ? (
        <ErrorNotice
          message={error instanceof Error ? error.message : 'Could not load providers.'}
          onRetry={onRefresh}
        />
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <FlatList
        data={providers}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <ProviderCard provider={item} onPress={() => openProvider(item.id)} />}
        ListHeaderComponent={header}
        ListEmptyComponent={
          isLoading ? (
            <View style={styles.skeletonList}>
              <ProviderSkeleton />
              <ProviderSkeleton />
            </View>
          ) : (
            <EmptyState
              icon="search"
              title="No specialists match your filters"
              message="Try another search term, pick a different category, or clear the filters."
              actionLabel="Reset filters"
              onAction={() => {
                setSearch('');
                setCategory('all');
                setVerifiedOnly(false);
                setBookableOnly(false);
              }}
            />
          )
        }
        contentContainerStyle={styles.listContent}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={onRefresh}
            tintColor={colors.blue}
            colors={[colors.blue]}
          />
        }
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
}

function FeaturedCard({
  provider,
  onPress,
}: {
  provider: ProviderSummary;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${provider.businessName}, featured`}
      style={({ pressed }) => [styles.featuredCard, pressed && styles.pressed]}
    >
      <View style={styles.featuredTop}>
        <Avatar name={provider.businessName} url={provider.avatarUrl} size={44} />
        {provider.verified ? (
          <View style={styles.verifiedPill}>
            <Feather name="shield" size={10} color={colors.success} />
          </View>
        ) : null}
      </View>
      <Text style={styles.featuredName} numberOfLines={1}>
        {provider.businessName}
      </Text>
      <Text style={styles.featuredCategory} numberOfLines={1}>
        {provider.category}
      </Text>
      <Rating value={provider.averageRating} count={provider.reviewCount} size={10} />
      <View style={styles.featuredFooter}>
        <Text style={styles.featuredPrice}>
          {formatMoney(provider.startingPriceCents, provider.currency)}
        </Text>
        <Text style={styles.featuredWait}>~{provider.averageWaitMinutes} min</Text>
      </View>
      <View style={styles.featuredProfile}>
        <Text style={styles.featuredProfileLabel}>View Profile</Text>
        <Feather name="chevron-right" size={12} color={colors.blue} />
      </View>
    </Pressable>
  );
}

function Toggle({
  label,
  icon,
  value,
  onChange,
}: {
  label: string;
  icon: keyof typeof Feather.glyphMap;
  value: boolean;
  onChange: () => void;
}) {
  return (
    <Pressable
      onPress={onChange}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      style={[styles.toggle, value && styles.toggleActive]}
    >
      <Feather name={icon} size={12} color={value ? '#FFFFFF' : colors.body} />
      <Text style={[styles.toggleLabel, value && styles.toggleLabelActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  listContent: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxxl + 28 },
  separator: { height: spacing.md },
  skeletonList: { gap: spacing.md },
  header: { gap: spacing.md, paddingBottom: spacing.md },
  pressed: { opacity: 0.9 },

  topBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flex: 1 },
  identityText: { gap: 2 },
  greeting: { ...typography.title, fontSize: 19, color: colors.navy },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  location: { ...typography.micro, color: colors.muted, fontWeight: '500' },
  bell: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  bellDot: {
    position: 'absolute',
    top: 9,
    right: 10,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.danger,
  },

  hero: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.xl,
    ...shadow.floating,
  },
  heroKicker: {
    ...typography.micro,
    color: '#7DD3FC',
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  heroTitle: { ...typography.display, fontSize: 22, color: '#FFFFFF', lineHeight: 28 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    height: 50,
    paddingLeft: spacing.md,
    paddingRight: 6,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    marginTop: 2,
  },
  searchInput: { flex: 1, ...typography.body, color: colors.navy, paddingVertical: 0 },
  searchFilter: {
    width: 38,
    height: 38,
    borderRadius: radius.sm,
    backgroundColor: colors.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroMeta: { flexDirection: 'row', gap: spacing.lg },
  heroMetaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  heroMetaText: { ...typography.micro, color: 'rgba(255,255,255,0.82)', fontWeight: '500' },

  categories: { marginHorizontal: -spacing.lg },
  categoryRow: { gap: spacing.md, paddingHorizontal: spacing.lg },
  categoryTile: { width: 64, alignItems: 'center', gap: 6 },
  categoryIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryLabel: { ...typography.micro, color: colors.body, textAlign: 'center' },
  categoryLabelActive: { color: colors.navy, fontWeight: '700' },

  nextCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: '#CDEDE4',
    ...shadow.card,
  },
  nextIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    backgroundColor: colors.tealSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextText: { flex: 1, gap: 1 },
  nextKicker: { ...typography.micro, color: colors.teal, fontWeight: '700', letterSpacing: 0.4 },
  nextTitle: { ...typography.section, fontSize: 14, color: colors.navy },
  nextMeta: { ...typography.micro, color: colors.muted, fontWeight: '500' },
  nextRight: { alignItems: 'flex-end', gap: 3 },
  nextPrice: { ...typography.label, fontSize: 13, color: colors.navy },

  controls: { gap: spacing.md },
  toggleRow: { flexDirection: 'row', gap: spacing.sm },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  toggleActive: { backgroundColor: colors.navy, borderColor: colors.navy },
  toggleLabel: { ...typography.micro, color: colors.body, fontWeight: '600' },
  toggleLabelActive: { color: '#FFFFFF' },

  mapNote: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
    padding: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: '#F1F5F9',
  },
  mapNoteText: { ...typography.micro, color: colors.muted, flex: 1, fontWeight: '500' },

  featuredBlock: { gap: spacing.sm, marginHorizontal: -spacing.lg },
  featuredRow: { gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: 2 },
  featuredCard: {
    width: 180,
    gap: 5,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  featuredTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  verifiedPill: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.tealSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featuredName: { ...typography.label, fontSize: 13, color: colors.navy },
  featuredCategory: { ...typography.micro, color: colors.muted, fontWeight: '500' },
  featuredFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 3,
  },
  featuredPrice: { ...typography.label, fontSize: 13, color: colors.navy },
  featuredWait: { ...typography.micro, color: colors.muted, fontWeight: '500' },
  featuredProfile: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    marginTop: 4,
    paddingVertical: 6,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: '#0E63B033',
    backgroundColor: '#0E63B00F',
  },
  featuredProfileLabel: { ...typography.micro, color: colors.blue, fontWeight: '700' },

  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    marginHorizontal: -spacing.lg,
  },
  sectionTitle: { ...typography.section, color: colors.navy },
  sectionHint: { ...typography.micro, color: colors.muted, fontWeight: '600' },
});
