import { promises as fs } from 'node:fs'
import path from 'node:path'
import { app, dialog, ipcMain, shell, type BrowserWindow } from 'electron'
import {
  IPC_CHANNELS,
  type AiSettings,
  type AiStreamStartRequest,
  type AppSettings,
  type DocumentPayload,
  type ExportOptions,
  type ExportResult,
  type SaveResult,
  type StartupMetrics,
  type UpdateAssetInfo,
  type UpdateCheckSource
} from '@shared/ipc'
import { RELEASES_PAGE_URL, isTrustedUpdateUrl } from '@shared/update-policy'
import type { AiService } from './ai-service'
import {
  importDocxForPreview,
  materializeDocxToMarkdown,
  resolveUniqueSiblingMarkdownPath
} from './docx-import-service'
import { exportToDocx, exportToPdf } from './export-service'
import {
  clearDraft,
  importImageAsset,
  loadDraft,
  saveDraft,
  writeFileAtomic
} from './file-service'
import { detectSystemFonts, listLocalEditorFonts } from './font-service'
import {
  loadAppSettings,
  loadWorkspaceMetadata,
  recordRecentFile,
  updateAppSettings,
  updateWorkspaceMetadata
} from './metadata-store'
import type { OfflineGuardController } from './offline-guard'
import type { ReferenceManager } from './reference-service'
import type { UpdateService } from './update-service'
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
  docxPreviewCacheDir: string
  bundledFontsDir?: string
  getMainWindow: () => BrowserWindow | null
  offlineGuard: OfflineGuardController
  aiService: AiService
  referenceManager: ReferenceManager
  updateService: UpdateService
  allowedAssetRoots: Set<string>
  metrics: StartupMetrics
  onEditorReady: () => void
}

function addAssetRoot(roots: Set<string>, dirPath: string | null | undefined): void {
  if (!dirPath) return
  roots.add(path.resolve(dirPath))
}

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

export function registerIpcHandlers(ctx: IpcHandlersContext): void {
  const {
    userDataDir,
    draftsDir,
    docxPreviewCacheDir,
    bundledFontsDir,
    getMainWindow,
    offlineGuard,
    aiService,
    referenceManager,
    updateService,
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
      const settings = await loadAppSettings(userDataDir)
      if (settings.lastWorkspacePath) {
        const rel = path.relative(path.resolve(settings.lastWorkspacePath), payload.path)
        if (!rel.startsWith('..') && !path.isAbsolute(rel)) {
          await updateWorkspaceMetadata(settings.lastWorkspacePath, {
            lastOpenedFile: payload.path
          })
        }
      }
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
    return readDocumentWithDraft(filePath, draftsDir, docxPreviewCacheDir)
  })

  ipcMain.handle(IPC_CHANNELS.READ_DOCUMENT, async (_event, filePath: string) => {
    const resolved = path.resolve(filePath)
    addAssetRoot(allowedAssetRoots, path.dirname(resolved))
    await recordRecentFile(userDataDir, resolved)
    const settings = await loadAppSettings(userDataDir)
    if (settings.lastWorkspacePath) {
      const rel = path.relative(path.resolve(settings.lastWorkspacePath), resolved)
      if (!rel.startsWith('..') && !path.isAbsolute(rel)) {
        await updateWorkspaceMetadata(settings.lastWorkspacePath, {
          lastOpenedFile: resolved
        })
      }
    }
    return readDocumentWithDraft(resolved, draftsDir, docxPreviewCacheDir)
  })

  ipcMain.handle(
    IPC_CHANNELS.MATERIALIZE_DOCX,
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
        const settings = await loadAppSettings(userDataDir)
        if (settings.lastWorkspacePath) {
          const rel = path.relative(path.resolve(settings.lastWorkspacePath), result.path)
          if (!rel.startsWith('..') && !path.isAbsolute(rel)) {
            await updateWorkspaceMetadata(settings.lastWorkspacePath, {
              lastOpenedFile: result.path
            })
          }
        }
      }
      return result
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.SAVE_DOCUMENT,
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
    async (_event, filePath: string, content: string, title?: string) => {
      await saveDraft(draftsDir, normalizeDraftKey(filePath), content, title)
    }
  )

  ipcMain.handle(IPC_CHANNELS.LOAD_DRAFT, async (_event, filePath: string) => {
    return loadDraft(draftsDir, normalizeDraftKey(filePath))
  })

  ipcMain.handle(IPC_CHANNELS.CLEAR_DRAFT, async (_event, filePath: string) => {
    await clearDraft(draftsDir, normalizeDraftKey(filePath))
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

  ipcMain.handle(
    IPC_CHANNELS.WORKSPACE_GET_EXPANDED,
    async (_event, workspacePath: string): Promise<string[]> => {
      if (!workspacePath) return []
      const meta = await loadWorkspaceMetadata(workspacePath)
      return meta?.expandedFolders ?? []
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.WORKSPACE_SET_EXPANDED,
    async (_event, workspacePath: string, expandedFolders: string[]): Promise<void> => {
      if (!workspacePath) return
      const sanitized = Array.isArray(expandedFolders)
        ? expandedFolders.filter((p): p is string => typeof p === 'string')
        : []
      await updateWorkspaceMetadata(workspacePath, { expandedFolders: sanitized })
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

  ipcMain.handle(
    IPC_CHANNELS.AI_INSPECT_MODEL,
    async (_event, overrideSettings?: Partial<AiSettings>) => {
      const settings = await loadAppSettings(userDataDir)
      const merged: AiSettings = {
        ...settings.ai,
        ...(overrideSettings ?? {})
      }
      return aiService.inspectModelContext(merged)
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

  ipcMain.handle(IPC_CHANNELS.REF_ADD_FILES, async () => {
    const win = getMainWindow()
    const options: Electron.OpenDialogOptions = {
      title: '添加参考资料',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '参考文档', extensions: ['docx', 'pdf', 'txt', 'md'] }
      ]
    }
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) {
      return referenceManager.list()
    }
    return referenceManager.addPaths(result.filePaths)
  })

  ipcMain.handle(IPC_CHANNELS.REF_ADD_PATHS, async (_event, paths: string[]) => {
    if (!Array.isArray(paths) || paths.length === 0) {
      return referenceManager.list()
    }
    return referenceManager.addPaths(paths)
  })

  ipcMain.handle(IPC_CHANNELS.REF_LIST, () => {
    return referenceManager.list()
  })

  ipcMain.handle(IPC_CHANNELS.REF_TOGGLE, (_event, refId: string, enabled: boolean) => {
    return referenceManager.toggle(refId, Boolean(enabled))
  })

  ipcMain.handle(IPC_CHANNELS.REF_REMOVE, (_event, refId: string) => {
    return referenceManager.remove(refId)
  })

  ipcMain.handle(
    IPC_CHANNELS.REF_RETRIEVE,
    (_event, query: string, budgetChars?: number) => {
      return referenceManager.retrieve(query ?? '', budgetChars)
    }
  )

  ipcMain.handle(IPC_CHANNELS.EXPORT_DETECT_FONTS, async () => {
    return detectSystemFonts(bundledFontsDir)
  })

  ipcMain.handle(
    IPC_CHANNELS.EXPORT_DOCX,
    async (_event, options: ExportOptions): Promise<ExportResult> => {
      const win = getMainWindow()
      const baseName = (options.suggestedFileName || options.title || 'document').replace(
        /\.(md|markdown|docx|pdf)$/i,
        ''
      )
      const saveOptions: Electron.SaveDialogOptions = {
        title: '导出 Word 文档 (.docx)',
        defaultPath: `${baseName}.docx`,
        filters: [{ name: 'Word 文档', extensions: ['docx'] }]
      }
      const result = win
        ? await dialog.showSaveDialog(win, saveOptions)
        : await dialog.showSaveDialog(saveOptions)
      if (result.canceled || !result.filePath) {
        return { ok: false, canceled: true, format: 'docx', durationMs: 0 }
      }
      const outPath = result.filePath.toLowerCase().endsWith('.docx')
        ? result.filePath
        : `${result.filePath}.docx`
      return exportToDocx(options.markdown, options, outPath)
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.EXPORT_PDF,
    async (_event, options: ExportOptions): Promise<ExportResult> => {
      const win = getMainWindow()
      const baseName = (options.suggestedFileName || options.title || 'document').replace(
        /\.(md|markdown|docx|pdf)$/i,
        ''
      )
      const saveOptions: Electron.SaveDialogOptions = {
        title: '导出 PDF 文档 (.pdf)',
        defaultPath: `${baseName}.pdf`,
        filters: [{ name: 'PDF 文档', extensions: ['pdf'] }]
      }
      const result = win
        ? await dialog.showSaveDialog(win, saveOptions)
        : await dialog.showSaveDialog(saveOptions)
      if (result.canceled || !result.filePath) {
        return { ok: false, canceled: true, format: 'pdf', durationMs: 0 }
      }
      const outPath = result.filePath.toLowerCase().endsWith('.pdf')
        ? result.filePath
        : `${result.filePath}.pdf`
      return exportToPdf(options.markdown, options, outPath, bundledFontsDir)
    }
  )

  ipcMain.handle(IPC_CHANNELS.FONT_LIST_LOCAL, async () => {
    return listLocalEditorFonts()
  })

  ipcMain.handle(IPC_CHANNELS.UPDATE_GET_VERSION, () => {
    return updateService.getCurrentVersion()
  })

  ipcMain.handle(IPC_CHANNELS.UPDATE_CHECK, async (_event, source: UpdateCheckSource) => {
    return updateService.checkForUpdates(source === 'manual' ? 'manual' : 'auto')
  })

  ipcMain.handle(
    IPC_CHANNELS.UPDATE_DOWNLOAD_START,
    async (_event, asset: UpdateAssetInfo) => {
      return updateService.downloadAsset(asset)
    }
  )

  ipcMain.handle(IPC_CHANNELS.UPDATE_DOWNLOAD_ABORT, () => {
    updateService.abortDownload()
  })

  ipcMain.handle(IPC_CHANNELS.UPDATE_OPEN_RELEASE_PAGE, async (_event, url?: string) => {
    const target = typeof url === 'string' && isTrustedUpdateUrl(url) ? url : RELEASES_PAGE_URL
    await shell.openExternal(target)
  })

  ipcMain.handle(IPC_CHANNELS.UPDATE_REVEAL_DOWNLOADED, () => {
    const last = updateService.getLastDownloaded()
    if (!last) return false
    shell.showItemInFolder(last.path)
    return true
  })

  ipcMain.handle(IPC_CHANNELS.UPDATE_LAUNCH_INSTALLER, async () => {
    return updateService.installDownloadedUpdate({
      onRelaunch: (execPath) => {
        app.relaunch({ execPath })
        app.exit(0)
      },
      onQuit: () => {
        app.quit()
      }
    })
  })
}
