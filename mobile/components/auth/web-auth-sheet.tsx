import { Feather } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { BrandLogo } from '@/components/brand-logo';
import {
  buildWebAuthUrl,
  parseHandoffMessage,
  pollHandoff,
  readHandoffTokenFromUrl,
  remapLoopbackUrl,
  type WebAuthMode,
} from '@/lib/auth/web-auth';
import { getCredentials } from '@/lib/api/client';
import { colors, radius, spacing, typography } from '@/lib/theme';

const TITLES: Record<WebAuthMode, string> = {
  'sign-in': 'Sign in to ReserveMe',
  google: 'Sign in with Google',
  'sign-up': 'Create your account',
  'forgot-password': 'Reset your password',
};

/** Chrome-like UA so Google does not reject the embedded webview. */
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36';

const POLL_INTERVAL_MS = 1500;
const POLL_TIMEOUT_MS = 3 * 60 * 1000;

interface WebAuthSheetProps {
  visible: boolean;
  mode: WebAuthMode;
  /** Opaque id used to poll the site for the finished session (fallback channel). */
  handoffId: string;
  onClose: () => void;
  onAuthenticated: (token: string) => void;
  /** Called when the flow lands on a site this build cannot read (config problem). */
  onIssue?: (message: string) => void;
}

/** Hosts that legitimately appear while signing in. */
const PROVIDER_HOSTS = /(^|\.)(google\.com|gstatic\.com|googleusercontent\.com|supabase\.co)$/i;

function urlHost(url: string): string | null {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

/**
 * Runs the website's own sign-in / sign-up / reset screens in an in-app browser.
 *
 * The finished session is collected through three independent channels so the
 * sheet can never get stuck showing the website:
 *   1. the page posts a token through the React Native bridge;
 *   2. the page navigates to `/auth/mobile-complete?token=…`, which we intercept;
 *   3. we poll the site (`?handoffId=`) for a stashed token — works even when the
 *      webview swallows both messages and navigations.
 */
export function WebAuthSheet({
  visible,
  mode,
  handoffId,
  onClose,
  onAuthenticated,
  onIssue,
}: WebAuthSheetProps) {
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState<string | null>(null);
  /** A URL the sheet navigated to instead of the one it started on. */
  const [override, setOverride] = useState<{ base: string; uri: string } | null>(null);
  const handled = useRef(false);
  const reportedForeign = useRef<string | null>(null);
  const { origin } = getCredentials();
  const ourHost = urlHost(origin) ?? '';
  const baseUri = buildWebAuthUrl(mode, { handoffId });
  const uri = override && override.base === baseUri ? override.uri : baseUri;

  const goTo = (next: string) => {
    setFailed(null);
    setLoading(true);
    setOverride({ base: baseUri, uri: next });
  };

  const finish = useCallback(
    (token: string | null | undefined) => {
      if (!token || handled.current) return;
      handled.current = true;
      onAuthenticated(token);
    },
    [onAuthenticated]
  );

  // Channel 3: poll the site for the stashed token while the sheet is open.
  useEffect(() => {
    if (!visible || !handoffId) return;
    let cancelled = false;

    const tick = async () => {
      if (cancelled || handled.current) return;
      const result = await pollHandoff(handoffId).catch(() => null);
      if (!cancelled && result) finish(result.token);
    };

    void tick();
    const interval = setInterval(() => void tick(), POLL_INTERVAL_MS);
    const stop = setTimeout(() => clearInterval(interval), POLL_TIMEOUT_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
      clearTimeout(stop);
    };
  }, [visible, handoffId, finish]);

  if (Platform.OS === 'web') return null;

  /** Channels 1 and 2 arrive through webview events. */
  const handleMessage = (raw: string) => {
    finish(parseHandoffMessage(raw)?.token);
  };

  const handleUrl = (url: string) => {
    finish(readHandoffTokenFromUrl(url));

    // OAuth returned somewhere this build cannot read (usually because the dev
    // origin is missing from Supabase's Redirect URLs). Tell the user instead of
    // leaving them stranded on a web page that will never reach the app.
    const host = urlHost(url);
    if (!host || host === ourHost || PROVIDER_HOSTS.test(host)) return;
    if (reportedForeign.current === host || handled.current) return;
    reportedForeign.current = host;
    onIssue?.(
      `Sign-in finished on ${host}, which this app can't read. Add ${origin}/auth/callback to Supabase → Authentication → URL Configuration → Redirect URLs, then try again.`
    );
    onClose();
  };

  const close = () => {
    handled.current = false;
    reportedForeign.current = null;
    setFailed(null);
    setLoading(true);
    setOverride(null);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={close}
      presentationStyle="pageSheet"
    >
      <SafeAreaView style={styles.safe} edges={['top', 'bottom', 'left', 'right']}>
        <View style={styles.header}>
          <BrandLogo size={28} />
          <Text style={styles.title} numberOfLines={1}>
            {TITLES[mode]}
          </Text>
          <Pressable onPress={close} accessibilityLabel="Close" style={styles.closeButton}>
            <Feather name="x" size={18} color={colors.navy} />
          </Pressable>
        </View>

        {failed ? (
          <View style={styles.errorWrap}>
            <Feather name="wifi-off" size={26} color={colors.warning} />
            <Text style={styles.errorTitle}>Could not open the sign-in page</Text>
            <Text style={styles.errorBody}>{failed}</Text>
            <Pressable onPress={close} style={styles.errorButton}>
              <Text style={styles.errorButtonLabel}>Go back</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.webWrap}>
            <WebView
              source={{ uri }}
              userAgent={BROWSER_USER_AGENT}
              originWhitelist={['*']}
              sharedCookiesEnabled
              thirdPartyCookiesEnabled
              domStorageEnabled
              javaScriptEnabled
              onMessage={(event) => handleMessage(event.nativeEvent.data)}
              onShouldStartLoadWithRequest={(request) => {
                // Supabase's Site-URL fallback often points at `localhost`, which
                // is the phone itself — re-point it at the origin we can reach.
                const remapped = remapLoopbackUrl(request.url, origin);
                if (remapped) {
                  goTo(remapped);
                  return false;
                }
                handleUrl(request.url);
                return true;
              }}
              onNavigationStateChange={(state) => {
                const remapped = remapLoopbackUrl(state.url, origin);
                if (remapped && remapped !== uri) {
                  goTo(remapped);
                  return;
                }
                if (!state.loading) handleUrl(state.url);
              }}
              onLoadEnd={() => setLoading(false)}
              onError={(event) => {
                const target = event.nativeEvent.url || '';
                const remapped = remapLoopbackUrl(target, origin);
                if (remapped && remapped !== uri) {
                  goTo(remapped);
                  return;
                }
                const host = urlHost(target);
                const description =
                  event.nativeEvent.description || 'Check your network connection and try again.';
                const loopback = /^(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(:|$)/i.test(host ?? '');
                setFailed(
                  host && host !== ourHost
                    ? loopback
                      ? `${description}\n\nThe sign-in page tried to open ${host}, which is this phone — not your server. Point the app at your computer's Wi-Fi address in API connection settings.`
                      : `${description}\n\nThe sign-in page tried to open ${host}, which this phone cannot reach.`
                    : description
                );
                setLoading(false);
              }}
              style={styles.web}
            />
            {loading ? (
              <View style={styles.loadingOverlay} pointerEvents="none">
                <ActivityIndicator size="large" color={colors.blue} />
                <Text style={styles.loadingLabel}>Loading ReserveMe…</Text>
              </View>
            ) : null}
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.card,
  },
  title: { ...typography.label, color: colors.navy, flex: 1 },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.canvas,
  },
  webWrap: { flex: 1 },
  web: { flex: 1, backgroundColor: colors.canvas },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.canvas,
  },
  loadingLabel: { ...typography.micro, color: colors.muted },
  errorWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    padding: spacing.xl,
  },
  errorTitle: { ...typography.section, color: colors.navy, textAlign: 'center' },
  errorBody: { ...typography.caption, color: colors.muted, textAlign: 'center', lineHeight: 18 },
  errorButton: {
    marginTop: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.navy,
  },
  errorButtonLabel: { ...typography.label, color: '#FFFFFF' },
});
