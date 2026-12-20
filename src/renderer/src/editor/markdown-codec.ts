import { MarkdownManager } from '@tiptap/markdown'
import { Markdown } from '@tiptap/markdown'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import { TableKit } from '@tiptap/extension-table/kit'
import type { AnyExtension, JSONContent } from '@tiptap/core'
import {
  LitheTextAlign,
  isValidTextAlignment,
  type TextAlignment
} from './text-align-extension'

const LOCAL_ASSET_PREFIX = 'lithe-asset://local/'
const ESCAPED_BOLD_SENTINEL = '\uE000LITHE_ESC_BOLD\uE001'
const CJK_BOLD_OPEN = '\uE002'
const CJK_BOLD_CLOSE = '\uE003'
const CJK_BOLD_SENTINEL_RE = /\uE002([^\uE003]+)\uE003/g
const CJK_BOLD_RE = /(?<!\*)\*\*(?!\s|\*)([^\n*]+?)(?<!\s|\*)\*\*(?!\*)/g

function normalizeSlashes(value: string): string {
  return value.replace(/\\/g, '/')
}

/**
 * Convert a relative Markdown image path (e.g. `assets/foo.png`) into
 * a `lithe-asset://local/...` display URL for the Electron renderer.
 */
export function toDisplayImageUrl(src: string, baseDir: string | null): string {
  if (!src) return src
  if (
    src.startsWith('lithe-asset://') ||
    src.startsWith('http://') ||
    src.startsWith('https://') ||
    src.startsWith('data:') ||
    src.startsWith('blob:')
  ) {
    return src
  }

  const normalizedSrc = normalizeSlashes(src).replace(/^\.\//, '')
  if (!baseDir) {
    return normalizedSrc
  }

  const normalizedBase = normalizeSlashes(baseDir).replace(/\/+$/, '')
  const absolutePath =
    normalizedSrc.startsWith('/') || /^[a-zA-Z]:\//.test(normalizedSrc)
      ? normalizedSrc
      : `${normalizedBase}/${normalizedSrc}`

  return `${LOCAL_ASSET_PREFIX}${encodeURI(absolutePath)}`
}

/**
 * Restore a `lithe-asset://local/...` URL back to a portable relative
 * `assets/...` path when serializing Markdown.
 */
export function toPortableMarkdownImageUrl(src: string): string {
  if (!src) return src
  if (!src.startsWith(LOCAL_ASSET_PREFIX)) {
    return src
  }

  const rawPath = src.slice(LOCAL_ASSET_PREFIX.length)
  let decoded = rawPath
  try {
    decoded = decodeURI(rawPath)
  } catch {
    decoded = rawPath
  }

  const normalized = normalizeSlashes(decoded)
  const assetsMarker = '/assets/'
  const markerIndex = normalized.lastIndexOf(assetsMarker)
  if (markerIndex !== -1) {
    return `assets/${normalized.slice(markerIndex + assetsMarker.length)}`
  }
  if (normalized.startsWith('assets/')) {
    return normalized
  }
  return decoded
}

function rewriteImageSrcs(
  node: JSONContent,
  transform: (src: string) => string
): JSONContent {
  const next: JSONContent = { ...node }
  if (next.type === 'image' && next.attrs && typeof next.attrs.src === 'string') {
    next.attrs = {
      ...next.attrs,
      src: transform(next.attrs.src)
    }
  }
  if (Array.isArray(next.content)) {
    next.content = next.content.map((child) => rewriteImageSrcs(child, transform))
  }
  return next
}

export function createMarkdownExtensions(): AnyExtension[] {
  return [
    StarterKit,
    TableKit.configure({
      table: {
        resizable: false
      }
    }),
    Image.configure({
      allowBase64: false
    }),
    LitheTextAlign,
    Markdown
  ]
}

function protectEscapedBold(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  let inFence = false
  let fenceChar = ''
  return lines
    .map((line) => {
      const fenceMatch = /^(\s*)(`{3,}|~{3,})/.exec(line)
      if (fenceMatch && fenceMatch[2]) {
        const ch = fenceMatch[2][0]!
        if (!inFence) {
          inFence = true
          fenceChar = ch
        } else if (ch === fenceChar) {
          inFence = false
          fenceChar = ''
        }
        return line
      }
      if (inFence) return line
      // Preserve inline code spans untouched while protecting \*\* and CJK-flanked **...**
      return line
        .split(/(`[^`]+`)/g)
        .map((seg, idx) => {
          if (idx % 2 === 1) return seg
          return seg
            .replace(/\\\*\\\*/g, ESCAPED_BOLD_SENTINEL)
            .replace(CJK_BOLD_RE, (_m, inner: string) => {
              if (/[“”‘’《》〈〉「」『』【】（）—…]/.test(inner)) {
                return `${CJK_BOLD_OPEN}${inner}${CJK_BOLD_CLOSE}`
              }
              return `**${inner}**`
            })
        })
        .join('')
    })
    .join('\n')
}

function fixCjkBoldInAst(node: JSONContent): JSONContent {
  if (node.type === 'codeBlock') {
    return node
  }
  if (!Array.isArray(node.content)) {
    if (node.type === 'text' && typeof node.text === 'string' && node.text.includes(ESCAPED_BOLD_SENTINEL)) {
      return { ...node, text: node.text.replaceAll(ESCAPED_BOLD_SENTINEL, '**') }
    }
    return node
  }

  const nextContent: JSONContent[] = []
  for (const child of node.content) {
    if (child.type === 'text' && typeof child.text === 'string') {
      const existingMarks = Array.isArray(child.marks) ? child.marks : []
      const hasCodeMark = existingMarks.some((m) => m.type === 'code')
      if (hasCodeMark || (!child.text.includes('**') && !child.text.includes(CJK_BOLD_OPEN))) {
        nextContent.push(
          child.text.includes(ESCAPED_BOLD_SENTINEL)
            ? { ...child, text: child.text.replaceAll(ESCAPED_BOLD_SENTINEL, '**') }
            : child
        )
        continue
      }

      const activeRe = child.text.includes(CJK_BOLD_OPEN) ? CJK_BOLD_SENTINEL_RE : CJK_BOLD_RE
      activeRe.lastIndex = 0
      let lastIndex = 0
      let match: RegExpExecArray | null
      let found = false
      while ((match = activeRe.exec(child.text)) !== null) {
        found = true
        if (match.index > lastIndex) {
          const before = child.text.slice(lastIndex, match.index).replaceAll(ESCAPED_BOLD_SENTINEL, '**')
          if (before) {
            nextContent.push({
              type: 'text',
              text: before,
              ...(existingMarks.length > 0 ? { marks: existingMarks } : {})
            })
          }
        }
        const boldInner = (match[1] ?? '').replaceAll(ESCAPED_BOLD_SENTINEL, '**')
        if (boldInner) {
          const hasBold = existingMarks.some((m) => m.type === 'bold')
          const boldMarks = hasBold ? existingMarks : [...existingMarks, { type: 'bold' }]
          nextContent.push({
            type: 'text',
            text: boldInner,
            marks: boldMarks
          })
        }
        lastIndex = match.index + match[0].length
      }

      if (!found) {
        nextContent.push(
          child.text.includes(ESCAPED_BOLD_SENTINEL)
            ? { ...child, text: child.text.replaceAll(ESCAPED_BOLD_SENTINEL, '**') }
            : child
        )
      } else if (lastIndex < child.text.length) {
        const after = child.text.slice(lastIndex).replaceAll(ESCAPED_BOLD_SENTINEL, '**')
        if (after) {
          nextContent.push({
            type: 'text',
            text: after,
            ...(existingMarks.length > 0 ? { marks: existingMarks } : {})
          })
        }
      }
    } else {
      nextContent.push(fixCjkBoldInAst(child))
    }
  }

  return { ...node, content: nextContent }
}

function parseAlignFromAttrString(attrStr: string): TextAlignment | null {
  const alignMatch = /\balign\s*=\s*["'](left|center|right|justify)["']/i.exec(attrStr)
  if (alignMatch && alignMatch[1]) {
    return alignMatch[1].toLowerCase() as TextAlignment
  }
  const styleMatch = /\bstyle\s*=\s*["'][^"']*text-align\s*:\s*(left|center|right|justify)[^"']*["']/i.exec(
    attrStr
  )
  if (styleMatch && styleMatch[1]) {
    return styleMatch[1].toLowerCase() as TextAlignment
  }
  return null
}

function stampAlignmentOnNodes(nodes: JSONContent[], align: TextAlignment): JSONContent[] {
  return nodes.map((node) => {
    if (node.type === 'image') {
      const stored = align === 'left' || align === 'right' ? align : null
      return {
        ...node,
        attrs: { ...(node.attrs ?? {}), textAlign: stored }
      }
    }
    if (node.type === 'paragraph' || node.type === 'heading') {
      if (
        node.type === 'paragraph' &&
        Array.isArray(node.content) &&
        node.content.length === 1 &&
        node.content[0]?.type === 'image'
      ) {
        const storedImg = align === 'left' || align === 'right' ? align : null
        return {
          ...node,
          attrs: { ...(node.attrs ?? {}), textAlign: align === 'left' ? null : align },
          content: [
            {
              ...node.content[0],
              attrs: { ...(node.content[0].attrs ?? {}), textAlign: storedImg }
            }
          ]
        }
      }
      return {
        ...node,
        attrs: { ...(node.attrs ?? {}), textAlign: align === 'left' ? null : align }
      }
    }
    return node
  })
}

export function parseMarkdownToJson(markdown: string, baseDir: string | null = null): JSONContent {
  const manager = new MarkdownManager({
    extensions: createMarkdownExtensions()
  })
  const protectedMd = protectEscapedBold(markdown || '')
  const lines = protectedMd.split('\n')
  const content: JSONContent[] = []
  let plainBuf: string[] = []
  let inFence = false
  let fenceChar = ''

  const flushPlain = () => {
    if (plainBuf.length === 0) return
    const text = plainBuf.join('\n')
    plainBuf = []
    if (!text.trim()) return
    const parsed = manager.parse(text) as JSONContent
    if (Array.isArray(parsed.content)) {
      content.push(...parsed.content)
    }
  }

  let i = 0
  while (i < lines.length) {
    const line = lines[i] ?? ''
    const fenceMatch = /^(\s*)(`{3,}|~{3,})/.exec(line)
    if (fenceMatch && fenceMatch[2]) {
      const ch = fenceMatch[2][0]!
      if (!inFence) {
        inFence = true
        fenceChar = ch
      } else if (ch === fenceChar) {
        inFence = false
        fenceChar = ''
      }
      plainBuf.push(line)
      i++
      continue
    }

    if (inFence) {
      plainBuf.push(line)
      i++
      continue
    }

    const trimmed = line.trim()

    // Single-line <div|p|h1-h6 align="..." or style="text-align:...">...</tag>
    const singleLineMatch = /^<(p|h[1-6]|div)\s+([^>]+)>([\s\S]*)<\/\1>$/i.exec(trimmed)
    if (singleLineMatch) {
      const tag = singleLineMatch[1]!.toLowerCase()
      const align = parseAlignFromAttrString(singleLineMatch[2]!)
      if (align) {
        flushPlain()
        let inner = (singleLineMatch[3] ?? '').trim()
        if (tag.startsWith('h')) {
          inner = `${'#'.repeat(Number(tag[1]))} ${inner}`
        }
        const parsed = manager.parse(inner) as JSONContent
        if (Array.isArray(parsed.content)) {
          content.push(...stampAlignmentOnNodes(parsed.content, align))
        }
        i++
        continue
      }
    }

    // Multi-line <div align="..."> ... </div>
    const openDivMatch = /^<div\s+([^>]+)>$/i.exec(trimmed)
    if (openDivMatch) {
      const align = parseAlignFromAttrString(openDivMatch[1]!)
      if (align) {
        let j = i + 1
        let depth = 1
        while (j < lines.length && depth > 0) {
          const innerTrim = (lines[j] ?? '').trim()
          if (/^<div\b[^>]*>$/i.test(innerTrim)) depth += 1
          else if (/^<\/div>$/i.test(innerTrim)) depth -= 1
          if (depth > 0) j++
        }
        if (depth === 0) {
          flushPlain()
          const innerMd = lines.slice(i + 1, j).join('\n')
          const parsed = manager.parse(innerMd) as JSONContent
          if (Array.isArray(parsed.content)) {
            content.push(...stampAlignmentOnNodes(parsed.content, align))
          }
          i = j + 1
          continue
        }
      }
    }

    plainBuf.push(line)
    i++
  }
  flushPlain()

  const combined: JSONContent = content.length > 0 ? { type: 'doc', content } : (manager.parse('') as JSONContent)
  const fixed = fixCjkBoldInAst(combined)
  if (!baseDir) {
    return fixed
  }
  return rewriteImageSrcs(fixed, (src) => toDisplayImageUrl(src, baseDir))
}

function getWrapperAlignmentForNode(node: JSONContent): TextAlignment | null {
  if (node.type === 'paragraph' || node.type === 'heading') {
    const raw = node.attrs?.textAlign
    if (isValidTextAlignment(raw) && raw !== 'left') {
      return raw
    }
    if (
      node.type === 'paragraph' &&
      Array.isArray(node.content) &&
      node.content.length === 1 &&
      node.content[0]?.type === 'image'
    ) {
      const imgAlign = node.content[0].attrs?.textAlign
      if (imgAlign === 'left' || imgAlign === 'right') {
        return imgAlign
      }
    }
  } else if (node.type === 'image') {
    const imgAlign = node.attrs?.textAlign
    if (imgAlign === 'left' || imgAlign === 'right') {
      return imgAlign
    }
  }
  return null
}

export function serializeJsonToMarkdown(doc: unknown): string {
  const manager = new MarkdownManager({
    extensions: createMarkdownExtensions()
  })
  const portableDoc =
    doc && typeof doc === 'object'
      ? rewriteImageSrcs(doc as JSONContent, (src) => toPortableMarkdownImageUrl(src))
      : doc

  const root = portableDoc as JSONContent
  if (!root || !Array.isArray(root.content)) {
    return manager.serialize(root)
  }

  const parts: string[] = []
  let plainBatch: JSONContent[] = []

  const flushBatch = () => {
    if (plainBatch.length === 0) return
    const serialized = manager.serialize({ type: 'doc', content: plainBatch }).replace(/^\n+|\n+$/g, '')
    if (serialized.trim()) parts.push(serialized)
    plainBatch = []
  }

  for (const node of root.content) {
    const wrapAlign = getWrapperAlignmentForNode(node)
    if (wrapAlign) {
      flushBatch()
      const innerMd = manager.serialize({ type: 'doc', content: [node] }).trim()
      if (innerMd) {
        parts.push(`<div align="${wrapAlign}">\n\n${innerMd}\n\n</div>`)
      }
    } else {
      plainBatch.push(node)
    }
  }
  flushBatch()

  return parts.join('\n\n')
}
