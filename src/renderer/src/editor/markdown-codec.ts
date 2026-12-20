import { MarkdownManager } from '@tiptap/markdown'
import { Markdown } from '@tiptap/markdown'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import { TableKit } from '@tiptap/extension-table/kit'
import type { AnyExtension, JSONContent } from '@tiptap/core'

const LOCAL_ASSET_PREFIX = 'lithe-asset://local/'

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
    Markdown
  ]
}

export function parseMarkdownToJson(markdown: string, baseDir: string | null = null): JSONContent {
  const manager = new MarkdownManager({
    extensions: createMarkdownExtensions()
  })
  const parsed = manager.parse(markdown || '') as JSONContent
  if (!baseDir) {
    return parsed
  }
  return rewriteImageSrcs(parsed, (src) => toDisplayImageUrl(src, baseDir))
}

export function serializeJsonToMarkdown(doc: unknown): string {
  const manager = new MarkdownManager({
    extensions: createMarkdownExtensions()
  })
  const portableDoc =
    doc && typeof doc === 'object'
      ? rewriteImageSrcs(doc as JSONContent, (src) => toPortableMarkdownImageUrl(src))
      : doc
  return manager.serialize(portableDoc as JSONContent)
}
