import type { Metadata } from 'next';
import './globals.css';
import { AppProviders } from '@/components/app-providers';
import { AppShell } from '@/components/app-shell';
import { LiveSupportChat } from '@/components/live-support-chat';
import { getMobileAppRelease } from '@/lib/mobile-app.server';
import { getSeoSettings, getSocialLinks } from '@/lib/seo.server';

/** Admin-managed SEO configuration drives the root metadata for every page. */
export async function generateMetadata(): Promise<Metadata> {
  const seo = getSeoSettings();
  const siteUrl = seo.siteUrl;
  const ogImage = seo.ogImageUrl;

  const verification: NonNullable<Metadata['verification']> = {
    ...(seo.googleSiteVerification ? { google: seo.googleSiteVerification } : {}),
    ...(seo.bingSiteVerification
      ? { other: { 'msvalidate.01': seo.bingSiteVerification } }
      : {}),
  };

  return {
    metadataBase: new URL(siteUrl),
    title: {
      default: seo.siteTitle,
      template: '%s | ReserveMe',
    },
    description: seo.siteDescription,
    keywords: seo.keywords,
    applicationName: 'ReserveMe',
    alternates: {
      canonical: '/',
    },
    robots: seo.indexingEnabled
      ? {
          index: true,
          follow: true,
          googleBot: {
            index: true,
            follow: true,
            'max-image-preview': 'large',
            'max-snippet': -1,
            'max-video-preview': -1,
          },
        }
      : { index: false, follow: false },
    verification,
    icons: {
      icon: [{ url: '/assets/aistudio/logo_f7b24cd0.png', type: 'image/png' }],
      shortcut: '/assets/aistudio/logo_f7b24cd0.png',
      apple: '/assets/aistudio/logo_f7b24cd0.png',
    },
    openGraph: {
      title: seo.siteTitle,
      description: seo.siteDescription,
      url: siteUrl,
      siteName: 'ReserveMe',
      type: 'website',
      locale: 'en_US',
      images: [
        {
          url: ogImage,
          width: 512,
          height: 512,
          alt: 'ReserveMe Logo',
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: seo.siteTitle,
      description: seo.siteDescription,
      images: [ogImage],
      ...(seo.twitterHandle ? { site: `@${seo.twitterHandle}`, creator: `@${seo.twitterHandle}` } : {}),
    },
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // Read on the server so the footer can advertise the published Android build
  // without an extra client request on every page.
  const androidApp = getMobileAppRelease();
  const socialLinks = getSocialLinks();
  const seo = getSeoSettings();
  const SITE_URL = seo.siteUrl;
  const sameAs = Object.values(socialLinks).filter(Boolean);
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
        ...(sameAs.length > 0 ? { sameAs } : {}),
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
          <AppShell androidApp={androidApp} socialLinks={socialLinks}>
            {children}
          </AppShell>
          <LiveSupportChat />
        </AppProviders>
      </body>
    </html>
  );
}
