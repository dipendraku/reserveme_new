import { Feather } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import { useMemo, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { AppHeader } from '@/components/app-header';
import { EmptyState } from '@/components/feedback';
import { Avatar } from '@/components/rating';
import { Screen } from '@/components/screen';
import { Badge, Button, Card, SectionHeader } from '@/components/ui';
import { webUrl } from '@/lib/api/client';
import { useProviders } from '@/lib/api/hooks';
import type { ProviderSummary } from '@/lib/api/types';
import { useAuth } from '@/lib/auth/auth-context';
import { colors, radius, spacing, typography } from '@/lib/theme';

/**
 * Share hub: professionals share their own studio card, admins can pick any
 * provider. Sharing sends the studio name plus the public booking link.
 */
export default function ShareScreen() {
  const { me, user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const { data } = useProviders({ limit: 100, sort: 'rating' });
  const [copied, setCopied] = useState<string | null>(null);

  const ownProvider = useMemo<ProviderSummary | null>(() => {
    if (!me?.providerId) return null;
    return data?.providers.find((provider) => provider.id === me.providerId) ?? null;
  }, [data?.providers, me?.providerId]);

  const candidates = useMemo(() => {
    if (!isAdmin) return [];
    return (data?.providers ?? []).slice(0, 12);
  }, [data?.providers, isAdmin]);

  const shareProvider = async (provider: ProviderSummary | null) => {
    const link = webUrl(provider ? `/provider/${provider.id}?src=app` : '/');
    const title = provider?.businessName ?? 'ReserveMe';
    const message = provider
      ? `${provider.businessName} on ReserveMe — ${provider.tagline || provider.category}. Book instantly: ${link}`
      : `Discover verified local services on ReserveMe: ${link}`;

    try {
      await Share.share({ message, title, url: link });
    } catch {
      /* user dismissed the sheet */
    }
  };

  const copyLink = async (provider: ProviderSummary | null) => {
    const link = webUrl(provider ? `/provider/${provider.id}?src=app` : '/');
    await Clipboard.setStringAsync(link);
    setCopied(provider?.id ?? 'root');
    setTimeout(() => setCopied(null), 1800);
  };

  const target = isAdmin ? null : ownProvider;

  return (
    <Screen scroll>
      <AppHeader
        title="Share & invite"
        subtitle={isAdmin ? 'Pick a studio to promote' : 'Grow your bookings'}
        right={<Avatar name={user?.name ?? 'You'} url={user?.avatarUrl} size={38} />}
      />

      {!isAdmin && !ownProvider ? (
        <EmptyState
          icon="share-2"
          title="No studio to share yet"
          message="Once your provider profile is linked to this account your shareable card appears here."
        />
      ) : (
        <Card style={styles.shareCard}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardKicker}>Shareable card</Text>
            <Badge label="Live link" tone="verified" icon="link" />
          </View>

          <View style={styles.identity}>
            <Avatar name={target?.businessName ?? 'ReserveMe'} url={target?.avatarUrl} size={64} />
            <View style={styles.identityText}>
              <Text style={styles.businessName} numberOfLines={2}>
                {target?.businessName ?? 'ReserveMe marketplace'}
              </Text>
              <Text style={styles.tagline} numberOfLines={2}>
                {target ? target.tagline || target.category : 'Verified local services, booked instantly'}
              </Text>
              <View style={styles.badges}>
                {target?.verified ? <Badge label="Verified" tone="verified" icon="shield" /> : null}
                <Badge label={target?.category ?? 'Marketplace'} tone="info" />
              </View>
            </View>
          </View>

          <View style={styles.linkBox}>
            <Feather name="link" size={13} color={colors.muted} />
            <Text style={styles.linkText} numberOfLines={1}>
              {webUrl(target ? `/provider/${target.id}` : '/')}
            </Text>
          </View>

          <View style={styles.actions}>
            <Button
              label="Share card"
              icon="share-2"
              onPress={() => void shareProvider(target)}
            />
            <View style={styles.secondaryRow}>
              <Button
                label={copied === (target?.id ?? 'root') ? 'Link copied' : 'Copy link'}
                variant="secondary"
                icon="copy"
                style={styles.half}
                onPress={() => void copyLink(target)}
              />
              <Button
                label="Preview"
                variant="secondary"
                icon="external-link"
                style={styles.half}
                onPress={() =>
                  void WebBrowser.openBrowserAsync(
                    webUrl(target ? `/provider/${target.id}` : '/')
                  )
                }
              />
            </View>
          </View>
        </Card>
      )}

      {isAdmin ? (
        <Card style={styles.listCard}>
          <SectionHeader
            title="Providers to promote"
            subtitle="Tap a studio to share its card and booking link"
          />
          {candidates.length === 0 ? (
            <Text style={styles.empty}>No providers loaded yet.</Text>
          ) : (
            candidates.map((provider) => (
              <Pressable
                key={provider.id}
                style={styles.providerRow}
                onPress={() => void shareProvider(provider)}
                accessibilityRole="button"
                accessibilityLabel={`Share ${provider.businessName}`}
              >
                <Avatar name={provider.businessName} url={provider.avatarUrl} size={40} />
                <View style={styles.providerText}>
                  <Text style={styles.providerName} numberOfLines={1}>
                    {provider.businessName}
                  </Text>
                  <Text style={styles.providerMeta} numberOfLines={1}>
                    {provider.category} · {provider.averageRating.toFixed(1)}★ · {provider.reviewCount} reviews
                  </Text>
                </View>
                <Feather name="share" size={15} color={colors.blue} />
              </Pressable>
            ))
          )}
        </Card>
      ) : null}

      <Card style={styles.tipCard}>
        <Feather name="zap" size={14} color={colors.blue} />
        <Text style={styles.tipText}>
          Every shared link opens the studio page with a verified booking flow — customers are asked
          to sign in and verify once before their first appointment.
        </Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  shareCard: { gap: spacing.md },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardKicker: {
    ...typography.micro,
    color: colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  identity: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  identityText: { flex: 1, gap: 4 },
  businessName: { ...typography.title, fontSize: 18, color: colors.navy },
  tagline: { ...typography.caption, color: colors.body, lineHeight: 18 },
  badges: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  linkBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
  },
  linkText: { ...typography.micro, color: colors.navy, flex: 1 },
  actions: { gap: spacing.sm },
  secondaryRow: { flexDirection: 'row', gap: spacing.sm },
  half: { flex: 1 },
  listCard: { gap: spacing.md },
  providerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  providerText: { flex: 1, gap: 2 },
  providerName: { ...typography.label, color: colors.navy, fontSize: 13 },
  providerMeta: { ...typography.micro, color: colors.muted, fontWeight: '500' },
  empty: { ...typography.caption, color: colors.muted },
  tipCard: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'flex-start',
    backgroundColor: colors.blueSoft,
    borderColor: '#CFE2F5',
  },
  tipText: { ...typography.micro, color: colors.blueDark, flex: 1, lineHeight: 17, fontWeight: '500' },
});
