import type { MetadataRoute } from 'next';

const BASE_URL = 'https://reserveme.org';

export default function robots(): MetadataRoute.Robots {
  const disallowPrivate = ['/api/', '/admin', '/dashboard', '/customer', '/auth/', '/login', '/signup', '/pricing'];
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/find-pro', '/provider/', '/book', '/llms.txt', '/site.xml', '/sitemap.xml'],
        disallow: disallowPrivate,
      },
      {
        userAgent: 'Googlebot',
        allow: ['/', '/find-pro', '/provider/', '/book', '/site.xml', '/sitemap.xml'],
        disallow: disallowPrivate,
      },
      {
        userAgent: ['OAI-SearchBot', 'GPTBot', 'PerplexityBot', 'anthropic-ai', 'ClaudeBot'],
        allow: ['/', '/find-pro', '/provider/', '/book', '/llms.txt', '/site.xml', '/sitemap.xml'],
        disallow: disallowPrivate,
      },
    ],
    sitemap: [`${BASE_URL}/site.xml`, `${BASE_URL}/sitemap.xml`],
    host: BASE_URL,
  };
}
