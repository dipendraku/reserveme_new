import type { Metadata } from 'next';
import './globals.css';
import { AppProviders } from '@/components/app-providers';
import { AppShell } from '@/components/app-shell';
import { getMobileAppRelease } from '@/lib/mobile-app.server';

const SITE_URL = 'https://reserveme.org';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'ReserveMe — Local Services & Verified Professional Booking Platform',
    template: '%s | ReserveMe',
  },
  description:
    'Discover verified local professionals on an interactive map, check live wait times and service pricing, and reserve appointments instantly on ReserveMe.',
  keywords: [
    'ReserveMe',
    'local service booking',
    'find local professionals',
    'appointment scheduling',
    'live queue wait time',
    'salon and wellness booking',
    'verified specialists map',
  ],
  alternates: {
    canonical: '/',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  icons: {
    icon: [{ url: '/assets/aistudio/logo_f7b24cd0.png', type: 'image/png' }],
    shortcut: '/assets/aistudio/logo_f7b24cd0.png',
    apple: '/assets/aistudio/logo_f7b24cd0.png',
  },
  openGraph: {
    title: 'ReserveMe — Local Services & Verified Professional Booking Platform',
    description:
      'Discover verified local professionals on an interactive map, inspect live wait times and transparent service charges, and book appointments in seconds.',
    url: SITE_URL,
    siteName: 'ReserveMe',
    type: 'website',
    locale: 'en_US',
    images: [
      {
        url: '/assets/aistudio/logo_f7b24cd0.png',
        width: 512,
        height: 512,
        alt: 'ReserveMe Logo',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ReserveMe — Local Services & Verified Professional Booking Platform',
    description:
      'Discover verified local professionals on an interactive map, check real-time queue wait times, and book appointments instantly.',
    images: ['/assets/aistudio/logo_f7b24cd0.png'],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // Read on the server so the footer can advertise the published Android build
  // without an extra client request on every page.
  const androidApp = getMobileAppRelease();
  const jsonLdGraph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${SITE_URL}/#organization`,
        name: 'ReserveMe',
        url: SITE_URL,
        logo: `${SITE_URL}/assets/aistudio/logo_f7b24cd0.png`,
        description:
          'Local service booking and live queue reservation marketplace connecting customers with verified specialists.',
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        url: SITE_URL,
        name: 'ReserveMe',
        publisher: { '@id': `${SITE_URL}/#organization` },
        potentialAction: {
          '@type': 'SearchAction',
          target: `${SITE_URL}/find-pro?q={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'WebApplication',
        name: 'ReserveMe',
        url: SITE_URL,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
      },
    ],
  };

  return (
    <html
      lang="en"
      className="font-sans"
    >
      <body suppressHydrationWarning className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0A1628]">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdGraph) }}
        />
        <AppProviders>
          <AppShell androidApp={androidApp}>{children}</AppShell>
        </AppProviders>
      </body>
    </html>
  );
}
