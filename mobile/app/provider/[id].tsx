import { Feather } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/feedback';
import { OsmMap } from '@/components/osm-map';
import { Avatar, Rating } from '@/components/rating';
import { Badge, Button, Card, SectionHeader } from '@/components/ui';
import { assetUrl } from '@/lib/api/client';
import { useProvider } from '@/lib/api/hooks';
import { formatDateLabel, formatDuration, formatMoney, isoDate, relativeTime } from '@/lib/format';
import { colors, radius, shadow, spacing, typography } from '@/lib/theme';

const dateOptions = Array.from({ length: 14 }, (_, index) => isoDate(index));

export default function ProviderDetailScreen() {
  const params = useLocalSearchParams<{ id: string; serviceId?: string }>();
  const providerId = typeof params.id === 'string' ? params.id : '';
  const [date, setDate] = useState(dateOptions[0] ?? isoDate(0));
  const [serviceId, setServiceId] = useState<string | undefined>(params.serviceId);
  const [selectedTime, setSelectedTime] = useState<string | null>(null);

  const { data, isLoading, error, refetch, isFetching } = useProvider(providerId, date, serviceId);
  const provider = data?.provider;

  const activeService = useMemo(() => {
    if (!data) return null;
    return (
      data.provider.services.find((service) => service.id === data.selectedServiceId) ??
      data.provider.services[0] ??
      null
    );
  }, [data]);

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safe} edges={['bottom', 'left', 'right']}>
        <View style={styles.loadingWrap}>
          <Text style={styles.loading}>Loading studio…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error || !provider || !data) {
    return (
      <SafeAreaView style={styles.safe} edges={['bottom', 'left', 'right']}>
        <Stack.Screen options={{ title: 'Provider' }} />
        <View style={styles.loadingWrap}>
          <EmptyState
            icon="alert-circle"
            title="Studio unavailable"
            message={error instanceof Error ? error.message : 'This provider could not be loaded.'}
            actionLabel="Retry"
            onAction={() => void refetch()}
          />
        </View>
      </SafeAreaView>
    );
  }

  const cover = assetUrl(provider.coverUrl || provider.avatarUrl);
  const gallery = (provider.galleryImages ?? []).map((image) => assetUrl(image)).filter(Boolean) as string[];
  const videos = provider.videos ?? [];
  const canBook = provider.bookingEnabled;
  const hasCoordinates =
    Number.isFinite(provider.latitude) &&
    Number.isFinite(provider.longitude) &&
    !(provider.latitude === 0 && provider.longitude === 0);
  const directionsUrl = data.contact?.directionsUrl ?? '';
  const whatsAppUrl = data.contact?.whatsAppUrl ?? '';
  const mapEnabled = data.mapEnabled !== false;

  return (
    <SafeAreaView style={styles.safe} edges={['bottom', 'left', 'right']}>
      <Stack.Screen options={{ title: provider.businessName }} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          {cover ? (
            <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : null}
          <LinearGradient
            colors={['rgba(10,22,40,0.15)', 'rgba(10,22,40,0.86)']}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.heroBody}>
            <View style={styles.heroBadges}>
              {provider.verified ? <Badge label="Verified" tone="verified" icon="shield" /> : null}
              <Badge label={provider.category} tone="info" />
              {!canBook ? <Badge label="Bookings paused" tone="warning" icon="pause-circle" /> : null}
            </View>
            <Text style={styles.heroTitle}>{provider.businessName}</Text>
            <Text style={styles.heroSubtitle}>
              {provider.name} · {provider.district || provider.address}
            </Text>
            <Rating value={provider.averageRating} count={provider.reviewCount} size={13} />
          </View>
        </View>

        <View style={styles.body}>
          <Card style={styles.summaryCard}>
            <View style={styles.summaryRow}>
              <Avatar name={provider.businessName} url={provider.avatarUrl} size={52} />
              <View style={styles.summaryText}>
                <Text style={styles.summaryTitle} numberOfLines={1}>
                  {provider.businessName}
                </Text>
                <Text style={styles.summaryMeta} numberOfLines={1}>
                  {provider.tagline || provider.category}
                </Text>
              </View>
              <View style={styles.priceTag}>
                <Text style={styles.priceLabel}>From</Text>
                <Text style={styles.priceValue}>
                  {formatMoney(provider.startingPriceCents, provider.currency)}
                </Text>
              </View>
            </View>

            <View style={styles.infoGrid}>
              <Info icon="map-pin" text={provider.address || provider.landmark || '—'} />
              <Info icon="clock" text={`~${provider.averageWaitMinutes} min average wait`} />
              <Info icon="users" text={`${provider.queueCount} currently in queue`} />
              {provider.phone ? <Info icon="phone" text={provider.phone} /> : null}
            </View>

            {directionsUrl || whatsAppUrl ? (
              <View style={styles.contactRow}>
                {directionsUrl ? (
                  <Pressable
                    onPress={() => void Linking.openURL(directionsUrl)}
                    style={({ pressed }) => [styles.contactButton, pressed && styles.contactPressed]}
                    accessibilityRole="button"
                    accessibilityLabel="Get direction to the provider"
                  >
                    <Feather name="navigation" size={14} color={colors.blue} />
                    <Text style={styles.contactLabel}>Get Direction</Text>
                  </Pressable>
                ) : null}
                {whatsAppUrl ? (
                  <Pressable
                    onPress={() => void Linking.openURL(whatsAppUrl)}
                    style={({ pressed }) => [
                      styles.contactButton,
                      styles.contactButtonWhatsApp,
                      pressed && styles.contactPressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Chat with the provider on WhatsApp"
                  >
                    <Feather name="message-circle" size={14} color={colors.success} />
                    <Text style={[styles.contactLabel, styles.contactLabelWhatsApp]}>
                      Chat with Provider
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </Card>

          {mapEnabled ? (
            hasCoordinates ? (
              <Card style={styles.card}>
                <SectionHeader title="Location" subtitle={provider.address || undefined} />
                <OsmMap
                  latitude={provider.latitude}
                  longitude={provider.longitude}
                  label={provider.businessName}
                  onOpenDirections={
                    directionsUrl ? () => void Linking.openURL(directionsUrl) : undefined
                  }
                />
              </Card>
            ) : (
              <Card style={styles.mapCard}>
                <Feather name="map-pin" size={14} color={colors.muted} />
                <Text style={styles.mapText}>
                  This provider has not pinned a map location yet. Use the address above.
                </Text>
              </Card>
            )
          ) : (
            <Card style={styles.mapCard}>
              <Feather name="map" size={14} color={colors.muted} />
              <Text style={styles.mapText}>
                Map view is disabled by the administrator. Use the address above to find the studio.
              </Text>
            </Card>
          )}

          {provider.description ? (
            <Card style={styles.card}>
              <SectionHeader title="About this studio" />
              <Text style={styles.about}>{provider.description}</Text>
            </Card>
          ) : null}

          <Card style={styles.card}>
            <SectionHeader title="Choose a service" subtitle="Prices in studio currency" />
            {provider.services.map((service) => {
              const active = service.id === (data.selectedServiceId ?? activeService?.id);
              return (
                <Pressable
                  key={service.id}
                  onPress={() => {
                    setServiceId(service.id);
                    setSelectedTime(null);
                  }}
                  style={[styles.serviceRow, active && styles.serviceRowActive]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                >
                  <View style={[styles.radio, active && styles.radioActive]}>
                    {active ? <View style={styles.radioDot} /> : null}
                  </View>
                  <View style={styles.serviceText}>
                    <Text style={styles.serviceName}>{service.name}</Text>
                    <Text style={styles.serviceMeta}>
                      {formatDuration(service.durationMin)}
                      {service.description ? ` · ${service.description}` : ''}
                    </Text>
                  </View>
                  <Text style={styles.servicePrice}>
                    {formatMoney(service.priceCents, provider.currency)}
                  </Text>
                </Pressable>
              );
            })}
            {provider.services.length === 0 ? (
              <Text style={styles.muted}>No bookable services published yet.</Text>
            ) : null}
          </Card>

          <Card style={styles.card}>
            <SectionHeader
              title="Pick a date & time"
              subtitle={isFetching ? 'Refreshing availability…' : formatDateLabel(date)}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.dateRow}
            >
              {dateOptions.map((option) => {
                const active = option === date;
                return (
                  <Pressable
                    key={option}
                    onPress={() => {
                      setDate(option);
                      setSelectedTime(null);
                    }}
                    style={[styles.dateChip, active && styles.dateChipActive]}
                    accessibilityState={{ selected: active }}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.dateChipText, active && styles.dateChipTextActive]}>
                      {formatDateLabel(option)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {data.availableSlots.length === 0 ? (
              <Text style={styles.muted}>No open slots on this date. Try another day.</Text>
            ) : (
              <View style={styles.slotGrid}>
                {data.availableSlots.map((slot) => {
                  const active = slot === selectedTime;
                  return (
                    <Pressable
                      key={slot}
                      onPress={() => setSelectedTime(slot)}
                      style={[styles.slot, active && styles.slotActive]}
                      accessibilityState={{ selected: active }}
                      accessibilityRole="button"
                    >
                      <Text style={[styles.slotText, active && styles.slotTextActive]}>{slot}</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </Card>

          {gallery.length > 0 ? (
            <Card style={styles.card}>
              <SectionHeader title="Studio gallery" />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.galleryRow}>
                {gallery.map((image) => (
                  <Image key={image} source={{ uri: image }} style={styles.galleryImage} contentFit="cover" />
                ))}
              </ScrollView>
            </Card>
          ) : null}

          {videos.length > 0 ? (
            <Card style={styles.card}>
              <SectionHeader title="Service showcase" subtitle={`${videos.length} video${videos.length === 1 ? '' : 's'}`} />
              {videos.map((video, index) => (
                <Pressable
                  key={video}
                  style={styles.videoRow}
                  onPress={() => {
                    const url = assetUrl(video);
                    if (url) void Linking.openURL(url);
                  }}
                  accessibilityRole="link"
                  accessibilityLabel={`Play showcase video ${index + 1}`}
                >
                  <View style={styles.videoIcon}>
                    <Feather name="play" size={14} color="#FFFFFF" />
                  </View>
                  <View style={styles.videoText}>
                    <Text style={styles.videoTitle}>Showcase video {index + 1}</Text>
                    <Text style={styles.videoMeta} numberOfLines={1}>
                      Opens in your media player
                    </Text>
                  </View>
                  <Feather name="external-link" size={14} color={colors.faint} />
                </Pressable>
              ))}
            </Card>
          ) : null}

          <Card style={styles.card}>
            <SectionHeader
              title="Customer reviews"
              subtitle={`${data.reviews.length} published`}
              action={<Rating value={provider.averageRating} size={11} />}
            />
            {data.reviews.map((review) => (
              <View key={review.id} style={styles.reviewRow}>
                <View style={styles.reviewHeader}>
                  <Text style={styles.reviewName}>{review.customerName}</Text>
                  <Text style={styles.reviewMeta}>{relativeTime(review.createdAt)}</Text>
                </View>
                <Rating value={review.rating} size={11} />
                <Text style={styles.reviewComment}>{review.comment}</Text>
                {review.reply ? (
                  <View style={styles.replyBox}>
                    <Feather name="corner-down-right" size={12} color={colors.teal} />
                    <Text style={styles.replyText}>{review.reply}</Text>
                  </View>
                ) : null}
              </View>
            ))}
            {data.reviews.length === 0 ? (
              <Text style={styles.muted}>No reviews yet — be the first to book and rate.</Text>
            ) : null}
          </Card>
        </View>
      </ScrollView>

      <View style={styles.stickyBar}>
        <View style={styles.stickyPrice}>
          <Text style={styles.stickyLabel}>{activeService?.name ?? 'Select a service'}</Text>
          <Text style={styles.stickyValue}>
            {activeService
              ? formatMoney(activeService.priceCents, provider.currency)
              : '—'}
          </Text>
        </View>
        <Button
          label={canBook ? (selectedTime ? 'Continue' : 'Pick a time') : 'Bookings paused'}
          icon="arrow-right"
          fullWidth={false}
          disabled={!canBook || !selectedTime || !activeService}
          onPress={() => {
            if (!activeService || !selectedTime) return;
            router.push({
              pathname: '/book',
              params: {
                providerId: provider.id,
                serviceId: activeService.id,
                date,
                time: selectedTime,
              },
            });
          }}
          style={styles.stickyButton}
        />
      </View>
    </SafeAreaView>
  );
}

function Info({ icon, text }: { icon: keyof typeof Feather.glyphMap; text: string }) {
  return (
    <View style={styles.infoRow}>
      <Feather name={icon} size={12} color={colors.muted} />
      <Text style={styles.infoText} numberOfLines={2}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  content: { paddingBottom: 120 },
  loadingWrap: { flex: 1, justifyContent: 'center', padding: spacing.lg },
  loading: { ...typography.caption, color: colors.muted, textAlign: 'center' },
  hero: { height: 210, justifyContent: 'flex-end' },
  heroBody: { padding: spacing.lg, gap: 4 },
  heroBadges: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginBottom: spacing.xs },
  heroTitle: { ...typography.display, fontSize: 24, color: '#FFFFFF' },
  heroSubtitle: { ...typography.caption, color: 'rgba(255,255,255,0.82)' },
  body: { padding: spacing.lg, gap: spacing.md, marginTop: -spacing.lg },
  summaryCard: { gap: spacing.md },
  summaryRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  summaryText: { flex: 1, gap: 2 },
  summaryTitle: { ...typography.section, color: colors.navy },
  summaryMeta: { ...typography.micro, color: colors.muted, fontWeight: '500' },
  priceTag: { alignItems: 'flex-end' },
  priceLabel: { ...typography.micro, color: colors.faint, textTransform: 'uppercase', letterSpacing: 0.5 },
  priceValue: { ...typography.title, fontSize: 17, color: colors.navy },
  infoGrid: { gap: 6 },
  infoRow: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  infoText: { ...typography.micro, color: colors.body, flex: 1, fontWeight: '500' },
  contactRow: { flexDirection: 'row', gap: spacing.sm },
  contactButton: {
    flex: 1,
    height: 40,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  contactButtonWhatsApp: {
    borderColor: '#BBF7D0',
    backgroundColor: colors.tealSoft,
  },
  contactPressed: { opacity: 0.85 },
  contactLabel: { ...typography.micro, color: colors.navy, fontWeight: '700', fontSize: 11.5 },
  contactLabelWhatsApp: { color: colors.success },
  card: { gap: spacing.md },
  about: { ...typography.caption, color: colors.body, lineHeight: 20 },
  serviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  serviceRowActive: { borderColor: colors.blue, backgroundColor: colors.blueSoft },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioActive: { borderColor: colors.blue },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.blue },
  serviceText: { flex: 1, gap: 2 },
  serviceName: { ...typography.label, color: colors.navy, fontSize: 13 },
  serviceMeta: { ...typography.micro, color: colors.muted, fontWeight: '500' },
  servicePrice: { ...typography.label, color: colors.navy, fontSize: 13 },
  dateRow: { gap: spacing.sm, paddingVertical: 2 },
  dateChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  dateChipActive: { backgroundColor: colors.navy, borderColor: colors.navy },
  dateChipText: { ...typography.micro, color: colors.body },
  dateChipTextActive: { color: '#FFFFFF' },
  slotGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  slot: {
    minWidth: 78,
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  slotActive: { backgroundColor: colors.teal, borderColor: colors.teal },
  slotText: { ...typography.micro, color: colors.navy },
  slotTextActive: { color: '#FFFFFF' },
  galleryRow: { gap: spacing.sm },
  galleryImage: { width: 180, height: 120, borderRadius: radius.md, backgroundColor: colors.canvas },
  videoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
  },
  videoIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoText: { flex: 1, gap: 1 },
  videoTitle: { ...typography.label, color: colors.navy, fontSize: 12 },
  videoMeta: { ...typography.micro, color: colors.muted, fontWeight: '500' },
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
  muted: { ...typography.caption, color: colors.muted },
  mapCard: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderColor: colors.border,
  },
  mapText: { ...typography.micro, color: colors.muted, flex: 1, fontWeight: '500' },
  stickyBar: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    bottom: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.floating,
  },
  stickyPrice: { flex: 1, gap: 1 },
  stickyLabel: { ...typography.micro, color: colors.muted, fontWeight: '500' },
  stickyValue: { ...typography.title, fontSize: 17, color: colors.navy },
  stickyButton: { paddingHorizontal: spacing.xl },
});
