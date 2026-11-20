import { Feather } from '@expo/vector-icons';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { WebAuthSheet } from '@/components/auth/web-auth-sheet';
import { BrandLogo } from '@/components/brand-logo';
import { GoogleGlyph } from '@/components/google-glyph';
import { Screen } from '@/components/screen';
import { Button } from '@/components/ui';
import { useAuth } from '@/lib/auth/auth-context';
import {
  canUseWebAuth,
  redirectToWebAuth,
  type WebAuthMode,
} from '@/lib/auth/web-auth';
import { homeRouteForRole } from '@/lib/routing';
import { colors, radius, shadow, spacing, typography } from '@/lib/theme';

/**
 * Brand-focused sign-in that mirrors the website card: logo + "Sign In", the
 * email/password form with a forgot-password link, and "Continue with Google".
 * Google (and account creation / password reset) run the website flow so the
 * app never diverges from the web product.
 */
export default function SignInScreen() {
  const { status, user, signIn, signInWithToken } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [webMode, setWebMode] = useState<WebAuthMode>('sign-in');
  const [webVisible, setWebVisible] = useState(false);

  if (status === 'signedIn') {
    return <Redirect href={homeRouteForRole(user?.role)} />;
  }

  const goHome = (role: Parameters<typeof homeRouteForRole>[0], verificationRequired?: boolean) => {
    router.replace(verificationRequired ? '/(auth)/verify' : homeRouteForRole(role));
  };

  const submitPassword = async () => {
    if (!email.trim() || !password) {
      setError('Enter your email and password to continue.');
      return;
    }
    setBusy(true);
    setError(null);
    const result = await signIn(email, password);
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? 'Sign in failed.');
      return;
    }
    goHome(result.role, result.verificationRequired);
  };

  const openWebAuth = (mode: WebAuthMode) => {
    if (!canUseWebAuth()) {
      setError('Add the mobile API key under connection settings first.');
      return;
    }
    setError(null);
    if (Platform.OS === 'web') {
      // Browser preview: the site signs in, then redirects back with a token.
      redirectToWebAuth(mode);
      return;
    }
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
    <Screen edges={['top', 'bottom', 'left', 'right']} keyboardAware contentStyle={styles.page}>
      <View style={styles.card}>
        <View style={styles.card}>
          <View style={styles.titleRow}>
            <BrandLogo size={32} />
            <Text style={styles.title}>Sign In</Text>
          </View>
          <Text style={styles.subtitle}>
            Access your ReserveMe bookings, professional studio cockpit, or admin console.
          </Text>

          {error ? (
            <View style={styles.errorBox}>
              <Feather name="alert-circle" size={14} color={colors.danger} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <View style={styles.field}>
            <Text style={styles.label}>Email Address</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor={colors.faint}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
              style={styles.input}
              accessibilityLabel="Email Address"
            />
          </View>

          <View style={styles.field}>
            <View style={styles.labelRow}>
              <Text style={styles.label}>Password</Text>
              <Pressable
                onPress={() => openWebAuth('forgot-password')}
                accessibilityRole="link"
                accessibilityLabel="Forgot password?"
                hitSlop={8}
              >
                <Text style={styles.link}>Forgot password?</Text>
              </Pressable>
            </View>
            <View style={styles.passwordRow}>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••"
                placeholderTextColor={colors.faint}
                secureTextEntry={!reveal}
                autoCapitalize="none"
                autoComplete="password"
                textContentType="password"
                onSubmitEditing={() => void submitPassword()}
                returnKeyType="go"
                style={[styles.input, styles.passwordInput]}
                accessibilityLabel="Password"
              />
              <Pressable
                onPress={() => setReveal((value) => !value)}
                accessibilityLabel={reveal ? 'Hide password' : 'Show password'}
                style={styles.eyeButton}
              >
                <Feather name={reveal ? 'eye-off' : 'eye'} size={17} color={colors.faint} />
              </Pressable>
            </View>
          </View>

          <Button
            label={busy ? 'Signing in…' : 'Sign In with Password'}
            variant="blue"
            loading={busy}
            onPress={() => void submitPassword()}
          />

          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerLabel}>OR</Text>
            <View style={styles.dividerLine} />
          </View>

          <Pressable
            onPress={() => openWebAuth('sign-in')}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Continue with Google"
            style={({ pressed }) => [styles.googleButton, pressed && styles.googlePressed]}
          >
            <GoogleGlyph size={18} />
            <Text style={styles.googleLabel}>Continue with Google</Text>
          </Pressable>

          <Text style={styles.footer}>
            New to ReserveMe?{' '}
            <Text
              style={styles.footerLink}
              onPress={() => openWebAuth('sign-up')}
              accessibilityRole="link"
            >
              Create a Customer account
            </Text>
          </Text>
        </View>

        <Pressable
          onPress={() => router.push('/connection')}
          accessibilityRole="link"
          style={styles.connectionLink}
        >
          <Feather name="sliders" size={12} color={colors.faint} />
          <Text style={styles.connectionLabel}>Connection settings</Text>
        </Pressable>
      </View>

      <WebAuthSheet
        visible={webVisible}
        mode={webMode}
        onClose={() => setWebVisible(false)}
        onAuthenticated={(token) => void handleHandoff(token)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, justifyContent: 'center', gap: spacing.lg, paddingVertical: spacing.xl },
  card: {
    gap: spacing.md,
    padding: spacing.xl,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { ...typography.display, fontSize: 24, color: colors.navy },
  subtitle: { ...typography.caption, color: colors.body, lineHeight: 19, marginTop: -spacing.xs },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: colors.dangerSoft,
  },
  errorText: { ...typography.micro, color: colors.danger, flex: 1, lineHeight: 16 },
  field: { gap: 6 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { ...typography.micro, color: colors.body, fontWeight: '600', letterSpacing: 0.1 },
  input: {
    height: 44,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    ...typography.body,
    color: colors.navy,
  },
  passwordRow: { justifyContent: 'center' },
  passwordInput: { paddingRight: 44 },
  eyeButton: {
    position: 'absolute',
    right: 0,
    height: 44,
    width: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  link: { ...typography.micro, color: colors.blue, fontWeight: '600' },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginVertical: 2 },
  dividerLine: { flex: 1, height: 1, backgroundColor: colors.border },
  dividerLabel: { ...typography.micro, color: colors.faint, letterSpacing: 0.8 },
  googleButton: {
    height: 46,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  googlePressed: { backgroundColor: colors.canvas },
  googleLabel: { ...typography.label, color: colors.navy, fontSize: 14 },
  footer: {
    ...typography.micro,
    color: colors.muted,
    textAlign: 'center',
    marginTop: spacing.xs,
    fontWeight: '500',
  },
  footerLink: { color: colors.blue, fontWeight: '700' },
  connectionLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: spacing.sm,
  },
  connectionLabel: { ...typography.micro, color: colors.faint, fontWeight: '500' },
});
