import { createHash } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import mammoth from 'mammoth'
import { chunkDocumentText, retrieveRelevantChunks } from '@shared/bm25'
import type {
  ReferenceChunk,
  ReferenceDocSummary,
  ReferenceFileKind,
  ReferenceRetrievalResult
} from '@shared/ipc'

const nodeRequire = createRequire(import.meta.url)

const SUPPORTED_EXT_TO_KIND = new Map<string, ReferenceFileKind>([
  ['.docx', 'docx'],
  ['.pdf', 'pdf'],
  ['.txt', 'txt'],
  ['.md', 'md']
])

export interface ParsedReferenceFile {
  path: string
  fileName: string
  kind: ReferenceFileKind
  text: string
  charCount: number
  pageCount?: number
  isLikelyScannedPdf: boolean
  warning?: string
  parseDurationMs: number
}

interface StoredReference {
  summary: ReferenceDocSummary
  chunks: ReferenceChunk[]
}

export interface ReferenceManager {
  addPaths: (filePaths: string[]) => Promise<ReferenceDocSummary[]>
  list: () => ReferenceDocSummary[]
  toggle: (refId: string, enabled: boolean) => ReferenceDocSummary[]
  remove: (refId: string) => ReferenceDocSummary[]
  retrieve: (query: string, budgetChars?: number) => ReferenceRetrievalResult
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now()
}

function countNonWhitespaceChars(text: string): number {
  return text.replace(/\s+/g, '').length
}

function makeRefId(resolvedPath: string): string {
  return createHash('sha1').update(resolvedPath).digest('hex').slice(0, 12)
}

function resolvePdfWorkerUrl(): string | null {
  try {
    const workerPath = nodeRequire.resolve('pdfjs-dist/legacy/build/pdf.worker.min.mjs')
    return pathToFileURL(workerPath).href
  } catch {
    try {
      const workerPath = nodeRequire.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs')
      return pathToFileURL(workerPath).href
    } catch {
      return null
    }
  }
}

async function extractPdfText(
  buffer: Buffer
): Promise<{ text: string; pageCount: number; nonWhitespaceChars: number }> {
  // @ts-expect-error pdf.min.mjs ships without a sibling .d.mts file in pdfjs-dist
  const pdfjs = (await import('pdfjs-dist/legacy/build/pdf.min.mjs')) as typeof import('pdfjs-dist/legacy/build/pdf.mjs')
  const workerUrl = resolvePdfWorkerUrl()
  if (workerUrl && pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  }

  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0
  })

  const pdfDoc = await loadingTask.promise
  try {
    const pageCount = pdfDoc.numPages
    const pageTexts: string[] = []

    for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
      const page = await pdfDoc.getPage(pageNum)
      const content = await page.getTextContent()
      const lineParts: string[] = []
      for (const item of content.items) {
        if ('str' in item && typeof item.str === 'string') {
          lineParts.push(item.str)
          if ('hasEOL' in item && item.hasEOL) {
            lineParts.push('\n')
          } else {
            lineParts.push(' ')
          }
        }
      }
      const pageText = lineParts.join('').replace(/[ \t]+\n/g, '\n').trim()
      if (pageText) {
        pageTexts.push(pageText)
      }
    }

    const fullText = pageTexts.join('\n\n').trim()
    return {
      text: fullText,
      pageCount,
      nonWhitespaceChars: countNonWhitespaceChars(fullText)
    }
  } finally {
    if (typeof loadingTask.destroy === 'function') {
      await loadingTask.destroy()
    }
  }
}

/**
 * Parses a local reference document (.docx, .pdf, .txt, .md) completely offline.
 * Flags scanned image-based PDFs with a clear Chinese warning when extracted text is sparse.
 */
export async function parseReferenceFile(filePath: string): Promise<ParsedReferenceFile> {
  const startedAt = nowMs()
  const resolvedPath = path.resolve(filePath)
  const fileName = path.basename(resolvedPath)
  const ext = path.extname(resolvedPath).toLowerCase()
  const kind = SUPPORTED_EXT_TO_KIND.get(ext)

  if (!kind) {
    throw new Error(`不支持的参考资料格式: ${ext || '(无扩展名)'}（仅支持 .docx / .pdf / .txt / .md）`)
  }

  let text = ''
  let pageCount: number | undefined
  let isLikelyScannedPdf = false
  let warning: string | undefined

  if (kind === 'docx') {
    const buffer = await fs.readFile(resolvedPath)
    const result = await mammoth.extractRawText({ buffer })
    text = (result.value ?? '').trim()
  } else if (kind === 'pdf') {
    const buffer = await fs.readFile(resolvedPath)
    const pdfResult = await extractPdfText(buffer)
    text = pdfResult.text
    pageCount = pdfResult.pageCount
    const extractedChars = pdfResult.nonWhitespaceChars
    if (pageCount > 0 && (extractedChars === 0 || extractedChars / pageCount < 30)) {
      isLikelyScannedPdf = true
      warning = `疑似扫描版图片 PDF，共 ${pageCount} 页仅提取 ${extractedChars} 字，首期不含 OCR，无法直接检索正文`
    }
  } else {
    text = (await fs.readFile(resolvedPath, 'utf8')).trim()
  }

  const parseDurationMs = Math.max(0, Math.round((nowMs() - startedAt) * 100) / 100)
  return {
    path: resolvedPath,
    fileName,
    kind,
    text,
    charCount: text.length,
    ...(pageCount !== undefined ? { pageCount } : {}),
    isLikelyScannedPdf,
    ...(warning ? { warning } : {}),
    parseDurationMs
  }
}

/**
 * Creates an in-memory reference document manager with chunking and BM25 retrieval.
 */
export function createReferenceManager(): ReferenceManager {
  const items = new Map<string, StoredReference>()

  const list = (): ReferenceDocSummary[] => {
    return Array.from(items.values())
      .map((entry) => ({ ...entry.summary }))
      .sort((a, b) => a.addedAtMs - b.addedAtMs)
  }

  const addPaths = async (filePaths: string[]): Promise<ReferenceDocSummary[]> => {
    for (const rawPath of filePaths) {
      if (typeof rawPath !== 'string' || !rawPath.trim()) continue
      const resolvedPath = path.resolve(rawPath)
      const refId = makeRefId(resolvedPath)
      if (items.has(refId)) continue

      const ext = path.extname(resolvedPath).toLowerCase()
      if (!SUPPORTED_EXT_TO_KIND.has(ext)) continue

      try {
        const parsed = await parseReferenceFile(resolvedPath)
        const chunks = chunkDocumentText(refId, parsed.fileName, parsed.text)
        const summary: ReferenceDocSummary = {
          id: refId,
          path: parsed.path,
          fileName: parsed.fileName,
          kind: parsed.kind,
          enabled: !parsed.isLikelyScannedPdf && chunks.length > 0,
          charCount: parsed.charCount,
          chunkCount: chunks.length,
          ...(parsed.pageCount !== undefined ? { pageCount: parsed.pageCount } : {}),
          isLikelyScannedPdf: parsed.isLikelyScannedPdf,
          ...(parsed.warning ? { warning: parsed.warning } : {}),
          parseDurationMs: parsed.parseDurationMs,
          addedAtMs: Date.now()
        }
        items.set(refId, { summary, chunks })
      } catch (err) {
        const kind = SUPPORTED_EXT_TO_KIND.get(ext) ?? 'txt'
        const summary: ReferenceDocSummary = {
          id: refId,
          path: resolvedPath,
          fileName: path.basename(resolvedPath),
          kind,
          enabled: false,
          charCount: 0,
          chunkCount: 0,
          isLikelyScannedPdf: false,
          warning: `解析失败: ${err instanceof Error ? err.message : String(err)}`,
          parseDurationMs: 0,
          addedAtMs: Date.now()
        }
        items.set(refId, { summary, chunks: [] })
      }
    }

    return list()
  }

  const toggle = (refId: string, enabled: boolean): ReferenceDocSummary[] => {
    const entry = items.get(refId)
    if (entry) {
      entry.summary.enabled = enabled
    }
    return list()
  }

  const remove = (refId: string): ReferenceDocSummary[] => {
    items.delete(refId)
    return list()
  }

  const retrieve = (query: string, budgetChars = 6000): ReferenceRetrievalResult => {
    const enabledChunks: ReferenceChunk[] = []
    for (const entry of items.values()) {
      if (entry.summary.enabled) {
        enabledChunks.push(...entry.chunks)
      }
    }
    return retrieveRelevantChunks(enabledChunks, query, { budgetChars })
  }

  return {
    addPaths,
    list,
    toggle,
    remove,
    retrieve
  }
}
