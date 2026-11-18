import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppHeader } from '@/components/app-header';
import { EmptyState, ErrorNotice, ProviderSkeleton } from '@/components/feedback';
import { ProviderCard } from '@/components/provider-card';
import { Avatar } from '@/components/rating';
import { ChipRow, Segmented } from '@/components/segmented';
import { Badge } from '@/components/ui';
import { useProviders } from '@/lib/api/hooks';
import type { ProviderFilters } from '@/lib/api/types';
import { useAuth } from '@/lib/auth/auth-context';
import { colors, radius, spacing, typography } from '@/lib/theme';

type SortKey = 'rating' | 'price' | 'wait';

export default function DiscoverScreen() {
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

  const categories = useMemo(() => {
    const available = data?.categories ?? [];
    return [{ value: 'all', label: 'All services' }, ...available.map((c) => ({ value: c, label: c }))];
  }, [data?.categories]);

  const onRefresh = useCallback(() => {
    void refetch();
  }, [refetch]);

  const firstName = user?.name?.split(' ')[0] ?? 'there';
  const providers = data?.providers ?? [];

  const header = (
    <View style={styles.listHeader}>
      <View style={styles.searchRow}>
        <Feather name="search" size={16} color={colors.faint} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search services, studios or specialists"
          placeholderTextColor={colors.faint}
          style={styles.searchInput}
          accessibilityLabel="Search providers"
          returnKeyType="search"
        />
        {search ? (
          <Pressable onPress={() => setSearch('')} accessibilityLabel="Clear search">
            <Feather name="x" size={16} color={colors.faint} />
          </Pressable>
        ) : null}
      </View>

      <ChipRow options={categories} value={category} onChange={setCategory} />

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
          label="Verified only"
          icon="shield"
          value={verifiedOnly}
          onChange={() => setVerifiedOnly((v) => !v)}
        />
        <Toggle
          label="Accepting bookings"
          icon="calendar"
          value={bookableOnly}
          onChange={() => setBookableOnly((v) => !v)}
        />
      </View>

      {data && data.mapEnabled === false ? (
        <View style={styles.mapNote}>
          <Feather name="map" size={13} color={colors.muted} />
          <Text style={styles.mapNoteText}>
            Map view is turned off by the administrator. Search and filters still work everywhere.
          </Text>
        </View>
      ) : null}

      <View style={styles.resultRow}>
        <Text style={styles.resultText}>
          {isLoading ? 'Loading specialists…' : `${data?.total ?? 0} specialists available`}
        </Text>
        {data ? <Badge label={data.currency} tone="info" icon="credit-card" /> : null}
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
      <AppHeader
        title={`Hi ${firstName}`}
        subtitle="Verified local services near you"
        right={
          <Pressable onPress={() => router.push('/(tabs)/profile')} accessibilityLabel="Open profile">
            <Avatar name={user?.name ?? 'You'} url={user?.avatarUrl} size={38} />
          </Pressable>
        }
      />

      <FlatList
        data={providers}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <ProviderCard
            provider={item}
            onPress={() => router.push({ pathname: '/provider/[id]', params: { id: item.id } })}
          />
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={
          isLoading ? (
            <View style={styles.skeletonList}>
              <ProviderSkeleton />
              <ProviderSkeleton />
              <ProviderSkeleton />
            </View>
          ) : (
            <EmptyState
              icon="search"
              title="No specialists match your filters"
              message="Try a different search term, clear the category filter, or allow all providers."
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
      <Feather name={icon} size={13} color={value ? '#FFFFFF' : colors.body} />
      <Text style={[styles.toggleLabel, value && styles.toggleLabelActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  listContent: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxxl },
  listHeader: { gap: spacing.md, paddingBottom: spacing.md },
  skeletonList: { gap: spacing.md },
  separator: { height: spacing.md },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    height: 46,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: { flex: 1, ...typography.body, color: colors.navy, paddingVertical: 0 },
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
  resultRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  resultText: { ...typography.micro, color: colors.muted, fontWeight: '600' },
});
