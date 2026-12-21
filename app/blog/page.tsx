import React from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { Calendar, User, ArrowRight } from 'lucide-react';
import { getStore } from '@/lib/store.server';
import { formatDateLabel } from '@/lib/format';
import { listPublishedBlogs, resolveBlogImageSrc } from '@/lib/blog';
import { getSeoSettings } from '@/lib/seo.server';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const seo = getSeoSettings();
  const title = 'Blog, Guides & Local Service Insights';
  const description =
    'Expert guides, professional studio spotlights, booking tips and updates on live queue wait-time optimization for local service businesses.';
  return {
    title,
    description,
    keywords: ['ReserveMe blog', 'local services guide', 'booking tips', ...seo.keywords.slice(0, 5)],
    alternates: { canonical: `${seo.siteUrl}/blog` },
    openGraph: {
      title: `${title} | ReserveMe`,
      description,
      url: `${seo.siteUrl}/blog`,
      siteName: 'ReserveMe',
      type: 'website',
      images: [seo.ogImageUrl],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} | ReserveMe`,
      description,
      images: [seo.ogImageUrl],
    },
  };
}

export default function BlogIndexPage() {
  const store = getStore();
  const seo = getSeoSettings();
  const blogs = listPublishedBlogs(store.blogs ?? []);

  const absolute = (value: string) =>
    /^https?:\/\//i.test(value) ? value : `${seo.siteUrl}${value.startsWith('/') ? '' : '/'}${value}`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    name: 'ReserveMe Insights',
    url: `${seo.siteUrl}/blog`,
    description: seo.siteDescription,
    blogPost: blogs.slice(0, 20).map((post) => {
      const image = resolveBlogImageSrc(post.imageFileName);
      return {
        '@type': 'BlogPosting',
        headline: post.title,
        description: post.summary,
        datePublished: post.publishedAt,
        dateModified: post.updatedAt || post.publishedAt,
        author: { '@type': 'Person', name: post.authorName },
        articleSection: post.category,
        url: `${seo.siteUrl}/blog/${post.slug}`,
        ...(image ? { image: absolute(image) } : {}),
      };
    }),
  };

  return (
    <div className="bg-[#F8FAFC] py-12 lg:py-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <div className="mx-auto max-w-7xl px-4 lg:px-6 space-y-10">
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#0A1628] sm:text-4xl">
            ReserveMe Insights &amp; Service Highlights
          </h1>
          <p className="text-sm text-slate-600">
            Explore expert guides, professional studio spotlights, and updates on live queue wait-time optimization across South Asia and global markets.
          </p>
        </div>

        {blogs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <p className="text-sm font-semibold text-[#0A1628]">No articles published yet</p>
            <p className="mt-1 text-xs text-slate-500">
              New guides and studio spotlights will appear here once they are published.
            </p>
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {blogs.map((post) => (
              <article
                key={post.id}
                className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition-transform duration-200 hover:-translate-y-1 hover:shadow-md"
              >
                {post.imageFileName && (
                  <div className="relative h-48 w-full bg-slate-100 overflow-hidden">
                    <img
                      src={resolveBlogImageSrc(post.imageFileName)}
                      alt={post.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-300 hover:scale-105"
                    />
                    <span className="absolute left-3 top-3 rounded-full bg-[#0A1628]/85 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
                      {post.category}
                    </span>
                  </div>
                )}

                <div className="flex flex-1 flex-col justify-between p-6 space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-center gap-3 text-xs text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="size-3" />
                        {formatDateLabel((post.publishedAt || '').slice(0, 10))}
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <User className="size-3" />
                        {post.authorName}
                      </span>
                    </div>
                    {!post.imageFileName && (
                      <span className="inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        {post.category}
                      </span>
                    )}
                    <h2 className="font-display text-lg font-semibold leading-snug text-[#0A1628]">
                      {post.title}
                    </h2>
                    <p className="text-xs leading-relaxed text-slate-600 line-clamp-3">
                      {post.summary}
                    </p>
                  </div>

                  <Link
                    href={`/blog/${post.slug}`}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E63B0] hover:underline pt-2 border-t border-slate-100"
                  >
                    <span>Read Full Article</span>
                    <ArrowRight className="size-3.5" />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
