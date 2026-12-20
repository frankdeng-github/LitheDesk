import { createHash } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import mammoth from 'mammoth'
import type { MaterializeDocxResult } from '@shared/ipc'
import { importImageAsset, writeFileAtomic } from './file-service'

const LOCAL_ASSET_PREFIX = 'lithe-asset://local/'

const MIME_TO_EXT = new Map<string, string>([
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
  ['image/jpg', '.jpg'],
  ['image/gif', '.gif'],
  ['image/webp', '.webp'],
  ['image/svg+xml', '.svg'],
  ['image/bmp', '.bmp'],
  ['image/avif', '.avif']
])

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16)
      return Number.isFinite(code) ? String.fromCodePoint(code) : ''
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : ''
    })
}

function getAttr(attrs: string, name: string): string {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')
  const match = attrs.match(re)
  return decodeHtmlEntities(match?.[1] ?? match?.[2] ?? match?.[3] ?? '')
}

function convertInlineHtml(html: string): string {
  let out = html
  out = out.replace(/<a\b[^>]*>\s*<\/a>/gi, '')
  out = out.replace(/<img\b([^>]*)>/gi, (_m, attrs: string) => {
    const src = getAttr(attrs, 'src').trim()
    if (!src) return ''
    const alt = getAttr(attrs, 'alt').trim().replace(/[\[\]]/g, '')
    return `![${alt}](${src})`
  })
  out = out.replace(/<br\s*\/?>/gi, '\n')
  out = out.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_m, inner: string) => {
    const text = decodeHtmlEntities(inner.replace(/<[^>]+>/g, ''))
    return `\`${text}\``
  })
  out = out.replace(/<(?:strong|b)\b[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, (_m, inner: string) => {
    const content = convertInlineHtml(inner).trim()
    return content ? `**${content}**` : ''
  })
  out = out.replace(/<(?:em|i)\b[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, (_m, inner: string) => {
    const content = convertInlineHtml(inner).trim()
    return content ? `*${content}*` : ''
  })
  out = out.replace(/<(?:s|del|strike)\b[^>]*>([\s\S]*?)<\/(?:s|del|strike)>/gi, (_m, inner: string) => {
    const content = convertInlineHtml(inner).trim()
    return content ? `~~${content}~~` : ''
  })
  out = out.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (_m, attrs: string, inner: string) => {
    const href = getAttr(attrs, 'href').trim()
    const label = convertInlineHtml(inner).trim()
    if (!href) return label
    return `[${label || href}](${href})`
  })
  out = out.replace(/<[^>]+>/g, '')
  return decodeHtmlEntities(out)
}

function escapeTableCell(value: string): string {
  return value
    .replace(/\|/g, '\\|')
    .replace(/\r?\n+/g, '<br>')
    .trim()
}

function findMatchingCloseTag(
  html: string,
  tagName: string,
  startIndex: number
): { openEnd: number; closeStart: number; closeEnd: number } | null {
  const lower = html.toLowerCase()
  const openEnd = lower.indexOf('>', startIndex)
  if (openEnd === -1) return null
  const tokenRe = new RegExp(`<(\\/?)${tagName}\\b[^>]*>`, 'gi')
  tokenRe.lastIndex = openEnd + 1
  let depth = 1
  let m: RegExpExecArray | null
  while ((m = tokenRe.exec(html)) !== null) {
    if (m[1] === '/') {
      depth -= 1
      if (depth === 0) {
        return { openEnd, closeStart: m.index, closeEnd: tokenRe.lastIndex }
      }
    } else {
      depth += 1
    }
  }
  return null
}

function replaceTopLevelTag(
  html: string,
  tagNames: string[],
  replacer: (tag: string, inner: string) => string
): string {
  const tagPattern = new RegExp(`<(${tagNames.join('|')})\\b[^>]*>`, 'i')
  let result = ''
  let cursor = 0
  while (cursor < html.length) {
    const slice = html.slice(cursor)
    const match = tagPattern.exec(slice)
    if (!match || !match[1]) {
      result += slice
      break
    }
    const tagStart = cursor + match.index
    const tag = match[1].toLowerCase()
    const bounds = findMatchingCloseTag(html, tag, tagStart)
    if (!bounds) {
      result += slice
      break
    }
    result += html.slice(cursor, tagStart)
    const inner = html.slice(bounds.openEnd + 1, bounds.closeStart)
    result += replacer(tag, inner)
    cursor = bounds.closeEnd
  }
  return result
}

const ALIGN_MARKER_RE = /@@LITHE_ALIGN:(center|right|justify)@@/gi

function extractAlignMarker(text: string): { align: 'center' | 'right' | 'justify' | null; text: string } {
  const match = ALIGN_MARKER_RE.exec(text)
  ALIGN_MARKER_RE.lastIndex = 0
  if (!match || !match[1]) {
    return { align: null, text }
  }
  const align = match[1].toLowerCase() as 'center' | 'right' | 'justify'
  return { align, text: text.replace(ALIGN_MARKER_RE, '') }
}

function convertTableHtml(tableInner: string): string {
  const rows: string[][] = []
  const colAligns: Array<'center' | 'right' | null> = []
  const rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi
  let rowMatch: RegExpExecArray | null
  while ((rowMatch = rowRe.exec(tableInner)) !== null) {
    const cells: string[] = []
    const cellRe = /<(?:th|td)\b[^>]*>([\s\S]*?)<\/(?:th|td)>/gi
    let cellMatch: RegExpExecArray | null
    let colIdx = 0
    while ((cellMatch = cellRe.exec(rowMatch[1] ?? '')) !== null) {
      const rawCell = (cellMatch[1] ?? '').replace(/<\/p>\s*<p\b[^>]*>/gi, '\n')
      const { align, text } = extractAlignMarker(convertInlineHtml(rawCell))
      if (colAligns[colIdx] === undefined) {
        colAligns[colIdx] = null
      }
      if (!colAligns[colIdx] && (align === 'center' || align === 'right')) {
        colAligns[colIdx] = align
      }
      cells.push(escapeTableCell(text))
      colIdx += 1
    }
    if (cells.length > 0) {
      rows.push(cells)
    }
  }
  if (rows.length === 0) return ''
  const colCount = rows.reduce((max, r) => Math.max(max, r.length), 0)
  const padRow = (row: string[]) => {
    const padded = [...row]
    while (padded.length < colCount) padded.push('')
    return `| ${padded.join(' | ')} |`
  }
  const header = padRow(rows[0]!)
  const separatorCells = Array.from({ length: colCount }, (_, i) => {
    const a = colAligns[i]
    if (a === 'center') return ':---:'
    if (a === 'right') return '---:'
    return '---'
  })
  const separator = `| ${separatorCells.join(' | ')} |`
  const body = rows.slice(1).map(padRow)
  return [header, separator, ...body].join('\n')
}

function convertListHtml(html: string, ordered: boolean, depth = 0): string {
  const indent = '  '.repeat(depth)
  const lines: string[] = []
  let index = 1
  replaceTopLevelTag(html, ['li'], (_tag, rawBody) => {
    const nestedLists: string[] = []
    const bodyWithoutNested = replaceTopLevelTag(rawBody, ['ul', 'ol'], (listTag, inner) => {
      nestedLists.push(convertListHtml(inner, listTag === 'ol', depth + 1))
      return ''
    })
    const text = convertInlineHtml(bodyWithoutNested).replace(/\s*\n\s*/g, ' ').trim()
    const marker = ordered ? `${index}. ` : '- '
    lines.push(`${indent}${marker}${text}`)
    for (const nested of nestedLists) {
      if (nested) lines.push(nested)
    }
    index += 1
    return ''
  })
  return lines.join('\n')
}

/**
 * Pure TypeScript HTML -> GFM Markdown converter tailored for `mammoth.convertToHtml` output.
 */
export function htmlToGfmMarkdown(html: string): string {
  if (!html || !html.trim()) return ''
  let out = html.replace(/\r\n/g, '\n')
  out = out.replace(/<a\b[^>]*>\s*<\/a>/gi, '')

  const tablePlaceholders: string[] = []
  out = out.replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (_m, inner: string) => {
    const md = convertTableHtml(inner)
    if (!md) return '\n\n'
    const token = `__LITHEDESK_TABLE_${tablePlaceholders.length}__`
    tablePlaceholders.push(md)
    return `\n\n${token}\n\n`
  })

  out = out.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_m, inner: string) => {
    const code = decodeHtmlEntities(inner.replace(/<\/?code\b[^>]*>/gi, '').replace(/<[^>]+>/g, ''))
    return `\n\n\`\`\`\n${code.replace(/\n$/, '')}\n\`\`\`\n\n`
  })

  out = out.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner: string) => {
    const innerMd = htmlToGfmMarkdown(inner)
    const quoted = innerMd
      .split('\n')
      .map((line) => (line.trim() ? `> ${line}` : '>'))
      .join('\n')
    return `\n\n${quoted}\n\n`
  })

  out = replaceTopLevelTag(out, ['ul', 'ol'], (tag, inner) => {
    const listMd = convertListHtml(inner, tag === 'ol', 0)
    return listMd ? `\n\n${listMd}\n\n` : '\n\n'
  })

  out = out.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, level: string, inner: string) => {
    const hashes = '#'.repeat(Number(level))
    const rawText = convertInlineHtml(inner).replace(/\s+/g, ' ').trim()
    const { align, text } = extractAlignMarker(rawText)
    const trimmed = text.trim()
    if (!trimmed) return '\n\n'
    const headingMd = `${hashes} ${trimmed}`
    if (align) {
      const token = `__LITHEDESK_TABLE_${tablePlaceholders.length}__`
      tablePlaceholders.push(`<div align="${align}">\n\n${headingMd}\n\n</div>`)
      return `\n\n${token}\n\n`
    }
    return `\n\n${headingMd}\n\n`
  })

  out = out.replace(/<hr\s*\/?>/gi, '\n\n---\n\n')

  out = out.replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, (_m, inner: string) => {
    const rawText = convertInlineHtml(inner).trim()
    const { align, text } = extractAlignMarker(rawText)
    const trimmed = text.trim()
    if (!trimmed) return '\n\n'
    const isStandaloneImage = /^!\[[^\]]*\]\([^)]+\)$/.test(trimmed)
    if (align && !(align === 'center' && isStandaloneImage)) {
      const token = `__LITHEDESK_TABLE_${tablePlaceholders.length}__`
      tablePlaceholders.push(`<div align="${align}">\n\n${trimmed}\n\n</div>`)
      return `\n\n${token}\n\n`
    }
    return `\n\n${trimmed}\n\n`
  })

  out = convertInlineHtml(out)
  for (let i = 0; i < tablePlaceholders.length; i++) {
    out = out.replace(`__LITHEDESK_TABLE_${i}__`, () => tablePlaceholders[i]!)
  }
  out = out.replace(ALIGN_MARKER_RE, '')
  return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

async function defaultPathExists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath)
    return true
  } catch {
    return false
  }
}

export interface SiblingMarkdownResolution {
  existingSiblingMarkdownPath: string | null
  suggestedMarkdownPath: string
}

export async function resolveUniqueSiblingMarkdownPath(
  docxPath: string,
  existsFn: (p: string) => Promise<boolean> = defaultPathExists,
  customName?: string
): Promise<SiblingMarkdownResolution> {
  const resolvedDocx = path.resolve(docxPath)
  const dir = path.dirname(resolvedDocx)
  const docxStem = path.basename(resolvedDocx, path.extname(resolvedDocx))
  const directSibling = path.join(dir, `${docxStem}.md`)
  const siblingExists = await existsFn(directSibling)

  let baseStem = docxStem
  if (customName && customName.trim().length > 0) {
    const cleaned = path
      .basename(customName.trim())
      .replace(/\.(docx|md|markdown)$/i, '')
      .trim()
    if (cleaned.length > 0) {
      baseStem = cleaned
    }
  }

  let candidate = path.join(dir, `${baseStem}.md`)
  let counter = 2
  while (await existsFn(candidate)) {
    candidate = path.join(dir, `${baseStem} (${counter}).md`)
    counter += 1
  }

  return {
    existingSiblingMarkdownPath: siblingExists ? directSibling : null,
    suggestedMarkdownPath: candidate
  }
}

export interface DocxPreviewImportResult {
  markdown: string
  imageCount: number
  previewDir: string
  durationMs: number
}

function toPosixDisplayUrl(absFilePath: string): string {
  const posix = absFilePath.replace(/\\/g, '/')
  return `${LOCAL_ASSET_PREFIX}${encodeURI(posix)}`
}

export async function importDocxForPreview(
  docxPath: string,
  previewCacheRoot: string
): Promise<DocxPreviewImportResult> {
  const startedAt = performance.now()
  const resolvedDocx = path.resolve(docxPath)
  const [buffer, stat] = await Promise.all([fs.readFile(resolvedDocx), fs.stat(resolvedDocx)])

  const previewId = createHash('sha1')
    .update(`${resolvedDocx}|${stat.mtimeMs}|${stat.size}`)
    .digest('hex')
    .slice(0, 16)
  const previewDir = path.join(path.resolve(previewCacheRoot), previewId)
  let imageCount = 0

  type MammothTransformParagraph = {
    alignment?: string | null
    children?: unknown[]
    [key: string]: unknown
  }
  const mammothWithTransforms = mammoth as unknown as {
    transforms: {
      paragraph: (fn: (p: MammothTransformParagraph) => MammothTransformParagraph) => unknown
    }
  }
  const result = await mammoth.convertToHtml(
    { buffer },
    {
      transformDocument: mammothWithTransforms.transforms.paragraph((paragraph) => {
        const rawAlign = typeof paragraph.alignment === 'string' ? paragraph.alignment.toLowerCase() : ''
        const mapped = rawAlign === 'both' ? 'justify' : rawAlign
        if (mapped === 'center' || mapped === 'right' || mapped === 'justify') {
          return {
            ...paragraph,
            children: [
              { type: 'run', children: [{ type: 'text', value: `@@LITHE_ALIGN:${mapped}@@` }] },
              ...(Array.isArray(paragraph.children) ? paragraph.children : [])
            ]
          }
        }
        return paragraph
      }) as never,
      convertImage: mammoth.images.imgElement(async (image) => {
        imageCount += 1
        await fs.mkdir(previewDir, { recursive: true })
        const ext = MIME_TO_EXT.get((image.contentType || '').toLowerCase()) ?? '.png'
        const fileName = `img-${String(imageCount).padStart(3, '0')}${ext}`
        const targetPath = path.join(previewDir, fileName)
        const base64 = await image.read('base64')
        await fs.writeFile(targetPath, Buffer.from(base64, 'base64'))
        return {
          src: toPosixDisplayUrl(targetPath)
        }
      })
    }
  )

  const markdown = htmlToGfmMarkdown(result.value ?? '')
  return {
    markdown,
    imageCount,
    previewDir,
    durationMs: Math.max(0, Math.round((performance.now() - startedAt) * 100) / 100)
  }
}

export async function materializeDocxToMarkdown(
  docxPath: string,
  markdown: string,
  previewCacheRoot: string,
  customName?: string
): Promise<MaterializeDocxResult> {
  const startedAt = performance.now()
  const resolvedDocx = path.resolve(docxPath)
  const resolvedCacheRoot = path.resolve(previewCacheRoot)
  const { suggestedMarkdownPath } = await resolveUniqueSiblingMarkdownPath(
    resolvedDocx,
    defaultPathExists,
    customName
  )

  let rewrittenMarkdown = markdown
  const rewrittenImages: Record<string, string> = {}

  const imageUrlRe = /!\[[^\]]*\]\((lithe-asset:\/\/local\/[^)\s]+)\)/g
  const seenUrls = new Set<string>()
  let match: RegExpExecArray | null
  while ((match = imageUrlRe.exec(markdown)) !== null) {
    const rawUrl = match[1]
    if (!rawUrl || seenUrls.has(rawUrl)) continue
    seenUrls.add(rawUrl)

    const encodedPath = rawUrl.slice(LOCAL_ASSET_PREFIX.length)
    let decodedPath = encodedPath
    try {
      decodedPath = decodeURI(encodedPath)
    } catch {
      decodedPath = encodedPath
    }
    const normalizedLocal = path.resolve(decodedPath)
    const rel = path.relative(resolvedCacheRoot, normalizedLocal)
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      continue
    }

    try {
      const imported = await importImageAsset(
        suggestedMarkdownPath,
        normalizedLocal,
        path.basename(normalizedLocal)
      )
      rewrittenMarkdown = rewrittenMarkdown.split(rawUrl).join(imported.relativePath)
      const docDirPosix = path.dirname(suggestedMarkdownPath).replace(/\\/g, '/').replace(/\/+$/, '')
      const newDisplayUrl = `${LOCAL_ASSET_PREFIX}${encodeURI(`${docDirPosix}/${imported.relativePath}`)}`
      rewrittenImages[rawUrl] = newDisplayUrl
    } catch {
      // Keep original URL if temp image was already cleaned up.
    }
  }

  try {
    const saveDurationMs = await writeFileAtomic(suggestedMarkdownPath, rewrittenMarkdown)
    const stat = await fs.stat(suggestedMarkdownPath)
    return {
      ok: true,
      path: suggestedMarkdownPath,
      name: path.basename(suggestedMarkdownPath),
      content: rewrittenMarkdown,
      mtimeMs: stat.mtimeMs,
      durationMs: saveDurationMs || Math.max(0, performance.now() - startedAt),
      rewrittenImages
    }
  } catch (err) {
    return {
      ok: false,
      path: suggestedMarkdownPath,
      mtimeMs: 0,
      durationMs: 0,
      error: err instanceof Error ? err.message : String(err)
    }
  }
}
