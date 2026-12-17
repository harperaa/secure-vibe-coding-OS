import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// lib/blog.ts resolves content/blog from process.cwd() at import time, so point
// cwd at a throwaway tree of fixture posts before importing it.
const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'blog-queries-')));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const blogDir = path.join(root, 'content', 'blog');
fs.mkdirSync(blogDir, { recursive: true });

const post = (file, fm, body = 'Some words here.') =>
  fs.writeFileSync(path.join(blogDir, file), `---\n${fm.join('\n')}\n---\n${body}\n`);

post('alpha.md', ['title: Alpha', 'description: About tokens', 'date: 2026-01-10', 'category: Security', 'tags: [CSRF, auth]', 'author: Ada']);
post('beta.mdx', ['title: Beta', 'description: Second post', 'date: 2026-03-01', 'category: Security', 'tags: [auth, Next]', 'lastModified: 2026-03-05']);
post('gamma.md', ['title: Gamma', 'description: A guide', 'date: 2026-02-01', 'category: Guides', 'tags: [CSRF]']);
post('delta.md', ['title: Delta', 'description: Old one', 'date: 2025-12-01', 'category: Security']);
post('bare.md', ['date: 2025-01-01']);
fs.writeFileSync(path.join(blogDir, 'notes.txt'), 'not a post');

process.chdir(root);
const blog = await import('../templates/modules/blog/files/lib/blog.ts');

const slugs = (posts) => posts.map((p) => p.slug);

test('getAllPosts returns every .md/.mdx post, newest first', () => {
  const posts = blog.getAllPosts();
  assert.deepEqual(slugs(posts), ['beta', 'gamma', 'alpha', 'delta', 'bare']);
  assert.equal(posts[0].content.trim(), 'Some words here.');
  assert.equal(posts[0].date, '2026-03-01T00:00:00.000Z');
  assert.equal(posts[0].lastModified, '2026-03-05T00:00:00.000Z');
});

test('getPostBySlug fills defaults for missing frontmatter', () => {
  const bare = blog.getPostBySlug('bare');
  assert.equal(bare.title, 'Untitled');
  assert.equal(bare.description, '');
  assert.equal(bare.author, 'Anonymous');
  assert.equal(bare.category, 'Uncategorized');
  assert.deepEqual(bare.tags, []);
  assert.equal(bare.lastModified, undefined);
  assert.equal(bare.readingTime.words, 3);
});

test('getAllPostsMeta drops the content', () => {
  const meta = blog.getAllPostsMeta();
  assert.equal(meta.length, 5);
  assert.ok(meta.every((p) => !('content' in p)));
});

test('getPostsByCategory matches case-insensitively', () => {
  assert.deepEqual(slugs(blog.getPostsByCategory('SECURITY')), ['beta', 'alpha', 'delta']);
  assert.deepEqual(slugs(blog.getPostsByCategory('guides')), ['gamma']);
  assert.deepEqual(blog.getPostsByCategory('none'), []);
});

test('getPostsByTag matches case-insensitively', () => {
  assert.deepEqual(slugs(blog.getPostsByTag('csrf')), ['gamma', 'alpha']);
  assert.deepEqual(slugs(blog.getPostsByTag('NEXT')), ['beta']);
  assert.deepEqual(blog.getPostsByTag('missing'), []);
});

test('getAllCategories and getAllTags are unique and sorted', () => {
  assert.deepEqual(blog.getAllCategories(), ['Guides', 'Security', 'Uncategorized']);
  assert.deepEqual(blog.getAllTags(), ['CSRF', 'Next', 'auth']);
});

test('getRelatedPosts scores 2 per shared category and 1 per shared tag, excluding the post itself', () => {
  // alpha: Security, [CSRF, auth]. beta 2+1, delta 2, gamma 1, bare 0.
  assert.deepEqual(slugs(blog.getRelatedPosts('alpha')), ['beta', 'delta', 'gamma']);
  assert.deepEqual(slugs(blog.getRelatedPosts('alpha', 2)), ['beta', 'delta']);
  assert.deepEqual(slugs(blog.getRelatedPosts('alpha', 10)), ['beta', 'delta', 'gamma']);
});

test('getRelatedPosts returns [] for an unknown slug or a post with nothing in common', () => {
  assert.deepEqual(blog.getRelatedPosts('missing'), []);
  assert.deepEqual(blog.getRelatedPosts('bare'), []);
});

test('searchPosts matches title, description, tags and category case-insensitively', () => {
  assert.deepEqual(slugs(blog.searchPosts('ALP')), ['alpha']);
  assert.deepEqual(slugs(blog.searchPosts('tokens')), ['alpha']);
  assert.deepEqual(slugs(blog.searchPosts('next')), ['beta']);
  assert.deepEqual(slugs(blog.searchPosts('guides')), ['gamma']);
  assert.deepEqual(blog.searchPosts('zzz'), []);
});

test('formatDate gives a long US date', () => {
  assert.equal(blog.formatDate('2026-03-01T12:00:00.000Z'), 'March 1, 2026');
});

function withSiteName(t, value) {
  const before = process.env.NEXT_PUBLIC_SITE_NAME;
  if (value === undefined) delete process.env.NEXT_PUBLIC_SITE_NAME;
  else process.env.NEXT_PUBLIC_SITE_NAME = value;
  t.after(() => {
    if (before === undefined) delete process.env.NEXT_PUBLIC_SITE_NAME;
    else process.env.NEXT_PUBLIC_SITE_NAME = before;
  });
}

test('generatePostJsonLd builds a TechArticle with absolute URLs', (t) => {
  withSiteName(t, undefined);
  const p = { ...blog.getPostBySlug('beta'), image: '/img/beta.png', authorImage: '/img/me.png' };
  const ld = blog.generatePostJsonLd(p, 'https://example.com');
  assert.equal(ld['@type'], 'TechArticle');
  assert.equal(ld.headline, 'Beta');
  assert.equal(ld.image, 'https://example.com/img/beta.png');
  assert.deepEqual(ld.author, { '@type': 'Person', name: 'Anonymous', image: 'https://example.com/img/me.png' });
  assert.equal(ld.datePublished, '2026-03-01T00:00:00.000Z');
  assert.equal(ld.dateModified, '2026-03-05T00:00:00.000Z');
  assert.equal(ld.publisher.name, 'Secure Vibe Coding');
  assert.equal(ld.publisher.logo.url, 'https://example.com/logo.png');
  assert.equal(ld.mainEntityOfPage['@id'], 'https://example.com/blog/beta');
  assert.equal(ld.keywords, 'auth, Next');
  assert.equal(ld.articleSection, 'Security');
  assert.equal(ld.wordCount, 3);
});

test('generatePostJsonLd without images or lastModified', (t) => {
  withSiteName(t, 'Acme');
  const ld = blog.generatePostJsonLd(blog.getPostBySlug('alpha'), 'https://example.com');
  assert.equal(ld.image, undefined);
  assert.equal(ld.author.image, undefined);
  assert.equal(ld.author.name, 'Ada');
  assert.equal(ld.dateModified, ld.datePublished);
  assert.equal(ld.publisher.name, 'Acme');
});

test('generateBlogListJsonLd lists at most 10 posts', (t) => {
  withSiteName(t, undefined);
  const many = Array.from({ length: 12 }, (_, i) => ({ slug: `p${i}`, title: `P${i}`, description: '', date: 'd', author: 'a' }));
  const ld = blog.generateBlogListJsonLd(many, 'https://example.com');
  assert.equal(ld['@type'], 'Blog');
  assert.equal(ld.name, 'Secure Vibe Coding Blog');
  assert.equal(ld.url, 'https://example.com/blog');
  assert.equal(ld.blogPost.length, 10);
  assert.deepEqual(ld.blogPost[0], {
    '@type': 'BlogPosting',
    headline: 'P0',
    description: '',
    datePublished: 'd',
    author: { '@type': 'Person', name: 'a' },
    url: 'https://example.com/blog/p0',
  });
});

test('generateBlogListJsonLd uses NEXT_PUBLIC_SITE_NAME', (t) => {
  withSiteName(t, 'Acme');
  assert.equal(blog.generateBlogListJsonLd([], 'https://x').name, 'Acme Blog');
});
