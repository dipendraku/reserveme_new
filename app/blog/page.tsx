import React from 'react';
import Link from 'next/link';
import { Calendar, User, ArrowRight } from 'lucide-react';
import { getStore } from '@/lib/store.server';
import { formatDateLabel } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default function BlogIndexPage() {
  const store = getStore();
  const blogs = store.blogs ?? [];

  return (
    <div className="bg-[#F8FAFC] py-12 lg:py-16">
      <div className="mx-auto max-w-7xl px-4 lg:px-6 space-y-10">
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#0A1628] sm:text-4xl">
            ReserveMe Insights &amp; Service Highlights
          </h1>
          <p className="text-sm text-slate-600">
            Explore expert guides, professional studio spotlights, and updates on live queue wait-time optimization across South Asia and global markets.
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {blogs.map((post) => (
            <article
              key={post.id}
              className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition-transform duration-200 hover:-translate-y-1 hover:shadow-md"
            >
              {post.imageFileName && (
                <div className="relative h-48 w-full bg-slate-100 overflow-hidden">
                  <img
                    src={`/images/${post.imageFileName}`}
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
                      {formatDateLabel(post.publishedAt.slice(0, 10))}
                    </span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <User className="size-3" />
                      {post.authorName}
                    </span>
                  </div>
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
      </div>
    </div>
  );
}
