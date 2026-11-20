import { Feather } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandLogo } from '@/components/brand-logo';
import { Button, Card } from '@/components/ui';
import { providerIdFromQr } from '@/lib/qr';
import { colors, radius, spacing, typography } from '@/lib/theme';

/**
 * Center tab action: scan the QR a provider shows at the counter and jump
 * straight to that provider inside the app (no browser round trip).
 */
export default function ScanScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [message, setMessage] = useState<string | null>(null);
  const [scanned, setScanned] = useState(false);
  const lock = useRef(false);

  const handleScan = (data: string) => {
    if (lock.current) return;
    const providerId = providerIdFromQr(data);
    if (!providerId) {
      setMessage('That QR code is not a ReserveMe provider code. Try the code at the counter.');
      return;
    }
    lock.current = true;
    setScanned(true);
    setMessage(null);
    router.push({ pathname: '/provider/[id]', params: { id: providerId } });
    // Allow another scan when the customer comes back to this tab.
    setTimeout(() => {
      lock.current = false;
      setScanned(false);
    }, 1500);
  };

  if (Platform.OS === 'web') {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        <View style={styles.centered}>
          <Card style={styles.card}>
            <BrandLogo size={34} />
            <Text style={styles.title}>Scanner needs the phone</Text>
            <Text style={styles.body}>
              Open ReserveMe on your mobile device to scan a provider QR code.
            </Text>
          </Card>
        </View>
      </SafeAreaView>
    );
  }

  if (!permission) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        <View style={styles.centered}>
          <Text style={styles.body}>Checking camera access…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        <View style={styles.centered}>
          <Card style={styles.card}>
            <View style={styles.permIcon}>
              <Feather name="camera" size={22} color={colors.blue} />
            </View>
            <Text style={styles.title}>Camera access needed</Text>
            <Text style={styles.body}>
              ReserveMe uses the camera only to scan provider QR codes so you can open their page and
              book.
            </Text>
            <Button
              label="Allow camera"
              icon="camera"
              onPress={() => void requestPermission()}
            />
          </Card>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.scannerRoot}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={scanned ? undefined : (event) => handleScan(event.data)}
      />
      <SafeAreaView style={styles.overlay} edges={['top', 'bottom', 'left', 'right']}>
        <View style={styles.headerRow}>
          <BrandLogo size={28} />
          <Text style={styles.headerTitle}>Scan provider QR</Text>
          <Pressable
            onPress={() => router.push('/(tabs)/discover')}
            accessibilityLabel="Close scanner"
            style={styles.closeButton}
          >
            <Feather name="x" size={18} color="#FFFFFF" />
          </Pressable>
        </View>

        <View style={styles.frameWrap} pointerEvents="none">
          <View style={styles.frame}>
            <View style={[styles.corner, styles.cornerTopLeft]} />
            <View style={[styles.corner, styles.cornerTopRight]} />
            <View style={[styles.corner, styles.cornerBottomLeft]} />
            <View style={[styles.corner, styles.cornerBottomRight]} />
          </View>
        </View>

        <View style={styles.footer}>
          <Text style={styles.hint}>
            Point the camera at the QR code shown by the provider. Their page opens right here in the
            app.
          </Text>
          {message ? <Text style={styles.message}>{message}</Text> : null}
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  centered: { flex: 1, justifyContent: 'center', padding: spacing.lg },
  card: { gap: spacing.md, alignItems: 'center' },
  permIcon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { ...typography.section, color: colors.navy, textAlign: 'center' },
  body: { ...typography.caption, color: colors.body, textAlign: 'center', lineHeight: 20 },
  scannerRoot: { flex: 1, backgroundColor: '#000000' },
  overlay: { flex: 1, justifyContent: 'space-between', backgroundColor: 'rgba(10,22,40,0.28)' },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  headerTitle: { ...typography.section, color: '#FFFFFF', flex: 1 },
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  frameWrap: { alignItems: 'center', justifyContent: 'center' },
  frame: {
    width: 236,
    height: 236,
    borderRadius: radius.lg,
    backgroundColor: 'transparent',
  },
  corner: {
    position: 'absolute',
    width: 34,
    height: 34,
    borderColor: '#FFFFFF',
  },
  cornerTopLeft: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 12 },
  cornerTopRight: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 12 },
  cornerBottomLeft: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderBottomLeftRadius: 12,
  },
  cornerBottomRight: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderBottomRightRadius: 12,
  },
  footer: { padding: spacing.lg, gap: spacing.sm },
  hint: {
    ...typography.caption,
    color: 'rgba(255,255,255,0.9)',
    textAlign: 'center',
    lineHeight: 20,
  },
  message: {
    ...typography.caption,
    color: '#FFFFFF',
    textAlign: 'center',
    backgroundColor: 'rgba(220,38,38,0.85)',
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.sm,
  },
});
