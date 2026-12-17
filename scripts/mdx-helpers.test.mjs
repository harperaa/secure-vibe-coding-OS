import { test } from 'node:test';
import assert from 'node:assert/strict';

// lib/mdx.ts is the installed copy of the blog module's file; the module copy
// is the source (CI checks the two are identical).
const { extractTableOfContents, extractSummary } = await import('../templates/modules/blog/files/lib/mdx.ts');

test('extractTableOfContents lists levels 2-4 only', () => {
  const md = ['# Title', '## Two', '### Three', '#### Four', '##### Five', '###### Six', '##NoSpace', 'text ## not a heading'].join('\n');
  assert.deepEqual(extractTableOfContents(md), [
    { id: 'two', title: 'Two', level: 2 },
    { id: 'three', title: 'Three', level: 3 },
    { id: 'four', title: 'Four', level: 4 },
  ]);
});

test('extractTableOfContents slugs titles like rehype-slug and suffixes duplicates', () => {
  const md = ['## Hello, World!', '## Hello World', '### hello world', '##   Trimmed   ', '## Step 1: Install'].join('\n');
  assert.deepEqual(
    extractTableOfContents(md).map(({ id, title }) => [id, title]),
    [
      ['hello-world', 'Hello, World!'],
      ['hello-world-1', 'Hello World'],
      ['hello-world-2', 'hello world'],
      ['trimmed', 'Trimmed'],
      ['step-1-install', 'Step 1: Install'],
    ]
  );
});

// rehype-slug uses github-slugger, which drops "." and "&" without a dash,
// keeps "_" and non-ASCII letters, and keeps one dash per space. The ids below
// are what rehype-slug puts on the rendered headings (issue #142).
test('extractTableOfContents ids match rehype-slug for punctuation and non-ASCII', () => {
  const titles = ['Why Node.js 24?', 'C++ & Rust', 'foo_bar', 'café', 'A - B', 'Über Größe', '日本語の見出し'];
  assert.deepEqual(
    extractTableOfContents(titles.map((t) => `## ${t}`).join('\n')).map((h) => h.id),
    ['why-nodejs-24', 'c--rust', 'foo_bar', 'café', 'a---b', 'über-größe', '日本語の見出し']
  );
});

test('extractTableOfContents numbers a heading repeated twice like rehype-slug', () => {
  assert.deepEqual(
    extractTableOfContents('## Setup\n## Setup\n### Setup').map((h) => h.id),
    ['setup', 'setup-1', 'setup-2']
  );
});

test('extractTableOfContents counts h1 and h5-h6 duplicates like rehype-slug, without listing them', () => {
  assert.deepEqual(
    extractTableOfContents('# Setup\n## Setup\n##### Notes\n### Notes').map(({ id, level }) => [id, level]),
    [['setup-1', 2], ['notes-1', 3]]
  );
});

test('extractTableOfContents ids equal the ids rehype-slug renders', async () => {
  const { unified } = await import('unified');
  const { default: remarkParse } = await import('remark-parse');
  const { default: remarkRehype } = await import('remark-rehype');
  const { default: rehypeSlug } = await import('rehype-slug');
  const md = [
    '# Setup',
    '## Why Node.js 24?',
    '## C++ & Rust',
    '### foo_bar',
    '## café',
    '#### A - B',
    '## Setup',
    '## Setup',
    '## Hello, World!',
    '## Step 1: Install',
    '## 日本語の見出し',
    '###### Notes',
    '### Notes',
  ].join('\n\n');
  const processor = unified().use(remarkParse).use(remarkRehype).use(rehypeSlug);
  const tree = await processor.run(processor.parse(md));
  const rendered = tree.children.filter((n) => n.type === 'element' && /^h[2-4]$/.test(n.tagName)).map((n) => n.properties.id);
  assert.deepEqual(extractTableOfContents(md).map((h) => h.id), rendered);
});

test('extractTableOfContents skips headings inside ``` and ~~~ fences', () => {
  const md = [
    '## Before',
    '```bash',
    '## inside backticks',
    '```',
    '~~~',
    '### inside tildes',
    '~~~',
    '  ```',
    '## inside indented fence',
    '  ```',
    '## After',
  ].join('\n');
  assert.deepEqual(extractTableOfContents(md).map((h) => h.title), ['Before', 'After']);
});

test('extractTableOfContents: a different fence marker does not close the fence', () => {
  const md = ['```', '~~~', '## still code', '```', '## Outside', '~~~md', '```', '## also code', '~~~', '## Last'].join('\n');
  assert.deepEqual(extractTableOfContents(md).map((h) => h.title), ['Outside', 'Last']);
});

test('extractTableOfContents: an unclosed fence hides the rest of the document', () => {
  assert.deepEqual(extractTableOfContents('## A\n```\n## B\n## C').map((h) => h.title), ['A']);
});

test('extractTableOfContents returns [] for content without headings', () => {
  assert.deepEqual(extractTableOfContents(''), []);
  assert.deepEqual(extractTableOfContents('just text\n\nmore'), []);
});

test('extractSummary prefers an explicit ## Summary section', () => {
  const md = ['# Title', 'First paragraph.', '', '## Summary', '', 'Line one', 'line two.', '', '## Next', 'not included'].join('\n');
  assert.equal(extractSummary(md), 'Line one line two.');
});

test('extractSummary stops the summary at a --- rule', () => {
  assert.equal(extractSummary('## Summary\nKept.\n---\nDropped.'), 'Kept.');
});

test('extractSummary cuts the summary to maxLength', () => {
  const md = `## Summary\n${'a'.repeat(300)}`;
  assert.equal(extractSummary(md).length, 160);
  assert.equal(extractSummary(md, 10), 'a'.repeat(10));
});

test('extractSummary falls back to the first non-heading, non-rule line', () => {
  const md = ['---', '# Title', '', '## Intro', '   The first real line.   ', 'Second line.'].join('\n');
  assert.equal(extractSummary(md), 'The first real line.');
  assert.equal(extractSummary(md, 8), 'The firs');
});

test('extractSummary: an empty Summary section falls back to the first paragraph', () => {
  assert.equal(extractSummary('Opening line.\n## Summary\n\n## Next\nbody'), 'Opening line.');
});

test('extractSummary returns "" when there is no text', () => {
  assert.equal(extractSummary(''), '');
  assert.equal(extractSummary('# Only\n## Headings\n---'), '');
});
