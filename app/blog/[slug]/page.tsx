import React from 'react';
import Link from 'next/link';
import { ArrowLeft, Calendar, User } from 'lucide-react';
import { getStore } from '@/lib/store.server';
import { formatDateLabel } from '@/lib/format';
import { ShareButton } from '@/components/share-button';

export const dynamic = 'force-dynamic';

export default async function BlogPostPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const store = getStore();
  const post = (store.blogs ?? []).find((b) => b.slug === slug) ?? null;

  if (!post) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-2xl font-semibold text-[#0A1628]">Article not found</h1>
        <Link
          href="/blog"
          className="inline-flex h-10 items-center rounded-xl bg-[#0E63B0] px-5 text-xs font-semibold text-white"
        >
          Return to Blog Index
        </Link>
      </div>
    );
  }

  return (
    <div className="bg-[#F8FAFC] pb-16">
      <div className="bg-[#0A1628] py-16 text-white">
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
          <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">{post.title}</h1>
          <div className="flex items-center gap-4 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1">
              <Calendar className="size-3.5" />
              {formatDateLabel(post.publishedAt.slice(0, 10))}
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <User className="size-3.5" />
              {post.authorName}
            </span>
          </div>
        </div>
      </div>

      <div className="mx-auto -mt-8 max-w-4xl px-4 lg:px-6 space-y-8">
        <div className="rounded-2xl border border-slate-200 bg-white p-7 sm:p-10 shadow-sm space-y-6">
          {post.imageFileName && (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100 max-h-[420px]">
              <img
                src={`/images/${post.imageFileName}`}
                alt={post.title}
                referrerPolicy="no-referrer"
                className="w-full object-cover"
              />
            </div>
          )}

          <div className="prose prose-slate max-w-none text-sm leading-relaxed text-slate-700 space-y-4">
            {post.content.split('\n\n').map((para, idx) => (
              <p key={idx}>{para}</p>
            ))}
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 pt-6">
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
    </div>
  );
}
