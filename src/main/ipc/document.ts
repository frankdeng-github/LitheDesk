import { promises as fs } from 'node:fs'
import path from 'node:path'
import { ipcMain } from 'electron'
import {
  DOCUMENT_IPC_CHANNELS,
  type DocumentPayload,
  type SaveResult
} from '@shared/contracts/document'
import {
  importDocxForPreview,
  materializeDocxToMarkdown,
  resolveUniqueSiblingMarkdownPath
} from '../docx-import-service'
import {
  clearDraft,
  importImageAsset,
  loadDraft,
  saveDraft,
  writeFileAtomic
} from '../file-service'
import type { IpcHandlersContext } from '../ipc-handlers'
import { recordRecentFile } from '../metadata-store'
import {
  openImageFileDialog,
  openMarkdownFileDialog,
  saveMarkdownFileDialog
} from '../workspace-service'
import { addAssetRoot, syncWorkspaceLastOpenedFile } from './shared-helpers'

type DocumentIpcContext = Pick<
  IpcHandlersContext,
  | 'userDataDir'
  | 'draftsDir'
  | 'docxPreviewCacheDir'
  | 'getMainWindow'
  | 'allowedAssetRoots'
  | 'metrics'
>

function normalizeDraftKey(filePath: string): string {
  return filePath === '__untitled__' ? '__untitled__' : path.resolve(filePath)
}

async function readDocumentWithDraft(
  filePath: string,
  draftsDir: string,
  docxPreviewCacheDir: string
): Promise<DocumentPayload> {
  const resolved = path.resolve(filePath)
  if (path.extname(resolved).toLowerCase() === '.docx') {
    const [stat, preview, sibling] = await Promise.all([
      fs.stat(resolved),
      importDocxForPreview(resolved, docxPreviewCacheDir),
      resolveUniqueSiblingMarkdownPath(resolved)
    ])
    return {
      path: resolved,
      name: path.basename(resolved),
      content: preview.markdown,
      mtimeMs: stat.mtimeMs,
      hasDraft: false,
      sourceKind: 'docx',
      sourceDocxPath: resolved,
      existingSiblingMarkdownPath: sibling.existingSiblingMarkdownPath,
      suggestedMarkdownPath: sibling.suggestedMarkdownPath
    }
  }
  const [content, stat, draft] = await Promise.all([
    fs.readFile(resolved, 'utf8'),
    fs.stat(resolved),
    loadDraft(draftsDir, resolved)
  ])

  const hasDraft = Boolean(draft && draft.content !== content)
  return {
    path: resolved,
    name: path.basename(resolved),
    content,
    mtimeMs: stat.mtimeMs,
    hasDraft,
    draftContent: hasDraft && draft ? draft.content : undefined,
    draftSavedAtMs: hasDraft && draft ? draft.savedAtMs : undefined,
    sourceKind: 'markdown'
  }
}

export function registerDocumentIpcHandlers(ctx: DocumentIpcContext): void {
  const {
    userDataDir,
    draftsDir,
    docxPreviewCacheDir,
    getMainWindow,
    allowedAssetRoots,
    metrics
  } = ctx

  ipcMain.handle(DOCUMENT_IPC_CHANNELS.OPEN_SINGLE_FILE, async () => {
    const filePath = await openMarkdownFileDialog(getMainWindow())
    if (!filePath) return null
    addAssetRoot(allowedAssetRoots, path.dirname(filePath))
    await recordRecentFile(userDataDir, filePath)
    return readDocumentWithDraft(filePath, draftsDir, docxPreviewCacheDir)
  })

  ipcMain.handle(DOCUMENT_IPC_CHANNELS.READ_DOCUMENT, async (_event, filePath: string) => {
    const resolved = path.resolve(filePath)
    addAssetRoot(allowedAssetRoots, path.dirname(resolved))
    await recordRecentFile(userDataDir, resolved)
    await syncWorkspaceLastOpenedFile(userDataDir, resolved)
    return readDocumentWithDraft(resolved, draftsDir, docxPreviewCacheDir)
  })

  ipcMain.handle(
    DOCUMENT_IPC_CHANNELS.MATERIALIZE_DOCX,
    async (_event, docxPath: string, content: string, customName?: string) => {
      const result = await materializeDocxToMarkdown(
        docxPath,
        content,
        docxPreviewCacheDir,
        customName
      )
      if (result.ok) {
        addAssetRoot(allowedAssetRoots, path.dirname(result.path))
        await recordRecentFile(userDataDir, result.path)
        await syncWorkspaceLastOpenedFile(userDataDir, result.path)
      }
      return result
    }
  )

  ipcMain.handle(
    DOCUMENT_IPC_CHANNELS.SAVE_DOCUMENT,
    async (_event, filePath: string, content: string): Promise<SaveResult> => {
      const resolved = path.resolve(filePath)
      if (resolved.toLowerCase().endsWith('.docx')) {
        return {
          ok: false,
          path: resolved,
          mtimeMs: 0,
          durationMs: 0,
          error: 'Word 文档不会直接覆盖，请通过自动转换保存为 Markdown。'
        }
      }
      try {
        const durationMs = await writeFileAtomic(resolved, content)
        const stat = await fs.stat(resolved)
        metrics.lastAtomicSaveMs = durationMs
        await clearDraft(draftsDir, resolved)
        return {
          ok: true,
          path: resolved,
          mtimeMs: stat.mtimeMs,
          durationMs
        }
      } catch (err) {
        return {
          ok: false,
          path: resolved,
          mtimeMs: 0,
          durationMs: 0,
          error: err instanceof Error ? err.message : String(err)
        }
      }
    }
  )

  ipcMain.handle(
    DOCUMENT_IPC_CHANNELS.SAVE_DOCUMENT_AS,
    async (_event, content: string, suggestedName?: string): Promise<SaveResult | null> => {
      const targetPath = await saveMarkdownFileDialog(getMainWindow(), suggestedName)
      if (!targetPath) return null
      const resolved = path.resolve(targetPath)
      try {
        const durationMs = await writeFileAtomic(resolved, content)
        const stat = await fs.stat(resolved)
        metrics.lastAtomicSaveMs = durationMs
        addAssetRoot(allowedAssetRoots, path.dirname(resolved))
        await recordRecentFile(userDataDir, resolved)
        return {
          ok: true,
          path: resolved,
          mtimeMs: stat.mtimeMs,
          durationMs
        }
      } catch (err) {
        return {
          ok: false,
          path: resolved,
          mtimeMs: 0,
          durationMs: 0,
          error: err instanceof Error ? err.message : String(err)
        }
      }
    }
  )

  ipcMain.handle(
    DOCUMENT_IPC_CHANNELS.SAVE_DRAFT,
    async (_event, filePath: string, content: string, title?: string) => {
      await saveDraft(draftsDir, normalizeDraftKey(filePath), content, title)
    }
  )

  ipcMain.handle(DOCUMENT_IPC_CHANNELS.LOAD_DRAFT, async (_event, filePath: string) => {
    return loadDraft(draftsDir, normalizeDraftKey(filePath))
  })

  ipcMain.handle(DOCUMENT_IPC_CHANNELS.CLEAR_DRAFT, async (_event, filePath: string) => {
    await clearDraft(draftsDir, normalizeDraftKey(filePath))
  })

  ipcMain.handle(DOCUMENT_IPC_CHANNELS.IMPORT_IMAGE, async (_event, documentPath: string) => {
    const selected = await openImageFileDialog(getMainWindow())
    if (!selected) return null
    addAssetRoot(allowedAssetRoots, path.dirname(documentPath))
    const imported = await importImageAsset(documentPath, selected, path.basename(selected))
    return imported.relativePath
  })

  ipcMain.handle(
    DOCUMENT_IPC_CHANNELS.IMPORT_IMAGE_FROM_BUFFER,
    async (_event, documentPath: string, fileName: string, buffer: ArrayBuffer) => {
      addAssetRoot(allowedAssetRoots, path.dirname(documentPath))
      const imported = await importImageAsset(
        documentPath,
        Buffer.from(buffer),
        fileName || 'image.png'
      )
      return imported.relativePath
    }
  )
}
