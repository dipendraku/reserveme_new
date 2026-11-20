import { Feather } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useMemo } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { colors, radius, spacing, typography } from '@/lib/theme';

interface OsmMapProps {
  latitude: number;
  longitude: number;
  label: string;
  height?: number;
  /** Opens the native maps app (Google Maps URL on both platforms). */
  onOpenDirections?: () => void;
}

/**
 * Free OpenStreetMap map (Leaflet + OSM tiles, no API key, no billing).
 *
 * Google Maps needs a Cloud key + billing on every platform; OSM tiles are free
 * and work inside Expo Go through the WebView that is already bundled.
 */
export function OsmMap({ latitude, longitude, label, height = 190, onOpenDirections }: OsmMapProps) {
  const html = useMemo(
    () => buildMapHtml(latitude, longitude, label),
    [latitude, longitude, label]
  );

  return (
    <View style={styles.wrap}>
      {Platform.OS === 'web' ? (
        // react-native-webview has no web runtime, so the browser preview gets a
        // single OSM tile instead of an interactive map.
        <Image
          source={{ uri: tileUrl(latitude, longitude) }}
          style={[styles.tile, { height }]}
          contentFit="cover"
        />
      ) : (
        <WebView
          source={{ html }}
          style={[styles.web, { height }]}
          scrollEnabled={false}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          startInLoadingState
          renderLoading={() => (
            <View style={[styles.loading, { height }]}>
              <ActivityIndicator color={colors.blue} />
            </View>
          )}
        />
      )}
      <View style={styles.footer}>
        <Feather name="map" size={12} color={colors.muted} />
        <Text style={styles.attribution} numberOfLines={1}>
          © OpenStreetMap contributors
        </Text>
        {onOpenDirections ? (
          <Pressable onPress={onOpenDirections} accessibilityRole="button" style={styles.openRow}>
            <Text style={styles.openLabel}>Open in Maps</Text>
            <Feather name="external-link" size={12} color={colors.blue} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** Web fallback: one 256px OSM tile covering the provider's coordinates. */
function tileUrl(lat: number, lng: number, zoom = 15): string {
  const scale = 2 ** zoom;
  const x = Math.floor(((lng + 180) / 360) * scale);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * scale
  );
  return `https://tile.openstreetmap.org/${zoom}/${x}/${y}.png`;
}

/** Leaflet from a CDN; OSM tile policy requires the attribution below. */
function buildMapHtml(lat: number, lng: number, label: string): string {
  const safeLabel = label.replace(/[<>&"]/g, (char) => `&#${char.charCodeAt(0)};`);
  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
    <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
    <style>
      html, body, #map { height: 100%; margin: 0; background: #F8FAFC; }
      .leaflet-control-attribution { font-size: 9px; }
    </style>
  </head>
  <body>
    <div id="map"></div>
    <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
    <script>
      var map = L.map('map', { zoomControl: true, attributionControl: true })
        .setView([${lat}, ${lng}], 15);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors'
      }).addTo(map);
      L.circleMarker([${lat}, ${lng}], {
        radius: 9,
        color: '#0E63B0',
        weight: 3,
        fillColor: '#0E63B0',
        fillOpacity: 0.35
      }).addTo(map).bindPopup(${JSON.stringify(safeLabel)});
    </script>
  </body>
</html>`;
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: radius.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  web: { width: '100%', backgroundColor: colors.canvas },
  tile: { width: '100%', backgroundColor: colors.canvas },
  loading: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.canvas },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  attribution: { ...typography.micro, color: colors.muted, flex: 1, fontWeight: '500' },
  openRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  openLabel: { ...typography.micro, color: colors.blue, fontWeight: '700' },
});
