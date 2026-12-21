import type { BlogPost } from './types';

/** Turns a title into a URL-safe slug. */
export function slugifyBlogTitle(value: string): string {
  return (value ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 90);
}

/**
 * Resolves a blog image field to a usable `<img src>`: full URLs and absolute
 * paths pass through, bare filenames resolve inside `/images/`.
 */
export function resolveBlogImageSrc(imageFileName: string | undefined): string {
  const value = (imageFileName ?? '').trim();
  if (!value) return '';
  if (/^(https?:)?\/\//i.test(value) || value.startsWith('/')) return value;
  return `/images/${value}`;
}

/** Posts that are visible on the public blog and in search engines. */
export function listPublishedBlogs(blogs: BlogPost[]): BlogPost[] {
  return blogs
    .filter((post) => post.status !== 'draft')
    .sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
}

export function blogPublishedDate(post: BlogPost): string {
  return (post.publishedAt || '').slice(0, 10);
}
