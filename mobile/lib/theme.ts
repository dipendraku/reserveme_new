import { Platform } from 'react-native';

/**
 * Design tokens mirrored from the web app so the native app feels like the
 * same product: navy ink, blue primary actions, teal verification accents and
 * the slate canvas used across the marketing site and dashboards.
 */
export const colors = {
  navy: '#0A1628',
  navySoft: '#122A4A',
  blue: '#0E63B0',
  blueDark: '#0A4A8A',
  blueSoft: '#E8F1FA',
  teal: '#0D9488',
  tealSoft: '#ECFDF5',
  canvas: '#F8FAFC',
  card: '#FFFFFF',
  border: '#E2E8F0',
  borderStrong: '#CBD5E1',
  ink: '#0F172A',
  body: '#475569',
  muted: '#64748B',
  faint: '#94A3B8',
  danger: '#DC2626',
  dangerSoft: '#FEF2F2',
  warning: '#B45309',
  warningSoft: '#FFFBEB',
  success: '#047857',
  successSoft: '#ECFDF5',
  overlay: 'rgba(10, 22, 40, 0.55)',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
  xxxl: 36,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

export const typography = {
  display: { fontSize: 28, fontWeight: '700' as const, letterSpacing: -0.6 },
  title: { fontSize: 20, fontWeight: '700' as const, letterSpacing: -0.3 },
  section: { fontSize: 16, fontWeight: '600' as const },
  body: { fontSize: 14, fontWeight: '400' as const },
  label: { fontSize: 13, fontWeight: '600' as const },
  caption: { fontSize: 12, fontWeight: '500' as const },
  micro: { fontSize: 11, fontWeight: '600' as const },
} as const;

export const shadow = {
  card: Platform.select({
    ios: {
      shadowColor: '#0A1628',
      shadowOpacity: 0.06,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 6 },
    },
    android: { elevation: 2 },
    default: {},
  }),
  floating: Platform.select({
    ios: {
      shadowColor: '#0A1628',
      shadowOpacity: 0.14,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 10 },
    },
    android: { elevation: 8 },
    default: {},
  }),
};

export const categoryAccents: Record<string, string> = {
  'Beauty & Grooming': '#0E63B0',
  'Health & Wellness': '#0D9488',
  'Fitness & Movement': '#7C3AED',
  'Home Services': '#B45309',
  'Creative Studio': '#DB2777',
  'Professional Services': '#0F766E',
};
