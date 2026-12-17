import { compileMDX } from 'next-mdx-remote/rsc'
import rehypeHighlight from 'rehype-highlight'
import rehypeSlug from 'rehype-slug'
import rehypeAutolinkHeadings from 'rehype-autolink-headings'
import remarkGfm from 'remark-gfm'
import GithubSlugger from 'github-slugger'

// Custom MDX components
const components = {
  // Add custom components here as needed
  // Example: Callout, CodeBlock, etc.
}

export interface TableOfContentsItem {
  id: string
  title: string
  level: number
}

export async function compileMDXContent(source: string) {
  const { content, frontmatter } = await compileMDX({
    source,
    options: {
      parseFrontmatter: true,
      mdxOptions: {
        remarkPlugins: [remarkGfm],
        rehypePlugins: [
          rehypeSlug,
          [rehypeAutolinkHeadings, { behavior: 'wrap' }],
          rehypeHighlight,
        ],
      },
    },
    components,
  })

  return { content, frontmatter }
}

// Extract table of contents from markdown content
export function extractTableOfContents(content: string): TableOfContentsItem[] {
  const headingRegex = /^(#{1,6})\s+(.+)$/gm
  const toc: TableOfContentsItem[] = []
  // rehype-slug ids every heading (h1-h6) with github-slugger. Using the same
  // slugger, one instance per document fed every heading in order, keeps the
  // ids and the -1, -2 numbering of duplicates in step with the rendered anchors.
  const slugger = new GithubSlugger()
  let match

  // Lines inside fenced code blocks (``` or ~~~) are not headings: a "## Title"
  // in a code sample renders as code and gets no anchor, so a contents entry
  // for it would link nowhere. Blank those lines out before scanning.
  let fence: string | null = null
  content = content
    .split('\n')
    .map((line) => {
      const marker = line.match(/^\s*(```+|~~~+)/)
      if (marker) {
        if (fence === null) fence = marker[1][0]
        else if (marker[1][0] === fence) fence = null
        return ''
      }
      return fence === null ? line : ''
    })
    .join('\n')

  while ((match = headingRegex.exec(content)) !== null) {
    const level = match[1].length
    const title = match[2].trim()
    const id = slugger.slug(title)

    if (level >= 2 && level <= 4) toc.push({ id, title, level })
  }

  return toc
}

// Generate a summary from content (first paragraph or explicit summary)
export function extractSummary(content: string, maxLength = 160): string {
  // Look for explicit summary section - using split instead of regex with 's' flag
  const lines = content.split('\n')
  let inSummary = false
  const summaryLines: string[] = []

  for (const line of lines) {
    if (line.startsWith('## Summary')) {
      inSummary = true
      continue
    }
    if (inSummary) {
      if (line.startsWith('## ') || line.startsWith('---')) {
        break
      }
      if (line.trim()) {
        summaryLines.push(line)
      }
    }
  }

  if (summaryLines.length > 0) {
    return summaryLines.join(' ').trim().slice(0, maxLength)
  }

  // Fall back to first paragraph (non-heading)
  for (const line of lines) {
    if (line.trim() && !line.startsWith('#') && !line.startsWith('---')) {
      return line.trim().slice(0, maxLength)
    }
  }

  return ''
}
