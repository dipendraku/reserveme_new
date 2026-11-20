import { AntDesign, Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Redirect, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { WebAuthSheet } from '@/components/auth/web-auth-sheet';
import { BrandLogo } from '@/components/brand-logo';
import { GoogleGlyph } from '@/components/google-glyph';
import { useAuth } from '@/lib/auth/auth-context';
import {
  canUseWebAuth,
  createHandoffId,
  redirectToWebAuth,
  type WebAuthMode,
} from '@/lib/auth/web-auth';
import { homeRouteForRole } from '@/lib/routing';
import { colors } from '@/lib/theme';

const shards = require('@/assets/images/auth-shards.png');

const BG = '#05070F';
const PANEL = 'rgba(255,255,255,0.06)';
const PANEL_BORDER = 'rgba(255,255,255,0.14)';
const FIELD = 'rgba(255,255,255,0.05)';
const FIELD_BORDER = 'rgba(255,255,255,0.12)';

/**
 * Native mobile-first sign-in — a dark, brand-led screen (abstract shard art,
 * uppercase headline, glass panel, Google/Apple row) so the app never looks like
 * a website in a webview. Google, sign-up and password reset still run the real
 * website flows in an in-app browser sheet.
 */
export default function SignInScreen() {
  const { status, user, signIn, signInWithToken } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [reveal, setReveal] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [webMode, setWebMode] = useState<WebAuthMode>('google');
  const [webVisible, setWebVisible] = useState(false);
  const [handoffId, setHandoffId] = useState('');

  if (status === 'signedIn') {
    return <Redirect href={homeRouteForRole(user?.role)} />;
  }

  const goHome = (role: Parameters<typeof homeRouteForRole>[0], verificationRequired?: boolean) => {
    router.replace(verificationRequired ? '/(auth)/verify' : homeRouteForRole(role));
  };

  const submit = async () => {
    if (!email.trim() || !password) {
      setError('Enter your email and password to continue.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    const result = await signIn(email, password, remember);
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? 'Sign in failed.');
      return;
    }
    goHome(result.role, result.verificationRequired);
  };

  const openWebAuth = (mode: WebAuthMode) => {
    setError(null);
    setNotice(null);
    if (!canUseWebAuth()) {
      setError('Add the mobile API key under connection settings first.');
      return;
    }
    if (Platform.OS === 'web') {
      redirectToWebAuth(mode);
      return;
    }
    setHandoffId(createHandoffId());
    setWebMode(mode);
    setWebVisible(true);
  };

  const handleHandoff = async (token: string) => {
    setWebVisible(false);
    setBusy(true);
    setError(null);
    const result = await signInWithToken(token);
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? 'Sign in failed.');
      return;
    }
    goHome(result.role, result.verificationRequired);
  };

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <Image source={shards} style={styles.backdrop} resizeMode="cover" />
      <LinearGradient
        colors={['rgba(5,7,15,0.30)', 'rgba(5,7,15,0.82)', 'rgba(5,7,15,0.96)']}
        locations={[0, 0.42, 1]}
        style={styles.scrim}
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <View style={styles.brandRow}>
              <BrandLogo size={40} onDark />
              <Text style={styles.brandName}>ReserveMe</Text>
            </View>
            <Text style={styles.title}>LOGIN TO{'\n'}YOUR ACCOUNT</Text>
            <Text style={styles.subtitle}>Enter your login information</Text>
          </View>

          <View style={styles.panel}>
            {error ? (
              <View style={styles.errorBox}>
                <Feather name="alert-circle" size={14} color="#FCA5A5" />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}
            {notice ? (
              <View style={styles.noticeBox}>
                <Feather name="info" size={14} color="#93C5FD" />
                <Text style={styles.noticeText}>{notice}</Text>
              </View>
            ) : null}

            <View style={styles.field}>
              <Feather name="mail" size={17} color="rgba(255,255,255,0.5)" />
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="oliveross@gmail.com"
                placeholderTextColor="rgba(255,255,255,0.38)"
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                textContentType="emailAddress"
                style={styles.input}
                accessibilityLabel="Email address"
              />
            </View>

            <View style={styles.field}>
              <Feather name="lock" size={17} color="rgba(255,255,255,0.5)" />
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Password"
                placeholderTextColor="rgba(255,255,255,0.38)"
                secureTextEntry={!reveal}
                autoCapitalize="none"
                autoComplete="password"
                textContentType="password"
                onSubmitEditing={() => void submit()}
                returnKeyType="go"
                style={styles.input}
                accessibilityLabel="Password"
              />
              <Pressable
                onPress={() => setReveal((value) => !value)}
                accessibilityLabel={reveal ? 'Hide password' : 'Show password'}
                hitSlop={10}
              >
                <Feather
                  name={reveal ? 'eye-off' : 'eye'}
                  size={17}
                  color="rgba(255,255,255,0.62)"
                />
              </Pressable>
            </View>

            <View style={styles.helperRow}>
              <Pressable
                onPress={() => setRemember((value) => !value)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: remember }}
                accessibilityLabel="Remember me"
                style={styles.rememberRow}
              >
                <View style={[styles.checkbox, remember && styles.checkboxOn]}>
                  {remember ? <Feather name="check" size={11} color="#FFFFFF" /> : null}
                </View>
                <Text style={styles.helperText}>Remember me</Text>
              </Pressable>
              <Pressable onPress={() => openWebAuth('forgot-password')} hitSlop={8}>
                <Text style={styles.link}>Forgot password</Text>
              </Pressable>
            </View>

            <Pressable
              onPress={() => void submit()}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Login"
              style={({ pressed }) => [styles.loginButton, pressed && styles.pressed, busy && styles.busy]}
            >
              <LinearGradient
                colors={['#3B6BF6', '#1D4ED8']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.loginGradient}
              >
                <Text style={styles.loginLabel}>{busy ? 'SIGNING IN…' : 'LOGIN'}</Text>
              </LinearGradient>
            </Pressable>

            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>Or</Text>
              <View style={styles.dividerLine} />
            </View>

            <View style={styles.providerRow}>
              <Pressable
                onPress={() => openWebAuth('google')}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Continue with Google"
                style={({ pressed }) => [styles.providerButton, pressed && styles.pressed]}
              >
                <GoogleGlyph size={18} />
                <Text style={styles.providerLabel}>GOOGLE</Text>
              </Pressable>
              <Pressable
                onPress={() =>
                  setNotice('Apple sign-in is not available yet — use Google or your password.')
                }
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Continue with Apple"
                style={({ pressed }) => [styles.providerButton, pressed && styles.pressed]}
              >
                <AntDesign name="apple" size={19} color={colors.navy} />
                <Text style={styles.providerLabel}>APPLE</Text>
              </Pressable>
            </View>

            <View style={styles.footerRow}>
              <Text style={styles.footerText}>Don&apos;t have an account? </Text>
              <Pressable onPress={() => openWebAuth('sign-up')} hitSlop={8}>
                <Text style={styles.footerLink}>Sign Up</Text>
              </Pressable>
            </View>
          </View>

          <Pressable
            onPress={() => router.push('/connection')}
            accessibilityLabel="Connection settings"
            style={styles.gear}
          >
            <Feather name="settings" size={15} color="rgba(255,255,255,0.45)" />
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>

      <WebAuthSheet
        visible={webVisible}
        mode={webMode}
        handoffId={handoffId}
        onClose={() => setWebVisible(false)}
        onAuthenticated={(token) => void handleHandoff(token)}
        onIssue={(message) => {
          setWebVisible(false);
          setBusy(false);
          setError(message);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  flex: { flex: 1 },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%' },
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  scroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 36 },
  header: { alignItems: 'center', gap: 10, marginBottom: 22 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  brandName: {
    color: '#FFFFFF',
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 27,
    fontWeight: '800',
    letterSpacing: 1.4,
    textAlign: 'center',
    lineHeight: 34,
  },
  subtitle: { color: 'rgba(255,255,255,0.66)', fontSize: 13, textAlign: 'center' },

  panel: {
    gap: 14,
    paddingHorizontal: 18,
    paddingVertical: 22,
    borderRadius: 22,
    backgroundColor: PANEL,
    borderWidth: 1,
    borderColor: PANEL_BORDER,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(239,68,68,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(248,113,113,0.4)',
  },
  errorText: { flex: 1, color: '#FCA5A5', fontSize: 11.5, lineHeight: 16 },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(59,130,246,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(96,165,250,0.38)',
  },
  noticeText: { flex: 1, color: '#BFDBFE', fontSize: 11.5, lineHeight: 16 },

  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 52,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: FIELD,
    borderWidth: 1,
    borderColor: FIELD_BORDER,
  },
  input: { flex: 1, color: '#FFFFFF', fontSize: 14, paddingVertical: 0 },

  helperRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rememberRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  checkbox: {
    width: 17,
    height: 17,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: '#3B6BF6', borderColor: '#3B6BF6' },
  helperText: { color: 'rgba(255,255,255,0.72)', fontSize: 12 },
  link: { color: '#7FA6FF', fontSize: 12, fontWeight: '600' },

  loginButton: { borderRadius: 14, overflow: 'hidden', marginTop: 2 },
  loginGradient: { height: 52, alignItems: 'center', justifyContent: 'center' },
  loginLabel: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', letterSpacing: 1.2 },
  pressed: { opacity: 0.88 },
  busy: { opacity: 0.7 },

  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 2 },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.22)' },
  dividerText: { color: 'rgba(255,255,255,0.55)', fontSize: 12 },

  providerRow: { flexDirection: 'row', gap: 12 },
  providerButton: {
    flex: 1,
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    borderRadius: 14,
    backgroundColor: '#F5F7FB',
  },
  providerLabel: { color: colors.navy, fontSize: 13, fontWeight: '700', letterSpacing: 0.6 },

  footerRow: { flexDirection: 'row', justifyContent: 'center', marginTop: 6 },
  footerText: { color: 'rgba(255,255,255,0.66)', fontSize: 12.5 },
  footerLink: { color: '#7FA6FF', fontSize: 12.5, fontWeight: '700' },

  gear: { alignSelf: 'center', marginTop: 22, padding: 8 },
});
