import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { Screen } from '@/components/screen';
import { Button, Card, Field, SectionHeader } from '@/components/ui';
import { api, ApiError } from '@/lib/api/client';
import { colors, radius, spacing, typography } from '@/lib/theme';

/** Password change for the signed-in account (`POST /me/password`). */
export default function ChangePasswordScreen() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (newPassword.length < 6) {
      setError('Your new password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('The new passwords do not match.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.changePassword(currentPassword, newPassword);
      router.back();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Your password could not be changed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll edges={['bottom', 'left', 'right']}>
      <Card style={styles.card}>
        <SectionHeader
          title="Change password"
          subtitle="Use at least 6 characters. Signed-in devices stay signed in."
        />
        <Field
          label="Current password"
          icon="lock"
          value={currentPassword}
          onChangeText={setCurrentPassword}
          secureTextEntry
          autoCapitalize="none"
          hint="Leave blank if you signed up with Google and have no password yet."
        />
        <Field
          label="New password"
          icon="key"
          value={newPassword}
          onChangeText={setNewPassword}
          secureTextEntry
          autoCapitalize="none"
        />
        <Field
          label="Confirm new password"
          icon="key"
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          secureTextEntry
          autoCapitalize="none"
        />
      </Card>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Button label="Update password" icon="check" loading={busy} onPress={() => void save()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  error: {
    ...typography.caption,
    color: colors.danger,
    backgroundColor: colors.dangerSoft,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
});
