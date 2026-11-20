import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Avatar } from '@/components/rating';
import { Button, Card, Field, SectionHeader } from '@/components/ui';
import { api, ApiError } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/auth-context';
import { colors, radius, spacing, typography } from '@/lib/theme';

/** Edit the customer profile the app writes back through `PATCH /me`. */
export default function ProfileEditScreen() {
  const { user, refresh } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [address, setAddress] = useState(user?.address ?? '');
  const [city, setCity] = useState(user?.city ?? '');
  const [state, setState] = useState(user?.state ?? '');
  const [district, setDistrict] = useState(user?.district ?? '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl ?? '');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const phoneChanged = (user?.phone ?? '') !== phone.trim();

  const pickAvatar = async () => {
    setError(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError('Allow photo access to choose a profile picture.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (result.canceled || !result.assets?.[0]) return;

    const asset = result.assets[0];
    setUploading(true);
    try {
      const uploaded = await api.uploadAvatar({
        uri: asset.uri,
        name: asset.fileName ?? `avatar-${Date.now()}.jpg`,
        type: asset.mimeType ?? 'image/jpeg',
      });
      setAvatarUrl(uploaded.avatarUrl);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The photo could not be uploaded.');
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    if (!name.trim()) {
      setError('Enter your full name.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.updateProfile({
        name: name.trim(),
        phone: phone.trim(),
        address: address.trim(),
        city: city.trim(),
        state: state.trim(),
        district: district.trim(),
      });
      await refresh();
      Alert.alert(
        'Profile updated',
        phoneChanged
          ? 'Your mobile number changed, so it needs to be verified again before booking.'
          : 'Your details are up to date.'
      );
      router.back();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Your profile could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll edges={['bottom', 'left', 'right']}>
      <Card style={styles.card}>
        <SectionHeader title="Profile photo" subtitle="Shown on your bookings and reviews" />
        <View style={styles.avatarRow}>
          <Avatar name={name || 'Guest'} url={avatarUrl || undefined} size={64} />
          <View style={styles.avatarActions}>
            <Button
              label={uploading ? 'Uploading…' : 'Change photo'}
              icon="camera"
              variant="secondary"
              loading={uploading}
              onPress={() => void pickAvatar()}
            />
            <Text style={styles.hint}>JPEG, PNG or WebP up to 5 MB.</Text>
          </View>
        </View>
      </Card>

      <Card style={styles.card}>
        <SectionHeader title="Your details" subtitle="Used for bookings, receipts and queue alerts" />
        <Field label="Full name" icon="user" value={name} onChangeText={setName} autoCapitalize="words" />
        <Field
          label="Mobile number"
          icon="smartphone"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          hint={
            phoneChanged
              ? 'Changing the number clears its verification — you will need to verify it again.'
              : 'Verified numbers can book instantly.'
          }
        />
        <Field label="Address" icon="map-pin" value={address} onChangeText={setAddress} />
        <View style={styles.split}>
          <View style={styles.splitItem}>
            <Field label="City" value={city} onChangeText={setCity} />
          </View>
          <View style={styles.splitItem}>
            <Field label="State / province" value={state} onChangeText={setState} />
          </View>
        </View>
        <Field label="District" value={district} onChangeText={setDistrict} />
      </Card>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Button label="Save changes" icon="check" loading={busy} onPress={() => void save()} />

      <Pressable
        style={styles.linkRow}
        onPress={() => router.push('/change-password')}
        accessibilityRole="button"
      >
        <Feather name="lock" size={14} color={colors.blue} />
        <Text style={styles.linkLabel}>Change password</Text>
        <Feather name="chevron-right" size={15} color={colors.faint} />
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatarActions: { flex: 1, gap: 6 },
  hint: { ...typography.micro, color: colors.muted, fontWeight: '500' },
  split: { flexDirection: 'row', gap: spacing.sm },
  splitItem: { flex: 1 },
  error: {
    ...typography.caption,
    color: colors.danger,
    backgroundColor: colors.dangerSoft,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  linkLabel: { ...typography.caption, color: colors.navy, flex: 1 },
});
