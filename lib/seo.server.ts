import { getStore } from './store.server';
import { listPublishedBlogs } from './blog';
import type { SeoSettings, SitemapChangeFrequency, SocialLinks } from './types';

/**
 * Server-side SEO helpers shared by the root metadata, `/sitemap.xml`,
 * `/site.xml`, `/robots.txt` and the admin SEO console.
 */

export const DEFAULT_SITE_URL = 'https://reserveme.org';

const CHANGE_FREQUENCIES: SitemapChangeFrequency[] = [
  'always',
  'hourly',
  'daily',
  'weekly',
  'monthly',
  'yearly',
  'never',
];

export const INDUSTRY_SLUGS = [
  'beauty-grooming',
  'health-wellness',
  'fitness-movement',
  'creative-photo',
  'education-music',
  'home-consulting',
];

export interface SitemapEntry {
  url: string;
  lastModified: string;
  changeFrequency: SitemapChangeFrequency;
  priority: number;
}

/** Ensures the canonical site URL is an absolute http(s) origin without a trailing slash. */
export function normalizeSiteUrl(raw: string | undefined): string {
  const value = (raw ?? '').trim().replace(/\/+$/, '');
  if (!value) return DEFAULT_SITE_URL;
  if (/^https?:\/\//i.test(value)) return value;
  return `https://${value.replace(/^\/+/, '')}`;
}

/** Accepts empty, absolute URLs, or bare domains (`facebook.com/x` → `https://facebook.com/x`). */
export function normalizeSocialUrl(raw: string | undefined): string | null {
  const value = (raw ?? '').trim();
  if (!value) return '';
  const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const parsed = new URL(candidate);
    if (!parsed.hostname.includes('.')) return null;
    return parsed.toString().replace(/\/$/, '');
  } catch {
    return null;
  }
}

export function getSeoSettings(): SeoSettings {
  const stored = getStore().settings.seo;
  const siteUrl = normalizeSiteUrl(stored?.siteUrl);
  const changeFrequency = CHANGE_FREQUENCIES.includes(
    stored?.sitemapChangeFrequency as SitemapChangeFrequency
  )
    ? (stored.sitemapChangeFrequency as SitemapChangeFrequency)
    : 'daily';
  const priority = Number.isFinite(stored?.sitemapPriority)
    ? Math.min(1, Math.max(0, Number(stored.sitemapPriority)))
    : 0.8;

  return {
    siteTitle: (stored?.siteTitle ?? '').trim() || 'ReserveMe — Local Services & Verified Professional Booking Platform',
    siteDescription:
      (stored?.siteDescription ?? '').trim() ||
      'Discover verified local professionals on an interactive map, check live wait times and service pricing, and reserve appointments instantly on ReserveMe.',
    keywords: Array.isArray(stored?.keywords)
      ? stored.keywords
      : [
          'ReserveMe',
          'local service booking',
          'find local professionals',
          'appointment scheduling',
          'live queue wait time',
          'salon and wellness booking',
          'verified specialists map',
        ],
    siteUrl,
    ogImageUrl: (stored?.ogImageUrl ?? '').trim() || '/assets/aistudio/logo_f7b24cd0.png',
    twitterHandle: (stored?.twitterHandle ?? '').trim().replace(/^@/, ''),
    googleSiteVerification: (stored?.googleSiteVerification ?? '').trim(),
    bingSiteVerification: (stored?.bingSiteVerification ?? '').trim(),
    indexingEnabled: stored?.indexingEnabled !== false,
    allowAiCrawlers: stored?.allowAiCrawlers !== false,
    disallowPaths: Array.isArray(stored?.disallowPaths) ? stored.disallowPaths : [],
    robotsExtraLines: (stored?.robotsExtraLines ?? '').trim(),
    sitemapIncludeStaticPages: stored?.sitemapIncludeStaticPages !== false,
    sitemapIncludeProviders: stored?.sitemapIncludeProviders !== false,
    sitemapIncludeBlog: stored?.sitemapIncludeBlog !== false,
    sitemapChangeFrequency: changeFrequency,
    sitemapPriority: priority,
  };
}

export function getSocialLinks(): SocialLinks {
  const stored = getStore().settings.social;
  const clean = (value: string | undefined) => normalizeSocialUrl(value) ?? '';
  return {
    youtube: clean(stored?.youtube),
    facebook: clean(stored?.facebook),
    x: clean(stored?.x),
    tiktok: clean(stored?.tiktok),
    instagram: clean(stored?.instagram),
  };
}

/** Generates the full `/robots.txt` body from the admin SEO settings. */
export function buildRobotsTxt(): string {
  const seo = getSeoSettings();
  const host = seo.siteUrl.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const disallow = seo.disallowPaths
    .map((path) => path.trim())
    .filter(Boolean)
    .map((path) => (path.startsWith('/') ? path : `/${path}`));

  const lines: string[] = [];

  if (!seo.indexingEnabled) {
    lines.push('User-agent: *', 'Disallow: /', '');
  } else {
    const allowAll = ['User-agent: *', 'Allow: /', ...disallow.map((path) => `Disallow: ${path}`), ''];
    lines.push(...allowAll);
    lines.push(
      'User-agent: Googlebot',
      'Allow: /',
      ...disallow.map((path) => `Disallow: ${path}`),
      ''
    );

    const aiAgents = ['OAI-SearchBot', 'GPTBot', 'PerplexityBot', 'anthropic-ai', 'ClaudeBot'];
    if (seo.allowAiCrawlers) {
      lines.push(
        ...aiAgents.map((agent) => `User-agent: ${agent}`),
        'Allow: /',
        ...disallow.map((path) => `Disallow: ${path}`),
        ''
      );
    } else {
      for (const agent of aiAgents) {
        lines.push(`User-agent: ${agent}`, 'Disallow: /', '');
      }
    }
  }

  lines.push(`Sitemap: ${seo.siteUrl}/sitemap.xml`);
  if (seo.indexingEnabled) lines.push(`Sitemap: ${seo.siteUrl}/site.xml`);
  if (host) lines.push(`Host: ${host}`);
  if (seo.robotsExtraLines) lines.push('', seo.robotsExtraLines);

  return `${lines.join('\n')}\n`;
}

/** Shared sitemap entries for `/sitemap.xml` and `/site.xml`. */
export function buildSitemapEntries(): SitemapEntry[] {
  const store = getStore();
  const seo = getSeoSettings();
  if (!seo.indexingEnabled) return [];

  const now = new Date().toISOString();
  const base = seo.siteUrl;
  const entries: SitemapEntry[] = [];

  if (seo.sitemapIncludeStaticPages) {
    const staticPaths: Array<{ path: string; priority: number; changeFrequency: SitemapChangeFrequency }> = [
      { path: '/', priority: 1, changeFrequency: seo.sitemapChangeFrequency },
      { path: '/find-pro', priority: 0.95, changeFrequency: 'hourly' },
      { path: '/book', priority: 0.85, changeFrequency: seo.sitemapChangeFrequency },
      { path: '/about', priority: 0.6, changeFrequency: 'monthly' },
      { path: '/pricing', priority: 0.6, changeFrequency: 'monthly' },
      { path: '/features', priority: 0.6, changeFrequency: 'monthly' },
      { path: '/industries', priority: 0.7, changeFrequency: 'weekly' },
      ...INDUSTRY_SLUGS.map((slug) => ({
        path: `/industries/${slug}`,
        priority: 0.65,
        changeFrequency: 'weekly' as SitemapChangeFrequency,
      })),
      { path: '/blog', priority: 0.8, changeFrequency: 'weekly' },
      { path: '/contact', priority: 0.5, changeFrequency: 'monthly' },
    ];
    for (const route of staticPaths) {
      entries.push({
        url: `${base}${route.path}`,
        lastModified: now,
        changeFrequency: route.changeFrequency,
        priority: route.priority,
      });
    }
  }

  if (seo.sitemapIncludeProviders) {
    for (const pro of store.professionals) {
      if (pro.listed === false) continue;
      entries.push({
        url: `${base}/provider/${encodeURIComponent(pro.id)}`,
        lastModified: now,
        changeFrequency: seo.sitemapChangeFrequency,
        priority: pro.verified ? 0.9 : 0.7,
      });
    }
  }

  if (seo.sitemapIncludeBlog) {
    for (const post of listPublishedBlogs(store.blogs ?? [])) {
      entries.push({
        url: `${base}/blog/${encodeURIComponent(post.slug)}`,
        lastModified: post.updatedAt || post.publishedAt || now,
        changeFrequency: 'weekly',
        priority: 0.75,
      });
    }
  }

  return entries;
}
