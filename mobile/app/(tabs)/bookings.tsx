import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppHeader } from '@/components/app-header';
import { BookingCard } from '@/components/booking-card';
import { EmptyState, ErrorNotice } from '@/components/feedback';
import { Segmented } from '@/components/segmented';
import { Button } from '@/components/ui';
import { useBookings, useCancelBooking } from '@/lib/api/hooks';
import type { Booking } from '@/lib/api/types';
import { useAuth } from '@/lib/auth/auth-context';
import { colors, radius, spacing, typography } from '@/lib/theme';

type Segment = 'upcoming' | 'completed' | 'cancelled';

const upcomingStatuses: Booking['status'][] = ['pending', 'confirmed', 'checked_in'];

export default function BookingsScreen() {
  const { me, user } = useAuth();
  const [segment, setSegment] = useState<Segment>('upcoming');
  const { data, isLoading, isRefetching, refetch, error } = useBookings('all');
  const cancelMutation = useCancelBooking();

  const bookings = data?.bookings ?? [];

  const filtered = useMemo(() => {
    const list = bookings.filter((booking) => {
      if (segment === 'upcoming') return upcomingStatuses.includes(booking.status);
      if (segment === 'completed') return booking.status === 'completed';
      return booking.status === 'cancelled';
    });
    return list.sort((a, b) => `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`));
  }, [bookings, segment]);

  const counts = useMemo(
    () => ({
      upcoming: bookings.filter((b) => upcomingStatuses.includes(b.status)).length,
      completed: bookings.filter((b) => b.status === 'completed').length,
      cancelled: bookings.filter((b) => b.status === 'cancelled').length,
    }),
    [bookings]
  );

  const needsVerification = user?.role === 'customer' && me?.verification.bothVerified === false;

  const confirmCancel = (booking: Booking) => {
    Alert.alert(
      'Cancel booking?',
      `${booking.serviceName} on ${booking.date} at ${booking.time} will be released for other customers.`,
      [
        { text: 'Keep it', style: 'cancel' },
        {
          text: 'Cancel booking',
          style: 'destructive',
          onPress: () => {
            cancelMutation.mutate(booking.id, {
              onError: (cancelError) => {
                Alert.alert(
                  'Could not cancel',
                  cancelError instanceof Error ? cancelError.message : 'Please try again.'
                );
              },
            });
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <AppHeader
        title="My bookings"
        subtitle={`${counts.upcoming} upcoming · ${counts.completed} completed`}
        right={
          <Pressable
            onPress={() => void refetch()}
            accessibilityLabel="Refresh bookings"
            style={styles.iconButton}
          >
            <Feather name="refresh-cw" size={15} color={colors.navy} />
          </Pressable>
        }
      />

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.content}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListHeaderComponent={
          <View style={styles.header}>
            {needsVerification ? (
              <Pressable
                style={styles.verifyBanner}
                onPress={() => router.push('/(auth)/verify')}
                accessibilityRole="button"
              >
                <Feather name="shield-off" size={15} color={colors.warning} />
                <View style={styles.verifyText}>
                  <Text style={styles.verifyTitle}>Verify to unlock booking</Text>
                  <Text style={styles.verifyBody}>
                    Confirm both your email and mobile number to book new services.
                  </Text>
                </View>
                <Feather name="chevron-right" size={16} color={colors.warning} />
              </Pressable>
            ) : null}

            <Segmented
              options={[
                { value: 'upcoming', label: `Upcoming ${counts.upcoming || ''}`.trim() },
                { value: 'completed', label: 'Completed' },
                { value: 'cancelled', label: 'Cancelled' },
              ]}
              value={segment}
              onChange={setSegment}
            />

            {error ? (
              <ErrorNotice
                message={error instanceof Error ? error.message : 'Could not load bookings.'}
                onRetry={() => void refetch()}
              />
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <BookingCard
            booking={item}
            cancelling={cancelMutation.isPending && cancelMutation.variables === item.id}
            onCancel={() => confirmCancel(item)}
            onOpenProvider={() =>
              router.push({ pathname: '/provider/[id]', params: { id: item.providerId } })
            }
          />
        )}
        ListEmptyComponent={
          isLoading ? (
            <Text style={styles.loading}>Loading your bookings…</Text>
          ) : (
            <EmptyState
              icon="calendar"
              title={segment === 'upcoming' ? 'No upcoming appointments' : 'Nothing here yet'}
              message={
                segment === 'upcoming'
                  ? 'Browse verified specialists and book your next appointment in a few taps.'
                  : 'Bookings you complete or cancel will appear in this list.'
              }
              actionLabel="Find a specialist"
              onAction={() => router.push('/(tabs)/discover')}
            />
          )
        }
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => void refetch()}
            tintColor={colors.blue}
            colors={[colors.blue]}
          />
        }
        showsVerticalScrollIndicator={false}
      />

      {filtered.length > 0 ? (
        <View style={styles.footer}>
          <Button
            label="Book another service"
            icon="plus"
            onPress={() => router.push('/(tabs)/discover')}
          />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  content: { paddingHorizontal: spacing.lg, paddingBottom: 120 },
  header: { gap: spacing.md, paddingBottom: spacing.md },
  separator: { height: spacing.md },
  iconButton: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verifyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: '#FDE68A',
    backgroundColor: colors.warningSoft,
  },
  verifyText: { flex: 1, gap: 2 },
  verifyTitle: { ...typography.label, color: colors.warning, fontSize: 12 },
  verifyBody: { ...typography.micro, color: colors.warning, fontWeight: '500', lineHeight: 15 },
  loading: { ...typography.caption, color: colors.muted, textAlign: 'center', paddingVertical: spacing.xl },
  footer: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    bottom: spacing.lg,
  },
});
