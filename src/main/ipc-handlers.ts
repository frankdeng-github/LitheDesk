import { promises as fs } from 'node:fs'
import path from 'node:path'
import { ipcMain, type BrowserWindow } from 'electron'
import {
  IPC_CHANNELS,
  type AiSettings,
  type AiStreamStartRequest,
  type AppSettings,
  type DocumentPayload,
  type SaveResult,
  type StartupMetrics
} from '@shared/ipc'
import type { AiService } from './ai-service'
import {
  clearDraft,
  importImageAsset,
  loadDraft,
  saveDraft,
  writeFileAtomic
} from './file-service'
import {
  loadAppSettings,
  recordRecentFile,
  saveWorkspaceMetadata,
  updateAppSettings
} from './metadata-store'
import type { OfflineGuardController } from './offline-guard'
import {
  createDocument,
  openFolderDialog,
  openImageFileDialog,
  openMarkdownFileDialog,
  renameDocument,
  saveMarkdownFileDialog,
  scanWorkspaceTree
} from './workspace-service'

export interface IpcHandlersContext {
  userDataDir: string
  draftsDir: string
  getMainWindow: () => BrowserWindow | null
  offlineGuard: OfflineGuardController
  aiService: AiService
  allowedAssetRoots: Set<string>
  metrics: StartupMetrics
  onEditorReady: () => void
}

function addAssetRoot(roots: Set<string>, dirPath: string | null | undefined): void {
  if (!dirPath) return
  roots.add(path.resolve(dirPath))
}

async function readDocumentWithDraft(
  filePath: string,
  draftsDir: string
): Promise<DocumentPayload> {
  const resolved = path.resolve(filePath)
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
    draftSavedAtMs: hasDraft && draft ? draft.savedAtMs : undefined
  }
}

export function registerIpcHandlers(ctx: IpcHandlersContext): void {
  const {
    userDataDir,
    draftsDir,
    getMainWindow,
    offlineGuard,
    aiService,
    allowedAssetRoots,
    metrics
  } = ctx

  ipcMain.handle(IPC_CHANNELS.OPEN_FOLDER, async () => {
    const folder = await openFolderDialog(getMainWindow())
    if (!folder) return null
    addAssetRoot(allowedAssetRoots, folder)
    await updateAppSettings(userDataDir, { lastWorkspacePath: folder })
    return folder
  })

  ipcMain.handle(IPC_CHANNELS.GET_WORKSPACE_TREE, async (_event, folderPath?: string) => {
    const target =
      folderPath ?? (await loadAppSettings(userDataDir)).lastWorkspacePath
    if (!target) return []
    addAssetRoot(allowedAssetRoots, target)
    return scanWorkspaceTree(target)
  })

  ipcMain.handle(
    IPC_CHANNELS.CREATE_DOCUMENT,
    async (_event, folderPath: string, fileName: string) => {
      const payload = await createDocument(folderPath, fileName, '')
      addAssetRoot(allowedAssetRoots, path.dirname(payload.path))
      await recordRecentFile(userDataDir, payload.path)
      await saveWorkspaceMetadata(folderPath, {
        lastOpenedFile: payload.path,
        updatedAtMs: Date.now()
      })
      return payload
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.RENAME_DOCUMENT,
    async (_event, oldPath: string, newName: string) => {
      const nextPath = await renameDocument(oldPath, newName)
      addAssetRoot(allowedAssetRoots, path.dirname(nextPath))
      await recordRecentFile(userDataDir, nextPath)
      return nextPath
    }
  )

  ipcMain.handle(IPC_CHANNELS.OPEN_SINGLE_FILE, async () => {
    const filePath = await openMarkdownFileDialog(getMainWindow())
    if (!filePath) return null
    addAssetRoot(allowedAssetRoots, path.dirname(filePath))
    await recordRecentFile(userDataDir, filePath)
    return readDocumentWithDraft(filePath, draftsDir)
  })

  ipcMain.handle(IPC_CHANNELS.READ_DOCUMENT, async (_event, filePath: string) => {
    const resolved = path.resolve(filePath)
    addAssetRoot(allowedAssetRoots, path.dirname(resolved))
    await recordRecentFile(userDataDir, resolved)
    const settings = await loadAppSettings(userDataDir)
    if (settings.lastWorkspacePath) {
      const rel = path.relative(path.resolve(settings.lastWorkspacePath), resolved)
      if (!rel.startsWith('..') && !path.isAbsolute(rel)) {
        await saveWorkspaceMetadata(settings.lastWorkspacePath, {
          lastOpenedFile: resolved,
          updatedAtMs: Date.now()
        })
      }
    }
    return readDocumentWithDraft(resolved, draftsDir)
  })

  ipcMain.handle(
    IPC_CHANNELS.SAVE_DOCUMENT,
    async (_event, filePath: string, content: string): Promise<SaveResult> => {
      const resolved = path.resolve(filePath)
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
    IPC_CHANNELS.SAVE_DOCUMENT_AS,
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
    IPC_CHANNELS.SAVE_DRAFT,
    async (_event, filePath: string, content: string) => {
      await saveDraft(draftsDir, path.resolve(filePath), content)
    }
  )

  ipcMain.handle(IPC_CHANNELS.CLEAR_DRAFT, async (_event, filePath: string) => {
    await clearDraft(draftsDir, path.resolve(filePath))
  })

  ipcMain.handle(IPC_CHANNELS.IMPORT_IMAGE, async (_event, documentPath: string) => {
    const selected = await openImageFileDialog(getMainWindow())
    if (!selected) return null
    addAssetRoot(allowedAssetRoots, path.dirname(documentPath))
    const imported = await importImageAsset(documentPath, selected, path.basename(selected))
    return imported.relativePath
  })

  ipcMain.handle(
    IPC_CHANNELS.IMPORT_IMAGE_FROM_BUFFER,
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

  ipcMain.handle(IPC_CHANNELS.GET_SETTINGS, async () => {
    return loadAppSettings(userDataDir)
  })

  ipcMain.handle(
    IPC_CHANNELS.UPDATE_SETTINGS,
    async (_event, patch: Partial<AppSettings>) => {
      const updated = await updateAppSettings(userDataDir, patch)
      offlineGuard.setConfig(updated.offlineLock, updated.allowLan)
      return updated
    }
  )

  ipcMain.handle(IPC_CHANNELS.GET_OFFLINE_STATS, () => {
    return offlineGuard.getStats()
  })

  ipcMain.handle(IPC_CHANNELS.REPORT_EDITOR_READY, () => {
    if (metrics.editorReadyMs === null) {
      metrics.editorReadyMs = Date.now()
      metrics.coldStartMs = Math.max(0, metrics.editorReadyMs - metrics.appStartMs)
      metrics.rssBytes = process.memoryUsage().rss
      ctx.onEditorReady()
    }
  })

  ipcMain.handle(IPC_CHANNELS.GET_METRICS, () => {
    metrics.rssBytes = process.memoryUsage().rss
    return { ...metrics }
  })

  ipcMain.handle(IPC_CHANNELS.AI_PROBE_OLLAMA, async (_event, baseUrl?: string) => {
    const settings = await loadAppSettings(userDataDir)
    const target = baseUrl?.trim() || settings.ai.ollamaBaseUrl
    return aiService.probeOllama(target)
  })

  ipcMain.handle(
    IPC_CHANNELS.AI_LIST_MODELS,
    async (_event, overrideSettings?: Partial<AiSettings>) => {
      const settings = await loadAppSettings(userDataDir)
      const merged: AiSettings = {
        ...settings.ai,
        ...(overrideSettings ?? {})
      }
      return aiService.listModels(merged)
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.AI_TEST_CONNECTION,
    async (_event, overrideSettings?: Partial<AiSettings>) => {
      const settings = await loadAppSettings(userDataDir)
      const merged: AiSettings = {
        ...settings.ai,
        ...(overrideSettings ?? {})
      }
      return aiService.testConnection(merged)
    }
  )

  ipcMain.handle(IPC_CHANNELS.AI_STREAM_START, async (_event, request: AiStreamStartRequest) => {
    const settings = await loadAppSettings(userDataDir)
    const merged: AiSettings = {
      ...settings.ai,
      ...(request.overrideSettings ?? {})
    }
    void aiService.startStream(request, merged, (event) => {
      const win = getMainWindow()
      if (win && !win.isDestroyed()) {
        win.webContents.send(IPC_CHANNELS.AI_STREAM_EVENT, event)
      }
    })
  })

  ipcMain.handle(IPC_CHANNELS.AI_STREAM_ABORT, (_event, requestId: string) => {
    aiService.abortStream(requestId)
  })
}
