import React from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ArrowLeft, Calendar, User } from 'lucide-react';
import { getStore } from '@/lib/store.server';
import { formatDateLabel } from '@/lib/format';
import { resolveBlogImageSrc } from '@/lib/blog';
import { getSeoSettings } from '@/lib/seo.server';
import { ShareButton } from '@/components/share-button';

export const dynamic = 'force-dynamic';

function findPost(slug: string) {
  return (getStore().blogs ?? []).find((b) => b.slug === slug && b.status !== 'draft') ?? null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const post = findPost(slug);
  const seo = getSeoSettings();
  if (!post) return { title: 'Article not found' };

  const title = post.metaTitle?.trim() || post.title;
  const description = post.metaDescription?.trim() || post.summary;
  const canonical = `${seo.siteUrl}/blog/${post.slug}`;
  const image = resolveBlogImageSrc(post.imageFileName) || seo.ogImageUrl;
  const keywords = post.metaKeywords
    ? post.metaKeywords.split(',').map((keyword) => keyword.trim()).filter(Boolean)
    : [post.category, ...seo.keywords.slice(0, 5)];

  return {
    title,
    description,
    keywords,
    authors: [{ name: post.authorName }],
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: 'ReserveMe',
      type: 'article',
      publishedTime: post.publishedAt,
      modifiedTime: post.updatedAt || post.publishedAt,
      authors: [post.authorName],
      section: post.category,
      images: image ? [image] : undefined,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [image],
      ...(seo.twitterHandle ? { site: `@${seo.twitterHandle}` } : {}),
    },
  };
}

function renderArticleBlocks(content: string) {
  return content
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block, idx) => {
      if (block.startsWith('### ')) {
        return (
          <h3 key={idx} className="font-display text-base font-semibold text-[#0A1628]">
            {block.slice(4)}
          </h3>
        );
      }
      if (block.startsWith('## ') || block.startsWith('# ')) {
        return (
          <h2 key={idx} className="font-display text-xl font-semibold text-[#0A1628]">
            {block.replace(/^#+\s*/, '')}
          </h2>
        );
      }
      const lines = block.split('\n');
      if (lines.every((line) => line.trim().startsWith('- '))) {
        return (
          <ul key={idx} className="list-disc space-y-1.5 pl-5">
            {lines.map((line, i) => (
              <li key={i}>{line.trim().slice(2)}</li>
            ))}
          </ul>
        );
      }
      return (
        <p key={idx} className="whitespace-pre-line">
          {block}
        </p>
      );
    });
}

export default async function BlogPostPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const post = findPost(slug);
  if (!post) notFound();

  const seo = getSeoSettings();
  const image = resolveBlogImageSrc(post.imageFileName);
  const absoluteImage =
    image && !/^https?:\/\//i.test(image)
      ? `${seo.siteUrl}${image.startsWith('/') ? '' : '/'}${image}`
      : image || `${seo.siteUrl}${seo.ogImageUrl.startsWith('/') ? '' : '/'}${seo.ogImageUrl}`;
  const canonical = `${seo.siteUrl}/blog/${post.slug}`;

  const articleJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.metaTitle?.trim() || post.title,
    description: post.metaDescription?.trim() || post.summary,
    image: [absoluteImage],
    datePublished: post.publishedAt,
    dateModified: post.updatedAt || post.publishedAt,
    author: { '@type': 'Person', name: post.authorName },
    publisher: {
      '@type': 'Organization',
      name: 'ReserveMe',
      logo: { '@type': 'ImageObject', url: `${seo.siteUrl}/assets/aistudio/logo_f7b24cd0.png` },
    },
    mainEntityOfPage: { '@type': 'WebPage', '@id': canonical },
    articleSection: post.category,
    ...(post.metaKeywords
      ? { keywords: post.metaKeywords }
      : { keywords: `${post.category}, ReserveMe` }),
  };

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${seo.siteUrl}/` },
      { '@type': 'ListItem', position: 2, name: 'Blog', item: `${seo.siteUrl}/blog` },
      { '@type': 'ListItem', position: 3, name: post.title, item: canonical },
    ],
  };

  return (
    <div className="bg-[#F8FAFC] pb-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <article>
        <header className="bg-[#0A1628] py-16 text-white">
          <div className="mx-auto max-w-4xl px-4 lg:px-6 space-y-4">
            <Link
              href="/blog"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-300 hover:underline"
            >
              <ArrowLeft className="size-3.5" />
              <span>Back to All Articles</span>
            </Link>
            <span className="inline-block rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-sky-200">
              {post.category}
            </span>
            <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
              {post.title}
            </h1>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1">
                <Calendar className="size-3.5" />
                {formatDateLabel((post.publishedAt || '').slice(0, 10))}
              </span>
              <span>·</span>
              <span className="inline-flex items-center gap-1">
                <User className="size-3.5" />
                {post.authorName}
              </span>
            </div>
          </div>
        </header>

        <div className="mx-auto -mt-8 max-w-4xl px-4 lg:px-6 space-y-8">
          <div className="rounded-2xl border border-slate-200 bg-white p-7 sm:p-10 shadow-sm space-y-6">
            {post.imageFileName && (
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100 max-h-[420px]">
                <img
                  src={resolveBlogImageSrc(post.imageFileName)}
                  alt={post.title}
                  referrerPolicy="no-referrer"
                  className="w-full object-cover"
                />
              </div>
            )}

            <div className="prose prose-slate max-w-none text-sm leading-relaxed text-slate-700 space-y-4">
              {renderArticleBlocks(post.content)}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-6">
              <Link
                href="/blog"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E63B0]"
              >
                <ArrowLeft className="size-3.5" />
                <span>More Insights</span>
              </Link>
              <ShareButton />
            </div>
          </div>
        </div>
      </article>
    </div>
  );
}
