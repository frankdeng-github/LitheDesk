import type { ExportFontMode, ExportTemplateId } from './ipc'

export interface ExportFontSet {
  title: string
  heading: string
  body: string
  mono: string
}

export interface ExportTemplateSpec {
  id: ExportTemplateId
  label: string
  description: string
  pageSize: 'A4'
  pageWidthMm: number
  pageHeightMm: number
  marginsMm: {
    top: number
    bottom: number
    left: number
    right: number
  }
  bodyFontSizePt: number
  titleFontSizePt: number
  lineSpacingPt: number
  firstLineIndentChars: number
  fonts: Record<ExportFontMode, ExportFontSet>
}

export const EXPORT_TEMPLATES: Record<ExportTemplateId, ExportTemplateSpec> = {
  'official-gb9704': {
    id: 'official-gb9704',
    label: '党政公文 (GB/T 9704)',
    description: 'A4、上37/下35/左28/右26mm、三号16pt、固定行距28pt、首行缩进2字符',
    pageSize: 'A4',
    pageWidthMm: 210,
    pageHeightMm: 297,
    marginsMm: {
      top: 37,
      bottom: 35,
      left: 28,
      right: 26
    },
    bodyFontSizePt: 16,
    titleFontSizePt: 22,
    lineSpacingPt: 28,
    firstLineIndentChars: 2,
    fonts: {
      'open-source': {
        title: 'Noto Serif SC',
        heading: 'Noto Sans SC',
        body: 'Noto Serif SC',
        mono: 'JetBrains Mono'
      },
      'system-gb9704': {
        title: '方正小标宋简体',
        heading: '黑体',
        body: '仿宋_GB2312',
        mono: 'Consolas'
      }
    }
  },
  'modern-report': {
    id: 'modern-report',
    label: '现代报告',
    description: 'A4、均衡页边距24mm、正文11pt、舒展行距18pt、无首行缩进',
    pageSize: 'A4',
    pageWidthMm: 210,
    pageHeightMm: 297,
    marginsMm: {
      top: 24,
      bottom: 24,
      left: 24,
      right: 24
    },
    bodyFontSizePt: 11,
    titleFontSizePt: 20,
    lineSpacingPt: 18,
    firstLineIndentChars: 0,
    fonts: {
      'open-source': {
        title: 'Noto Sans SC',
        heading: 'Noto Sans SC',
        body: 'Noto Sans SC',
        mono: 'JetBrains Mono'
      },
      'system-gb9704': {
        title: '方正小标宋简体',
        heading: '黑体',
        body: '仿宋_GB2312',
        mono: 'Consolas'
      }
    }
  }
}

export type ExportInlineRun =
  | { kind: 'text'; text: string }
  | { kind: 'bold'; text: string }
  | { kind: 'italic'; text: string }
  | { kind: 'strike'; text: string }
  | { kind: 'code'; text: string }

export type ExportTextAlign = 'left' | 'center' | 'right' | 'justify'

export type ExportBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; runs: ExportInlineRun[]; raw: string; align?: ExportTextAlign }
  | { type: 'paragraph'; runs: ExportInlineRun[]; raw: string; align?: ExportTextAlign }
  | { type: 'list'; ordered: boolean; items: ExportInlineRun[][] }
  | { type: 'blockquote'; runs: ExportInlineRun[]; raw: string }
  | { type: 'code'; language: string; code: string }
  | {
      type: 'table'
      headers: ExportInlineRun[][]
      rows: ExportInlineRun[][][]
      alignments?: Array<'left' | 'center' | 'right' | null>
    }
  | { type: 'image'; alt: string; src: string; align?: ExportTextAlign }
  | { type: 'hr' }

const INLINE_TOKEN_RE = /(\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|`[^`]+`|\*[^*]+\*|_[^_]+_)/g

function parseInlineRuns(text: string): ExportInlineRun[] {
  const runs: ExportInlineRun[] = []
  if (!text) return runs

  let lastIndex = 0
  INLINE_TOKEN_RE.lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = INLINE_TOKEN_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      runs.push({ kind: 'text', text: text.slice(lastIndex, match.index) })
    }
    const token = match[0]
    if ((token.startsWith('**') && token.endsWith('**')) || (token.startsWith('__') && token.endsWith('__'))) {
      runs.push({ kind: 'bold', text: token.slice(2, -2) })
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      runs.push({ kind: 'strike', text: token.slice(2, -2) })
    } else if (token.startsWith('`') && token.endsWith('`')) {
      runs.push({ kind: 'code', text: token.slice(1, -1) })
    } else if ((token.startsWith('*') && token.endsWith('*')) || (token.startsWith('_') && token.endsWith('_'))) {
      runs.push({ kind: 'italic', text: token.slice(1, -1) })
    } else {
      runs.push({ kind: 'text', text: token })
    }
    lastIndex = match.index + token.length
  }

  if (lastIndex < text.length) {
    runs.push({ kind: 'text', text: text.slice(lastIndex) })
  }

  return runs
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  return trimmed.split('|').map((cell) => cell.trim())
}

function parseTableColumnAlignments(separatorLine: string): Array<'left' | 'center' | 'right' | null> {
  return splitTableRow(separatorLine).map((cell) => {
    const trimmed = cell.trim()
    if (trimmed.startsWith(':') && trimmed.endsWith(':')) return 'center'
    if (trimmed.endsWith(':')) return 'right'
    if (trimmed.startsWith(':')) return 'left'
    return null
  })
}

function parseAlignAttr(attrStr: string): ExportTextAlign | null {
  const alignMatch = /\balign\s*=\s*["'](left|center|right|justify)["']/i.exec(attrStr)
  if (alignMatch && alignMatch[1]) {
    return alignMatch[1].toLowerCase() as ExportTextAlign
  }
  const styleMatch = /\bstyle\s*=\s*["'][^"']*text-align\s*:\s*(left|center|right|justify)[^"']*["']/i.exec(
    attrStr
  )
  if (styleMatch && styleMatch[1]) {
    return styleMatch[1].toLowerCase() as ExportTextAlign
  }
  return null
}

function attachAlignToBlocks(blocks: ExportBlock[], align: ExportTextAlign): ExportBlock[] {
  return blocks.map((block) => {
    if (block.type === 'heading' || block.type === 'paragraph' || block.type === 'image') {
      return { ...block, align }
    }
    return block
  })
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim()
  return /^\|?[\s:-]+\|[\s|:-]*$/.test(trimmed) && trimmed.includes('-')
}

/**
 * Parses Markdown into structured blocks for DOCX/PDF exporters.
 * Supports headings (1-4), paragraphs with inline bold/italic/strike/code,
 * ordered/unordered lists, blockquotes, fenced code blocks, tables, images, and hr.
 */
export function parseMarkdownBlocksForExport(markdown: string): ExportBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const blocks: ExportBlock[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i] ?? ''
    const trimmed = line.trim()

    if (!trimmed) {
      i++
      continue
    }

    // Fenced code block
    const fenceMatch = /^```(\w*)/.exec(trimmed)
    if (fenceMatch) {
      const language = fenceMatch[1] ?? ''
      const codeLines: string[] = []
      i++
      while (i < lines.length && !(lines[i] ?? '').trim().startsWith('```')) {
        codeLines.push(lines[i] ?? '')
        i++
      }
      if (i < lines.length) i++ // consume closing fence
      blocks.push({ type: 'code', language, code: codeLines.join('\n') })
      continue
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' })
      i++
      continue
    }

    // Heading 1-4 (h5/h6 clamp to 4)
    const headingMatch = /^(#{1,6})\s+(.+)$/.exec(trimmed)
    if (headingMatch) {
      const hashLen = (headingMatch[1] ?? '#').length
      const level = Math.min(4, Math.max(1, hashLen)) as 1 | 2 | 3 | 4
      const raw = (headingMatch[2] ?? '').trim()
      blocks.push({ type: 'heading', level, runs: parseInlineRuns(raw), raw })
      i++
      continue
    }

    // Standalone image line
    const imageMatch = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(trimmed)
    if (imageMatch) {
      blocks.push({
        type: 'image',
        alt: imageMatch[1] ?? '',
        src: imageMatch[2] ?? ''
      })
      i++
      continue
    }

    // Multi-line <div align="..."> ... </div>
    const openDivMatch = /^<div\s+([^>]+)>$/i.exec(trimmed)
    if (openDivMatch) {
      const divAlign = parseAlignAttr(openDivMatch[1]!)
      if (divAlign) {
        let j = i + 1
        let depth = 1
        while (j < lines.length && depth > 0) {
          const innerTrim = (lines[j] ?? '').trim()
          if (/^<div\b[^>]*>$/i.test(innerTrim)) depth += 1
          else if (/^<\/div>$/i.test(innerTrim)) depth -= 1
          if (depth > 0) j++
        }
        if (depth === 0) {
          const innerMd = lines.slice(i + 1, j).join('\n')
          const innerBlocks = parseMarkdownBlocksForExport(innerMd)
          blocks.push(...attachAlignToBlocks(innerBlocks, divAlign))
          i = j + 1
          continue
        }
      }
    }

    // Single-line <p|h1-h6|div align="...">...</tag>
    const singleAlignMatch = /^<(p|h[1-6]|div)\s+([^>]+)>([\s\S]*)<\/\1>$/i.exec(trimmed)
    if (singleAlignMatch) {
      const tag = singleAlignMatch[1]!.toLowerCase()
      const singleAlign = parseAlignAttr(singleAlignMatch[2]!)
      if (singleAlign) {
        let inner = (singleAlignMatch[3] ?? '').trim()
        if (tag.startsWith('h')) {
          inner = `${'#'.repeat(Number(tag[1]))} ${inner}`
        }
        const innerBlocks = parseMarkdownBlocksForExport(inner)
        blocks.push(...attachAlignToBlocks(innerBlocks, singleAlign))
        i++
        continue
      }
    }

    // Table
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1] ?? '')) {
      const headers = splitTableRow(trimmed).map((cell) => parseInlineRuns(cell))
      const alignments = parseTableColumnAlignments(lines[i + 1] ?? '')
      i += 2
      const rows: ExportInlineRun[][][] = []
      while (i < lines.length) {
        const rowLine = (lines[i] ?? '').trim()
        if (!rowLine || !rowLine.includes('|')) break
        rows.push(splitTableRow(rowLine).map((cell) => parseInlineRuns(cell)))
        i++
      }
      blocks.push({ type: 'table', headers, rows, alignments })
      continue
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = []
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('>')) {
        quoteLines.push((lines[i] ?? '').trim().replace(/^>\s?/, ''))
        i++
      }
      const raw = quoteLines.join('\n')
      blocks.push({ type: 'blockquote', runs: parseInlineRuns(raw), raw })
      continue
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: ExportInlineRun[][] = []
      while (i < lines.length && /^[-*+]\s+/.test((lines[i] ?? '').trim())) {
        const itemText = (lines[i] ?? '').trim().replace(/^[-*+]\s+/, '')
        items.push(parseInlineRuns(itemText))
        i++
      }
      blocks.push({ type: 'list', ordered: false, items })
      continue
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: ExportInlineRun[][] = []
      while (i < lines.length && /^\d+\.\s+/.test((lines[i] ?? '').trim())) {
        const itemText = (lines[i] ?? '').trim().replace(/^\d+\.\s+/, '')
        items.push(parseInlineRuns(itemText))
        i++
      }
      blocks.push({ type: 'list', ordered: true, items })
      continue
    }

    // Paragraph (consume consecutive plain lines)
    const paraLines: string[] = []
    while (i < lines.length) {
      const rawLine = lines[i] ?? ''
      const current = rawLine.trim()
      if (
        !current ||
        current.startsWith('```') ||
        current.startsWith('#') ||
        current.startsWith('>') ||
        /^[-*+]\s+/.test(current) ||
        /^\d+\.\s+/.test(current) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(current) ||
        /^!\[([^\]]*)\]\(([^)]+)\)$/.test(current)
      ) {
        break
      }
      if (current.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1] ?? '')) {
        break
      }
      if (paraLines.length === 0) {
        const leadingIdeographic = /^\u3000+/.exec(rawLine)?.[0] ?? ''
        paraLines.push(leadingIdeographic + current)
      } else {
        paraLines.push(current)
      }
      i++
    }
    const raw = paraLines.join(' ')
    if (raw) {
      blocks.push({ type: 'paragraph', runs: parseInlineRuns(raw), raw })
    }
  }

  return blocks
}
