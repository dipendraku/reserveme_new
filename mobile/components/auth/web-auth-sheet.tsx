import { Feather } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { BrandLogo } from '@/components/brand-logo';
import { buildWebAuthUrl, parseHandoffMessage, type WebAuthMode } from '@/lib/auth/web-auth';
import { colors, radius, spacing, typography } from '@/lib/theme';

const TITLES: Record<WebAuthMode, string> = {
  'sign-in': 'Sign in to ReserveMe',
  google: 'Sign in with Google',
  'sign-up': 'Create your account',
  'forgot-password': 'Reset your password',
};

/**
 * Desktop-ish UA so Google's OAuth screen does not reject the embedded webview
 * with "disallowed_useragent" (Google blocks the default WebView UA).
 */
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36';

interface WebAuthSheetProps {
  visible: boolean;
  mode: WebAuthMode;
  onClose: () => void;
  onAuthenticated: (token: string) => void;
}

/**
 * Renders the website's own sign-in page inside the app, so password, Google and
 * password-reset flows are byte-for-byte the web experience. When the site
 * finishes it posts a mobile token back through the React Native bridge.
 */
export function WebAuthSheet({ visible, mode, onClose, onAuthenticated }: WebAuthSheetProps) {
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState<string | null>(null);
  const handled = useRef(false);

  if (Platform.OS === 'web') return null;

  const handleMessage = (raw: string) => {
    const result = parseHandoffMessage(raw);
    if (!result || handled.current) return;
    handled.current = true;
    onAuthenticated(result.token);
  };

  const close = () => {
    handled.current = false;
    setFailed(null);
    setLoading(true);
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
              source={{ uri: buildWebAuthUrl(mode) }}
              userAgent={BROWSER_USER_AGENT}
              originWhitelist={['*']}
              sharedCookiesEnabled
              thirdPartyCookiesEnabled
              domStorageEnabled
              javaScriptEnabled
              onMessage={(event) => handleMessage(event.nativeEvent.data)}
              onLoadEnd={() => setLoading(false)}
              onError={(event) =>
                setFailed(
                  event.nativeEvent.description || 'Check the API connection settings and your network.'
                )
              }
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
