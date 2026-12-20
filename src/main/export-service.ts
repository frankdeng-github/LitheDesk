import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  ImageRun,
  LineRuleType,
  Packer,
  PageNumber,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType
} from 'docx'
import type { ExportOptions, ExportResult } from '@shared/ipc'
import {
  EXPORT_TEMPLATES,
  parseMarkdownBlocksForExport,
  type ExportInlineRun,
  type ExportTemplateSpec,
  type ExportTextAlign
} from '@shared/export-templates'
import { loadBundledOflFontCss } from './font-service'

const SAFE_IMAGE_MIME_BY_EXT = new Map<string, string>([
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.gif', 'image/gif'],
  ['.webp', 'image/webp'],
  ['.bmp', 'image/bmp']
])

const DOCX_IMAGE_TYPE_BY_EXT = new Map<string, 'png' | 'jpg' | 'gif' | 'bmp'>([
  ['.png', 'png'],
  ['.jpg', 'jpg'],
  ['.jpeg', 'jpg'],
  ['.gif', 'gif'],
  ['.bmp', 'bmp']
])

export type SafeExportImageResolution =
  | { ok: true; filePath: string; mimeType: string; ext: string }
  | { ok: false; reason: string }

function mmToTwip(mm: number): number {
  return Math.round(mm * 56.6929133858)
}

function ptToHalfPt(pt: number): number {
  return Math.round(pt * 2)
}

function ptToTwip(pt: number): number {
  return Math.round(pt * 20)
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now()
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Validates and resolves a local image reference for export against baseDir.
 * Blocks `../` traversal, remote URLs, and disallowed extensions.
 */
export function resolveSafeExportImage(
  src: string,
  baseDir: string | null
): SafeExportImageResolution {
  if (typeof src !== 'string' || !src.trim()) {
    return { ok: false, reason: 'Empty image source' }
  }

  const trimmed = src.trim()
  if (/^(https?:|data:|javascript:|vbscript:)/i.test(trimmed)) {
    return { ok: false, reason: 'Remote or inline script image URLs are not allowed' }
  }

  let rawPath = trimmed.replace(/^lithe-asset:\/\/local/i, '').replace(/^lithe-asset:\/\//i, '')
  rawPath = rawPath.replace(/^file:\/\//i, '')
  try {
    rawPath = decodeURIComponent(rawPath)
  } catch {
    return { ok: false, reason: 'Malformed image path encoding' }
  }

  const clean = rawPath.split('?')[0]?.split('#')[0] ?? ''
  if (!clean || clean.includes('\0')) {
    return { ok: false, reason: 'Invalid image path characters' }
  }

  const normalizedSlashes = clean.replace(/\\/g, '/')
  if (normalizedSlashes.split('/').some((seg) => seg === '..')) {
    return { ok: false, reason: 'Path traversal is not allowed' }
  }

  if (!baseDir) {
    return { ok: false, reason: 'No document base directory for local image resolution' }
  }

  const resolvedBase = path.resolve(baseDir)
  const resolvedPath = path.isAbsolute(clean)
    ? path.resolve(clean)
    : path.resolve(resolvedBase, clean)

  const rel = path.relative(resolvedBase, resolvedPath)
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    return { ok: false, reason: 'Image path is outside document directory' }
  }

  const ext = path.extname(resolvedPath).toLowerCase()
  const mimeType = SAFE_IMAGE_MIME_BY_EXT.get(ext)
  if (!mimeType) {
    return { ok: false, reason: `Unsupported image extension: ${ext || '(none)'}` }
  }

  return { ok: true, filePath: resolvedPath, mimeType, ext }
}

async function writeBufferAtomic(targetPath: string, data: Buffer): Promise<void> {
  const resolved = path.resolve(targetPath)
  await fs.mkdir(path.dirname(resolved), { recursive: true })
  const tmpPath = path.join(os.tmpdir(), `lithedesk-export-${randomUUID()}.tmp`)
  try {
    await fs.writeFile(tmpPath, data)
    try {
      await fs.rename(tmpPath, resolved)
    } catch {
      // Cross-device fallback (EXDEV when os.tmpdir() is on another mount)
      await fs.copyFile(tmpPath, resolved)
      await fs.unlink(tmpPath).catch(() => {})
    }
  } catch (err) {
    await fs.unlink(tmpPath).catch(() => {})
    throw err
  }
}

/**
 * Strips leading ideographic spaces (\u3000) from the first text run of a paragraph
 * so templates with first-line indentation do not double-indent.
 */
export function stripLeadingIdeographicSpaces(runs: ExportInlineRun[]): ExportInlineRun[] {
  if (runs.length === 0) return runs
  const first = runs[0]
  if (!first || first.kind !== 'text' || !first.text.startsWith('\u3000')) {
    return runs
  }
  const stripped = first.text.replace(/^\u3000+/, '')
  if (stripped.length === 0) {
    return runs.slice(1)
  }
  return [{ ...first, text: stripped }, ...runs.slice(1)]
}

function renderInlineRunsHtml(runs: ExportInlineRun[]): string {
  return runs
    .map((run) => {
      const safe = escapeHtml(run.text)
      switch (run.kind) {
        case 'bold':
          return `<strong>${safe}</strong>`
        case 'italic':
          return `<em>${safe}</em>`
        case 'strike':
          return `<del>${safe}</del>`
        case 'code':
          return `<code>${safe}</code>`
        default:
          return safe
      }
    })
    .join('')
}

function buildFontStack(primary: string, fallback: string): string {
  return `"${primary}", "${fallback}", serif`
}

/**
 * Generates self-contained offline print HTML for PDF export or preview.
 * Uses `@page { size: A4; ... }`, GB/T 9704 typography, and embeds safe local images as base64 data URIs.
 */
export async function renderExportHtml(
  markdown: string,
  options: ExportOptions,
  bundledFontCss = ''
): Promise<string> {
  const template: ExportTemplateSpec = EXPORT_TEMPLATES[options.templateId]
  const fontSet = template.fonts[options.fontMode]
  const baseDir = options.documentPath ? path.dirname(path.resolve(options.documentPath)) : null
  const blocks = parseMarkdownBlocksForExport(markdown)

  const bodyParts: string[] = []
  if (options.title && options.title.trim()) {
    bodyParts.push(`<h1 class="doc-title">${escapeHtml(options.title.trim())}</h1>`)
  }

  for (const block of blocks) {
    switch (block.type) {
      case 'heading': {
        const tag = `h${block.level}`
        const alignStyle = block.align ? ` style="text-align: ${block.align}"` : ''
        bodyParts.push(`<${tag}${alignStyle}>${renderInlineRunsHtml(block.runs)}</${tag}>`)
        break
      }
      case 'paragraph': {
        const stripIndent =
          template.firstLineIndentChars > 0 || block.align === 'center' || block.align === 'right'
        const runs = stripIndent ? stripLeadingIdeographicSpaces(block.runs) : block.runs
        const noIndent = block.align === 'center' || block.align === 'right' ? ' text-indent: 0;' : ''
        const alignStyle = block.align ? ` style="text-align: ${block.align};${noIndent}"` : ''
        bodyParts.push(`<p class="body-p"${alignStyle}>${renderInlineRunsHtml(runs)}</p>`)
        break
      }
      case 'list': {
        const tag = block.ordered ? 'ol' : 'ul'
        const itemsHtml = block.items
          .map((item) => `<li>${renderInlineRunsHtml(item)}</li>`)
          .join('\n')
        bodyParts.push(`<${tag}>${itemsHtml}</${tag}>`)
        break
      }
      case 'blockquote': {
        bodyParts.push(`<blockquote>${renderInlineRunsHtml(block.runs).replace(/\n/g, '<br/>')}</blockquote>`)
        break
      }
      case 'code': {
        bodyParts.push(`<pre><code>${escapeHtml(block.code)}</code></pre>`)
        break
      }
      case 'table': {
        const headHtml = block.headers
          .map((cell, colIdx) => {
            const colAlign = block.alignments?.[colIdx]
            const alignStyle = colAlign ? ` style="text-align: ${colAlign}"` : ''
            return `<th${alignStyle}>${renderInlineRunsHtml(cell)}</th>`
          })
          .join('')
        const rowsHtml = block.rows
          .map(
            (row) =>
              `<tr>${row
                .map((cell, colIdx) => {
                  const colAlign = block.alignments?.[colIdx]
                  const alignStyle = colAlign ? ` style="text-align: ${colAlign}"` : ''
                  return `<td${alignStyle}>${renderInlineRunsHtml(cell)}</td>`
                })
                .join('')}</tr>`
          )
          .join('\n')
        bodyParts.push(`<table><thead><tr>${headHtml}</tr></thead><tbody>${rowsHtml}</tbody></table>`)
        break
      }
      case 'image': {
        const resolved = resolveSafeExportImage(block.src, baseDir)
        if (resolved.ok) {
          try {
            const imgData = await fs.readFile(resolved.filePath)
            const dataUri = `data:${resolved.mimeType};base64,${imgData.toString('base64')}`
            const alignStyle = block.align ? ` style="text-align: ${block.align}"` : ''
            bodyParts.push(
              `<figure${alignStyle}><img src="${dataUri}" alt="${escapeHtml(block.alt)}" /></figure>`
            )
          } catch {
            bodyParts.push(`<p class="img-missing">[图片未找到: ${escapeHtml(block.alt || block.src)}]</p>`)
          }
        }
        break
      }
      case 'hr': {
        bodyParts.push('<hr />')
        break
      }
    }
  }

  const { top, bottom, left, right } = template.marginsMm
  const titleFont = buildFontStack(fontSet.title, 'Noto Serif SC')
  const headingFont = buildFontStack(fontSet.heading, 'Noto Sans SC')
  const bodyFont = buildFontStack(fontSet.body, 'Noto Serif SC')
  const monoFont = `"${fontSet.mono}", ui-monospace, monospace`
  const indentRule =
    template.firstLineIndentChars > 0 ? `text-indent: ${template.firstLineIndentChars}em;` : ''

  const footerCss = options.includePageNumbers
    ? `@bottom-center { content: "— " counter(page) " —"; font-size: 10.5pt; font-family: ${bodyFont}; color: #333; }`
    : ''

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(options.title ?? 'LitheDesk Document')}</title>
<style>
${bundledFontCss}
@page {
  size: A4;
  margin: ${top}mm ${right}mm ${bottom}mm ${left}mm;
  ${footerCss}
}
* { box-sizing: border-box; }
body {
  margin: 0;
  padding: 0;
  color: #111;
  background: #fff;
  font-family: ${bodyFont};
  font-size: ${template.bodyFontSizePt}pt;
  line-height: ${template.lineSpacingPt}pt;
  word-break: break-word;
}
.doc-title, h1 {
  font-family: ${titleFont};
  font-size: ${template.titleFontSizePt}pt;
  line-height: 1.35;
  text-align: center;
  margin: 0 0 18pt;
  font-weight: 700;
}
h2, h3, h4 {
  font-family: ${headingFont};
  line-height: 1.4;
  margin: 14pt 0 6pt;
  font-weight: 700;
}
h2 { font-size: ${Math.max(template.bodyFontSizePt + 1, 14)}pt; }
h3 { font-size: ${template.bodyFontSizePt}pt; }
h4 { font-size: ${template.bodyFontSizePt}pt; }
p.body-p {
  margin: 0 0 4pt;
  ${indentRule}
  text-align: justify;
}
ul, ol {
  margin: 4pt 0 8pt;
  padding-left: 2em;
}
li { margin-bottom: 2pt; }
blockquote {
  margin: 8pt 0;
  padding: 4pt 12pt;
  border-left: 3pt solid #666;
  color: #333;
}
pre {
  margin: 8pt 0;
  padding: 8pt 10pt;
  background: #f5f5f5;
  border: 0.5pt solid #ddd;
  font-family: ${monoFont};
  font-size: 9.5pt;
  line-height: 1.45;
  white-space: pre-wrap;
}
code {
  font-family: ${monoFont};
  font-size: 0.9em;
  background: #f2f2f2;
  padding: 0 2pt;
}
pre code { background: transparent; padding: 0; }
table {
  width: 100%;
  border-collapse: collapse;
  margin: 10pt 0;
  font-size: ${Math.max(template.bodyFontSizePt - 2, 10)}pt;
  line-height: 1.4;
}
th, td {
  border: 0.75pt solid #333;
  padding: 5pt 8pt;
  text-align: left;
}
th { background: #f3f4f6; font-weight: 700; }
figure {
  margin: 10pt 0;
  text-align: center;
}
figure img {
  max-width: 100%;
  height: auto;
}
hr {
  border: none;
  border-top: 0.75pt solid #999;
  margin: 14pt 0;
}
</style>
</head>
<body>
${bodyParts.join('\n')}
</body>
</html>`
}

function toDocxAlignment(align: ExportTextAlign) {
  switch (align) {
    case 'center':
      return AlignmentType.CENTER
    case 'right':
      return AlignmentType.RIGHT
    case 'justify':
      return AlignmentType.BOTH
    default:
      return AlignmentType.LEFT
  }
}

function toDocxTextRuns(
  runs: ExportInlineRun[],
  fontFamily: string,
  sizePt: number,
  monoFont: string,
  boldOverride = false
): TextRun[] {
  return runs.map((run) => {
    const isCode = run.kind === 'code'
    const chosenFont = isCode ? monoFont : fontFamily
    return new TextRun({
      text: run.text,
      bold: boldOverride || run.kind === 'bold',
      italics: run.kind === 'italic',
      strike: run.kind === 'strike',
      size: ptToHalfPt(isCode ? Math.max(9, sizePt - 2) : sizePt),
      font: {
        ascii: chosenFont,
        hAnsi: chosenFont,
        eastAsia: chosenFont
      }
    })
  })
}

/**
 * Exports Markdown to a standards-compliant .docx file with explicit East Asian font bindings,
 * exact millimeter margins, GB/T 9704 line spacing/indent, bordered tables, and optional page numbers.
 */
export async function exportToDocx(
  markdown: string,
  options: ExportOptions,
  outputPath: string
): Promise<ExportResult> {
  const startedAt = nowMs()
  try {
    const template = EXPORT_TEMPLATES[options.templateId]
    const fontSet = template.fonts[options.fontMode]
    const baseDir = options.documentPath ? path.dirname(path.resolve(options.documentPath)) : null
    const blocks = parseMarkdownBlocksForExport(markdown)

    const children: Array<Paragraph | Table> = []
    const spacingConfig = {
      line: ptToTwip(template.lineSpacingPt),
      lineRule: LineRuleType.EXACT
    }
    const firstLineIndentTwip =
      template.firstLineIndentChars > 0
        ? ptToTwip(template.bodyFontSizePt * template.firstLineIndentChars)
        : 0

    if (options.title && options.title.trim()) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: ptToTwip(14), line: ptToTwip(template.titleFontSizePt * 1.3), lineRule: LineRuleType.AUTO },
          children: [
            new TextRun({
              text: options.title.trim(),
              bold: true,
              size: ptToHalfPt(template.titleFontSizePt),
              font: {
                ascii: fontSet.title,
                hAnsi: fontSet.title,
                eastAsia: fontSet.title
              }
            })
          ]
        })
      )
    }

    for (const block of blocks) {
      switch (block.type) {
        case 'heading': {
          const isH1 = block.level === 1
          const sizePt = isH1
            ? template.titleFontSizePt
            : block.level === 2
              ? Math.max(template.bodyFontSizePt + 1, 14)
              : template.bodyFontSizePt
          const family = isH1 ? fontSet.title : fontSet.heading
          const headingLevel =
            block.level === 1
              ? HeadingLevel.HEADING_1
              : block.level === 2
                ? HeadingLevel.HEADING_2
                : block.level === 3
                  ? HeadingLevel.HEADING_3
                  : HeadingLevel.HEADING_4
          children.push(
            new Paragraph({
              heading: headingLevel,
              alignment: block.align
                ? toDocxAlignment(block.align)
                : isH1
                  ? AlignmentType.CENTER
                  : AlignmentType.LEFT,
              spacing: { before: ptToTwip(10), after: ptToTwip(6) },
              children: toDocxTextRuns(block.runs, family, sizePt, fontSet.mono, true)
            })
          )
          break
        }
        case 'paragraph': {
          const isCenteredOrRight = block.align === 'center' || block.align === 'right'
          const runs =
            template.firstLineIndentChars > 0 || isCenteredOrRight
              ? stripLeadingIdeographicSpaces(block.runs)
              : block.runs
          children.push(
            new Paragraph({
              alignment: block.align ? toDocxAlignment(block.align) : undefined,
              spacing: { ...spacingConfig, after: ptToTwip(2) },
              indent:
                !isCenteredOrRight && firstLineIndentTwip > 0
                  ? { firstLine: firstLineIndentTwip }
                  : undefined,
              children: toDocxTextRuns(runs, fontSet.body, template.bodyFontSizePt, fontSet.mono)
            })
          )
          break
        }
        case 'list': {
          block.items.forEach((item, idx) => {
            const prefix = block.ordered ? `${idx + 1}. ` : '• '
            children.push(
              new Paragraph({
                spacing: { ...spacingConfig, after: ptToTwip(2) },
                indent: { left: ptToTwip(template.bodyFontSizePt * 1.5) },
                children: [
                  new TextRun({
                    text: prefix,
                    size: ptToHalfPt(template.bodyFontSizePt),
                    font: { ascii: fontSet.body, hAnsi: fontSet.body, eastAsia: fontSet.body }
                  }),
                  ...toDocxTextRuns(item, fontSet.body, template.bodyFontSizePt, fontSet.mono)
                ]
              })
            )
          })
          break
        }
        case 'blockquote': {
          children.push(
            new Paragraph({
              spacing: { ...spacingConfig, before: ptToTwip(4), after: ptToTwip(4) },
              indent: { left: ptToTwip(16) },
              border: {
                left: { style: BorderStyle.SINGLE, size: 12, color: '666666', space: 8 }
              },
              children: toDocxTextRuns(block.runs, fontSet.body, template.bodyFontSizePt, fontSet.mono)
            })
          )
          break
        }
        case 'code': {
          for (const line of block.code.split('\n')) {
            children.push(
              new Paragraph({
                spacing: { after: 0, line: ptToTwip(14), lineRule: LineRuleType.AUTO },
                shading: { fill: 'F5F5F5' },
                children: [
                  new TextRun({
                    text: line || ' ',
                    size: ptToHalfPt(9.5),
                    font: { ascii: fontSet.mono, hAnsi: fontSet.mono, eastAsia: fontSet.body }
                  })
                ]
              })
            )
          }
          break
        }
        case 'table': {
          const tableSizePt = Math.max(10, template.bodyFontSizePt - 2)
          const cellBorders = {
            top: { style: BorderStyle.SINGLE, size: 4, color: '333333' },
            bottom: { style: BorderStyle.SINGLE, size: 4, color: '333333' },
            left: { style: BorderStyle.SINGLE, size: 4, color: '333333' },
            right: { style: BorderStyle.SINGLE, size: 4, color: '333333' }
          }
          const headerRow = new TableRow({
            children: block.headers.map((cell, colIdx) => {
              const colAlign = block.alignments?.[colIdx]
              return new TableCell({
                borders: cellBorders,
                shading: { fill: 'F3F4F6' },
                children: [
                  new Paragraph({
                    alignment: colAlign ? toDocxAlignment(colAlign) : undefined,
                    children: toDocxTextRuns(cell, fontSet.heading, tableSizePt, fontSet.mono, true)
                  })
                ]
              })
            })
          })
          const dataRows = block.rows.map(
            (row) =>
              new TableRow({
                children: row.map((cell, colIdx) => {
                  const colAlign = block.alignments?.[colIdx]
                  return new TableCell({
                    borders: cellBorders,
                    children: [
                      new Paragraph({
                        alignment: colAlign ? toDocxAlignment(colAlign) : undefined,
                        children: toDocxTextRuns(cell, fontSet.body, tableSizePt, fontSet.mono)
                      })
                    ]
                  })
                })
              })
          )
          children.push(
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: [headerRow, ...dataRows]
            })
          )
          break
        }
        case 'image': {
          const resolved = resolveSafeExportImage(block.src, baseDir)
          const imgType = resolved.ok ? DOCX_IMAGE_TYPE_BY_EXT.get(resolved.ext) : undefined
          if (resolved.ok && imgType) {
            try {
              const imgData = await fs.readFile(resolved.filePath)
              children.push(
                new Paragraph({
                  alignment: block.align ? toDocxAlignment(block.align) : AlignmentType.CENTER,
                  spacing: { before: ptToTwip(6), after: ptToTwip(6) },
                  children: [
                    new ImageRun({
                      type: imgType,
                      data: imgData,
                      transformation: { width: 420, height: 280 }
                    })
                  ]
                })
              )
            } catch {
              // Skip unreadable image file
            }
          }
          break
        }
        case 'hr': {
          children.push(
            new Paragraph({
              border: {
                bottom: { style: BorderStyle.SINGLE, size: 6, color: '999999', space: 4 }
              },
              spacing: { before: ptToTwip(6), after: ptToTwip(6) },
              children: []
            })
          )
          break
        }
      }
    }

    const doc = new Document({
      sections: [
        {
          properties: {
            page: {
              size: {
                width: mmToTwip(template.pageWidthMm),
                height: mmToTwip(template.pageHeightMm)
              },
              margin: {
                top: mmToTwip(template.marginsMm.top),
                bottom: mmToTwip(template.marginsMm.bottom),
                left: mmToTwip(template.marginsMm.left),
                right: mmToTwip(template.marginsMm.right)
              }
            }
          },
          footers: options.includePageNumbers
            ? {
                default: new Footer({
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [
                        new TextRun({ text: '— ', size: ptToHalfPt(10.5) }),
                        new TextRun({
                          children: [PageNumber.CURRENT],
                          size: ptToHalfPt(10.5)
                        }),
                        new TextRun({ text: ' —', size: ptToHalfPt(10.5) })
                      ]
                    })
                  ]
                })
              }
            : undefined,
          children: children.length > 0 ? children : [new Paragraph({ children: [] })]
        }
      ]
    })

    const buffer = await Packer.toBuffer(doc)
    await writeBufferAtomic(outputPath, buffer)
    const durationMs = Math.max(0, Math.round((nowMs() - startedAt) * 100) / 100)

    return {
      ok: true,
      outputPath: path.resolve(outputPath),
      format: 'docx',
      durationMs,
      bytes: buffer.byteLength
    }
  } catch (err) {
    return {
      ok: false,
      format: 'docx',
      durationMs: Math.max(0, Math.round((nowMs() - startedAt) * 100) / 100),
      error: err instanceof Error ? err.message : String(err)
    }
  }
}

/**
 * Exports Markdown to PDF using a hidden, sandboxed offscreen BrowserWindow and printToPDF.
 */
export async function exportToPdf(
  markdown: string,
  options: ExportOptions,
  outputPath: string,
  bundledFontsDir?: string
): Promise<ExportResult> {
  const startedAt = nowMs()
  let printWin: Electron.BrowserWindow | null = null
  try {
    const { BrowserWindow } = await import('electron')
    const bundledFontCss = bundledFontsDir ? await loadBundledOflFontCss(bundledFontsDir) : ''
    const html = await renderExportHtml(markdown, options, bundledFontCss)

    printWin = new BrowserWindow({
      show: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true
      }
    })

    const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`
    await printWin.loadURL(dataUrl)

    const pdfBuffer = await printWin.webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      preferCSSPageSize: true
    })

    await writeBufferAtomic(outputPath, pdfBuffer)
    const durationMs = Math.max(0, Math.round((nowMs() - startedAt) * 100) / 100)

    return {
      ok: true,
      outputPath: path.resolve(outputPath),
      format: 'pdf',
      durationMs,
      bytes: pdfBuffer.byteLength
    }
  } catch (err) {
    return {
      ok: false,
      format: 'pdf',
      durationMs: Math.max(0, Math.round((nowMs() - startedAt) * 100) / 100),
      error: err instanceof Error ? err.message : String(err)
    }
  } finally {
    if (printWin && !printWin.isDestroyed()) {
      printWin.destroy()
    }
  }
}
