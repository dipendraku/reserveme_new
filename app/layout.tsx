import type { Metadata } from 'next';
import { JetBrains_Mono, Outfit, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { AppProviders } from '@/components/app-providers';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';

const outfit = Outfit({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-outfit',
  display: 'swap',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'ReserveMe — Local Services & Professional Booking Platform',
  description:
    'Discover verified local professionals on an interactive map, book appointments instantly, and manage schedules across dedicated Customer, Professional, and Admin dashboards.',
  openGraph: {
    title: 'ReserveMe — Local Services & Professional Booking Platform',
    description:
      'Discover verified local professionals on an interactive map, book appointments instantly, and manage schedules across dedicated Customer, Professional, and Admin dashboards.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ReserveMe — Local Services & Professional Booking Platform',
    description:
      'Discover verified local professionals on an interactive map, book appointments instantly, and manage schedules across dedicated Customer, Professional, and Admin dashboards.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const mapsApiKey =
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    '';

  return (
    <html
      lang="en"
      className={`${outfit.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body suppressHydrationWarning className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0A1628]">
        <AppProviders mapsApiKey={mapsApiKey}>
          <SiteHeader />
          <main className="flex-1">{children}</main>
          <SiteFooter />
        </AppProviders>
      </body>
    </html>
  );
}
