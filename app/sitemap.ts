import type { MetadataRoute } from 'next';
import { getStore } from '@/lib/store.server';

const BASE_URL = 'https://reserveme.org';

export default function sitemap(): MetadataRoute.Sitemap {
  const store = getStore();
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${BASE_URL}/`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 1,
    },
    {
      url: `${BASE_URL}/find-pro`,
      lastModified: now,
      changeFrequency: 'hourly',
      priority: 0.95,
    },
    {
      url: `${BASE_URL}/book`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.85,
    },
  ];

  // Hidden profiles stay out of search engines entirely.
  const providerRoutes: MetadataRoute.Sitemap = store.professionals
    .filter((pro) => pro.listed !== false)
    .map((pro) => ({
      url: `${BASE_URL}/provider/${encodeURIComponent(pro.id)}`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: pro.verified ? 0.9 : 0.7,
    }));

  return [...staticRoutes, ...providerRoutes];
}
