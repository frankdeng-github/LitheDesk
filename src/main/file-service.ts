import { createHash, randomBytes } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'

import type { DraftRecord } from '@shared/ipc'

export type { DraftRecord }

export interface ImportedImageResult {
  relativePath: string
  absolutePath: string
}

const IMAGE_EXT_ALLOWLIST = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.svg',
  '.bmp',
  '.avif'
])

/**
 * Atomically write text content to `filePath` by writing to a sibling temp file
 * and renaming it into place. Returns elapsed duration in milliseconds.
 */
export async function writeFileAtomic(filePath: string, content: string): Promise<number> {
  const start = performance.now()
  const resolved = path.resolve(filePath)
  const dir = path.dirname(resolved)
  await fs.mkdir(dir, { recursive: true })

  const rand = randomBytes(6).toString('hex')
  const tmpPath = path.join(dir, `.lithedesk-tmp-${process.pid}-${rand}`)

  try {
    await fs.writeFile(tmpPath, content, 'utf8')
    await fs.rename(tmpPath, resolved)
  } catch (err) {
    try {
      await fs.unlink(tmpPath)
    } catch {
      // Ignore cleanup errors if the temp file was never created or already moved.
    }
    throw err
  }

  return Math.max(0, performance.now() - start)
}

function draftFilePath(draftsDir: string, draftKey: string): string {
  const hash = createHash('sha256').update(draftKey).digest('hex').slice(0, 24)
  return path.join(path.resolve(draftsDir), `${hash}.json`)
}

export async function saveDraft(
  draftsDir: string,
  draftKey: string,
  content: string,
  title?: string
): Promise<void> {
  const target = draftFilePath(draftsDir, draftKey)
  const payload: DraftRecord = {
    content,
    savedAtMs: Date.now()
  }
  if (typeof title === 'string' && title.trim().length > 0) {
    payload.title = title.trim()
  }
  await writeFileAtomic(target, JSON.stringify(payload))
}

export async function loadDraft(
  draftsDir: string,
  draftKey: string
): Promise<DraftRecord | null> {
  const target = draftFilePath(draftsDir, draftKey)
  try {
    const raw = await fs.readFile(target, 'utf8')
    const parsed = JSON.parse(raw) as Partial<DraftRecord>
    if (typeof parsed.content === 'string' && typeof parsed.savedAtMs === 'number') {
      const record: DraftRecord = { content: parsed.content, savedAtMs: parsed.savedAtMs }
      if (typeof parsed.title === 'string') {
        record.title = parsed.title
      }
      return record
    }
    return null
  } catch {
    return null
  }
}

export async function clearDraft(draftsDir: string, draftKey: string): Promise<void> {
  const target = draftFilePath(draftsDir, draftKey)
  try {
    await fs.unlink(target)
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code
    if (code !== 'ENOENT') {
      throw err
    }
  }
}

export function sanitizeSlug(input: string, fallback = 'untitled'): string {
  const stripped = input
    .trim()
    // Keep CJK characters, ASCII letters, digits, hyphen, underscore.
    .replace(/[^\p{Script=Han}a-zA-Z0-9_-]+/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
  return stripped.length > 0 ? stripped : fallback
}

function normalizeImageExtension(originalFileName: string): string {
  const ext = path.extname(originalFileName).toLowerCase()
  if (IMAGE_EXT_ALLOWLIST.has(ext)) {
    return ext
  }
  return '.png'
}

/**
 * Import an image asset from a local path or raw bytes into
 * `<docDir>/assets/<doc-slug>/<timestamp>-<safeName>.<ext>`
 * and return a POSIX relative path (never an absolute path).
 */
export async function importImageAsset(
  docFilePath: string,
  source: string | Uint8Array | Buffer,
  originalFileName: string
): Promise<ImportedImageResult> {
  const resolvedDoc = path.resolve(docFilePath)
  const docDir = path.dirname(resolvedDoc)
  const docBaseName = path.basename(resolvedDoc, path.extname(resolvedDoc))
  const docSlug = sanitizeSlug(docBaseName, 'document')

  const ext = normalizeImageExtension(originalFileName)
  const baseName = path.basename(originalFileName, path.extname(originalFileName))
  const safeName = sanitizeSlug(baseName, 'image')
  const fileName = `${Date.now()}-${safeName}${ext}`

  const targetDir = path.join(docDir, 'assets', docSlug)
  await fs.mkdir(targetDir, { recursive: true })

  const absolutePath = path.join(targetDir, fileName)
  if (typeof source === 'string') {
    await fs.copyFile(path.resolve(source), absolutePath)
  } else {
    const buffer = Buffer.isBuffer(source) ? source : Buffer.from(source)
    await fs.writeFile(absolutePath, buffer)
  }

  const relativePath = path.posix.join('assets', docSlug, fileName)
  return { relativePath, absolutePath }
}
