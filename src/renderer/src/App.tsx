import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Editor } from '@tiptap/react'
import {
  DEFAULT_EDITOR_FONT_FAMILY,
  isEditorFontSelection,
  resolveEditorFontCss,
  type EditorFontSelection,
  type LocalFontInfo
} from '@shared/editor-fonts'
import type {
  AiModelContextInfo,
  AiSettings,
  DocumentPayload,
  ExportSettings,
  OfflineGuardStats,
  ReferenceDocSummary,
  SaveResult,
  SidebarFileViewMode,
  StartupMetrics,
  UpdateAssetInfo,
  UpdateCheckResult,
  UpdateDownloadProgressEvent,
  UpdateSettings,
  WorkspaceEntry
} from '@shared/ipc'
import {
  DEFAULT_SIDEBAR_WIDTH,
  clampSidebarWidth,
  collectAncestorPaths,
  compactSingleChildDirs,
  isPathInsideDir,
  pruneEmptyDirectories
} from '@shared/workspace-tree'
import {
  DEFAULT_EDITOR_ZOOM,
  clampEditorZoom,
  stepEditorZoom
} from '@shared/editor-zoom'
import { countChineseDocumentStats } from '@shared/word-count'
import { AiSettingsModal } from './components/AiSettingsModal'
import { EditorCanvas } from './components/EditorCanvas'
import { ExportModal } from './components/ExportModal'
import { NewDocumentGuardModal } from './components/NewDocumentGuardModal'
import { OnboardingModal } from './components/OnboardingModal'
import { RightOutlinePane } from './components/RightOutlinePane'
import { Sidebar } from './components/Sidebar'
import { StatusBar } from './components/StatusBar'
import { TitleBar } from './components/TitleBar'
import { Toolbar } from './components/Toolbar'
import { UpdateModal } from './components/UpdateModal'
import { isFontRenderingHealthy } from './editor/font-health'
import { toDisplayImageUrl } from './editor/markdown-codec'
import { useAutoSave } from './hooks/useAutoSave'
import { useTheme } from './hooks/useTheme'

const DEFAULT_UNTITLED_NAME = '未命名文档.md'

function getDirName(filePath: string | null): string | null {
  if (!filePath) return null
  const idx = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'))
  return idx >= 0 ? filePath.slice(0, idx) : null
}

function getBaseName(filePath: string): string {
  const parts = filePath.split(/[\\/]/)
  return parts[parts.length - 1] || filePath
}

export function App() {
  const [editor, setEditor] = useState<Editor | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [outlineOpen, setOutlineOpen] = useState(true)

  const [workspacePath, setWorkspacePath] = useState<string | null>(null)
  const [tree, setTree] = useState<WorkspaceEntry[]>([])
  const [recentFiles, setRecentFiles] = useState<string[]>([])
  const [sidebarWidth, setSidebarWidth] = useState(DEFAULT_SIDEBAR_WIDTH)
  const [fileViewMode, setFileViewMode] = useState<SidebarFileViewMode>('tree')
  const [showEmptyFolders, setShowEmptyFolders] = useState(false)
  const [expandedFolders, setExpandedFolders] = useState<string[]>([])
  const pendingCreateDirRef = useRef<string | undefined>(undefined)

  const [documentKey, setDocumentKey] = useState('initial-untitled')
  const [documentPath, setDocumentPath] = useState<string | null>(null)
  const [fileName, setFileName] = useState(DEFAULT_UNTITLED_NAME)
  const [content, setContent] = useState('')
  const [initialMarkdown, setInitialMarkdown] = useState('')
  const [isDirty, setIsDirty] = useState(false)

  const [offlineLock, setOfflineLock] = useState(true)
  const [fontFamily, setFontFamily] = useState<EditorFontSelection>(DEFAULT_EDITOR_FONT_FAMILY)
  const [editorZoom, setEditorZoom] = useState(DEFAULT_EDITOR_ZOOM)
  const zoomPersistTimerRef = useRef<number | null>(null)
  const [localFonts, setLocalFonts] = useState<LocalFontInfo[]>([])
  const [aiSettings, setAiSettings] = useState<AiSettings | null>(null)
  const [modelContextInfo, setModelContextInfo] = useState<AiModelContextInfo | null>(null)
  const [pendingDocxSource, setPendingDocxSource] = useState<{
    docxPath: string
    existingSiblingMarkdownPath: string | null
    suggestedMarkdownPath: string
  } | null>(null)
  const [exportSettings, setExportSettings] = useState<ExportSettings | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [onboardingOpen, setOnboardingOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [newDocGuardOpen, setNewDocGuardOpen] = useState(false)
  const [appVersion, setAppVersion] = useState('')
  const [updateSettings, setUpdateSettings] = useState<UpdateSettings | null>(null)
  const [updateModalOpen, setUpdateModalOpen] = useState(false)
  const [updateChecking, setUpdateChecking] = useState(false)
  const [updateInstalling, setUpdateInstalling] = useState(false)
  const [updateInstallError, setUpdateInstallError] = useState<string | null>(null)
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null)
  const [updateDownloadProgress, setUpdateDownloadProgress] =
    useState<UpdateDownloadProgressEvent | null>(null)
  const autoCheckedRef = useRef(false)
  const [references, setReferences] = useState<ReferenceDocSummary[]>([])
  const [referencesBusy, setReferencesBusy] = useState(false)
  const [offlineStats, setOfflineStats] = useState<OfflineGuardStats | null>(null)
  const [metrics, setMetrics] = useState<StartupMetrics | null>(null)
  const [lastSaveMs, setLastSaveMs] = useState<number | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [infoNotice, setInfoNotice] = useState<{
    message: string
    actionLabel?: string
    onAction?: () => void
  } | null>(null)

  const { resolvedTheme, setThemeLocal, toggleTheme } = useTheme('system')
  const docCounterRef = useRef(0)

  const reportError = useCallback((message: string) => {
    setErrorMessage(message)
  }, [])

  const applyDocumentPayload = useCallback((payload: DocumentPayload) => {
    const nextText = payload.hasDraft && payload.draftContent !== undefined
      ? payload.draftContent
      : payload.content
    docCounterRef.current += 1
    setDocumentKey(`doc-${docCounterRef.current}-${payload.path}`)
    setDocumentPath(payload.path)
    setFileName(payload.name)
    setInitialMarkdown(nextText)
    setContent(nextText)
    setIsDirty(Boolean(payload.hasDraft))
    if (payload.sourceKind === 'docx' && payload.sourceDocxPath && payload.suggestedMarkdownPath) {
      setPendingDocxSource({
        docxPath: payload.sourceDocxPath,
        existingSiblingMarkdownPath: payload.existingSiblingMarkdownPath ?? null,
        suggestedMarkdownPath: payload.suggestedMarkdownPath
      })
    } else {
      setPendingDocxSource(null)
    }
    setErrorMessage(null)
  }, [])

  const applySilentImageRewrites = useCallback(
    (rewrittenImages: Record<string, string> | undefined) => {
      if (!editor || !rewrittenImages || Object.keys(rewrittenImages).length === 0) return
      const tr = editor.state.tr
      let changed = false
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === 'image' && typeof node.attrs.src === 'string') {
          const nextSrc = rewrittenImages[node.attrs.src]
          if (nextSrc && nextSrc !== node.attrs.src) {
            tr.setNodeMarkup(pos, undefined, { ...node.attrs, src: nextSrc })
            changed = true
          }
        }
      })
      if (changed) {
        tr.setMeta('litheSilentAssetRewrite', true)
        editor.view.dispatch(tr)
      }
    },
    [editor]
  )

  const materializePendingDocx = useCallback(
    async (markdownText: string, customName?: string): Promise<SaveResult | null> => {
      if (!pendingDocxSource) return null
      const result = await window.litheDesk.materializeDocxDocument(
        pendingDocxSource.docxPath,
        markdownText,
        customName
      )
      if (!result.ok) {
        return result
      }
      setPendingDocxSource(null)
      setIsDirty(false)
      setLastSaveMs(result.durationMs)
      setDocumentPath(result.path)
      setFileName(result.name ?? getBaseName(result.path))
      if (typeof result.content === 'string') {
        setContent(result.content)
      }
      applySilentImageRewrites(result.rewrittenImages)
      setRecentFiles((prev) =>
        [result.path, ...prev.filter((p) => p !== result.path)].slice(0, 10)
      )
      if (workspacePath) {
        void window.litheDesk
          .getWorkspaceTree(workspacePath)
          .then(setTree)
          .catch(() => {})
      }
      setInfoNotice({
        message: `已自动转换并保存为「${result.name ?? getBaseName(result.path)}」，原 Word 文档已保留。`
      })
      return result
    },
    [applySilentImageRewrites, pendingDocxSource, workspacePath]
  )

  const handleSaved = useCallback((savedPath: string, durationMs: number) => {
    setIsDirty(false)
    setLastSaveMs(durationMs)
    setDocumentPath(savedPath)
    setFileName(getBaseName(savedPath))
    setErrorMessage(null)
  }, [])

  const handleSaveAs = useCallback(
    async (text: string): Promise<SaveResult | null> => {
      const wasUntitled = !documentPath
      const result = await window.litheDesk.saveDocumentAs(text, fileName)
      if (!result) return null
      if (result.ok) {
        handleSaved(result.path, result.durationMs)
        setRecentFiles((prev) =>
          [result.path, ...prev.filter((p) => p !== result.path)].slice(0, 10)
        )
        if (wasUntitled) {
          void window.litheDesk.clearDraft('__untitled__').catch(() => {})
        }
        if (workspacePath) {
          const updatedTree = await window.litheDesk.getWorkspaceTree(workspacePath)
          setTree(updatedTree)
        }
      } else {
        reportError(result.error || '另存为失败，请重试。')
      }
      return result
    },
    [documentPath, fileName, handleSaved, reportError, workspacePath]
  )

  const handleSaveAsVoid = useCallback(
    async (text: string): Promise<void> => {
      await handleSaveAs(text)
    },
    [handleSaveAs]
  )

  const handleCustomSave = useCallback(
    async (_targetPath: string, text: string): Promise<SaveResult> => {
      const result = await materializePendingDocx(text)
      if (result) return result
      return window.litheDesk.saveDocument(_targetPath, text)
    },
    [materializePendingDocx]
  )

  const { saveStatus, saveNow, flushPendingSave, markDraftSaved } = useAutoSave({
    documentPath,
    content,
    isDirty,
    title: fileName,
    debounceMs: 800,
    onSaved: handleSaved,
    onError: reportError,
    onRequestSaveAs: handleSaveAsVoid,
    onCustomSave: pendingDocxSource ? handleCustomSave : undefined
  })

  useEffect(() => {
    document.documentElement.style.setProperty('--editor-zoom', String(editorZoom / 100))
  }, [editorZoom])

  const persistEditorZoom = useCallback((nextZoom: number) => {
    if (zoomPersistTimerRef.current !== null) {
      window.clearTimeout(zoomPersistTimerRef.current)
    }
    zoomPersistTimerRef.current = window.setTimeout(() => {
      zoomPersistTimerRef.current = null
      void window.litheDesk.updateSettings({ editorZoom: nextZoom }).catch(() => {})
    }, 250)
  }, [])

  const handleZoomChange = useCallback(
    (nextZoom: number) => {
      const clamped = clampEditorZoom(nextZoom)
      setEditorZoom(clamped)
      persistEditorZoom(clamped)
    },
    [persistEditorZoom]
  )

  const handleZoomIn = useCallback(() => {
    setEditorZoom((prev) => {
      const next = stepEditorZoom(prev, 'in')
      persistEditorZoom(next)
      return next
    })
  }, [persistEditorZoom])

  const handleZoomOut = useCallback(() => {
    setEditorZoom((prev) => {
      const next = stepEditorZoom(prev, 'out')
      persistEditorZoom(next)
      return next
    })
  }, [persistEditorZoom])

  const handleZoomReset = useCallback(() => {
    setEditorZoom(DEFAULT_EDITOR_ZOOM)
    persistEditorZoom(DEFAULT_EDITOR_ZOOM)
  }, [persistEditorZoom])

  useEffect(() => {
    const resolved = resolveEditorFontCss(fontFamily, isFontRenderingHealthy)
    document.documentElement.style.setProperty('--editor-font-family', resolved.cssFamily)
    if (resolved.fellBackFrom) {
      setInfoNotice({
        message: `检测到「${resolved.fellBackFrom}」在当前系统渲染引擎下存在老式点阵叠字问题，已自动回退为安全衬线字体预览；导出 Word (.docx) 时仍会正常映射该字体。`
      })
    }
  }, [fontFamily])

  const refreshTree = useCallback(
    async (folderPath: string | null) => {
      if (!folderPath) {
        setTree([])
        return
      }
      try {
        const entries = await window.litheDesk.getWorkspaceTree(folderPath)
        setTree(entries)
      } catch (err) {
        reportError(err instanceof Error ? err.message : '读取文件夹失败。')
      }
    },
    [reportError]
  )

  useEffect(() => {
    let active = true
    const init = async () => {
      try {
        const [settings, stats, m, refs, untitledDraft, version] = await Promise.all([
          window.litheDesk.getSettings(),
          window.litheDesk.getOfflineStats(),
          window.litheDesk.getMetrics(),
          window.litheDesk.listReferences(),
          window.litheDesk.loadDraft('__untitled__').catch(() => null),
          window.litheDesk.getAppVersion().catch(() => '')
        ])
        if (!active) return
        setThemeLocal(settings.theme)
        setFontFamily(
          isEditorFontSelection(settings.fontFamily)
            ? settings.fontFamily
            : DEFAULT_EDITOR_FONT_FAMILY
        )
        setEditorZoom(clampEditorZoom(settings.editorZoom))
        setOfflineLock(settings.offlineLock)
        setAiSettings(settings.ai)
        setExportSettings(settings.export)
        setUpdateSettings(settings.update)
        if (settings.sidebar) {
          setSidebarWidth(clampSidebarWidth(settings.sidebar.width))
          setFileViewMode(settings.sidebar.fileViewMode === 'flat' ? 'flat' : 'tree')
          setShowEmptyFolders(Boolean(settings.sidebar.showEmptyFolders))
        }
        setAppVersion(version)
        setRecentFiles(settings.recentFiles ?? [])
        setOfflineStats(stats)
        setMetrics(m)
        setReferences(refs)
        window.setTimeout(() => {
          void window.litheDesk
            .listLocalFonts()
            .then((fonts) => {
              if (active && Array.isArray(fonts)) {
                setLocalFonts(fonts)
              }
            })
            .catch(() => {})
        }, 150)
        if (
          !autoCheckedRef.current &&
          !settings.offlineLock &&
          settings.update?.autoCheckOnStartup
        ) {
          autoCheckedRef.current = true
          window.setTimeout(() => {
            void window.litheDesk
              .checkForUpdates('auto')
              .then((res) => {
                if (
                  res.status === 'update-available' &&
                  res.latestVersion &&
                  res.latestVersion !== settings.update?.ignoredVersion
                ) {
                  setUpdateResult(res)
                  setUpdateModalOpen(true)
                }
              })
              .catch(() => {})
          }, 2000)
        }
        if (untitledDraft && untitledDraft.content.trim().length > 0) {
          const restoredName = untitledDraft.title || DEFAULT_UNTITLED_NAME
          docCounterRef.current += 1
          setDocumentKey(`draft-${docCounterRef.current}`)
          setDocumentPath(null)
          setFileName(restoredName)
          setInitialMarkdown(untitledDraft.content)
          setContent(untitledDraft.content)
          setIsDirty(true)
          markDraftSaved()
          setInfoNotice({
            message: `已自动恢复上次未命名的暂存草稿「${restoredName}」，按 Ctrl+S 可存为正式文件。`,
            actionLabel: '立即保存',
            onAction: () => {
              void saveNow()
            }
          })
        }
        if (settings.onboardingCompleted === false) {
          setOnboardingOpen(true)
        }
        if (settings.lastWorkspacePath) {
          setWorkspacePath(settings.lastWorkspacePath)
          void refreshTree(settings.lastWorkspacePath)
          void window.litheDesk
            .getWorkspaceExpandedFolders(settings.lastWorkspacePath)
            .then((folders) => {
              if (active && Array.isArray(folders)) {
                setExpandedFolders(folders)
              }
            })
            .catch(() => {})
        }
      } catch {
        // Initial load may fail in degraded environments
      }
    }
    void init()
    return () => {
      active = false
    }
  }, [refreshTree, setThemeLocal])

  useEffect(() => {
    const id = window.setInterval(() => {
      void window.litheDesk
        .getOfflineStats()
        .then(setOfflineStats)
        .catch(() => {})
      void window.litheDesk
        .getMetrics()
        .then(setMetrics)
        .catch(() => {})
    }, 5000)
    return () => window.clearInterval(id)
  }, [])

  const handleChangeExpandedFolders = useCallback(
    (next: string[]) => {
      setExpandedFolders(next)
      if (workspacePath) {
        void window.litheDesk.setWorkspaceExpandedFolders(workspacePath, next).catch(() => {})
      }
    },
    [workspacePath]
  )

  const handleCommitSidebarWidth = useCallback(
    (nextWidth: number) => {
      const clamped = clampSidebarWidth(nextWidth)
      setSidebarWidth(clamped)
      void window.litheDesk
        .updateSettings({
          sidebar: { width: clamped, fileViewMode, showEmptyFolders }
        })
        .catch(() => {})
    },
    [fileViewMode, showEmptyFolders]
  )

  const handleChangeFileViewMode = useCallback(
    (nextMode: SidebarFileViewMode) => {
      setFileViewMode(nextMode)
      void window.litheDesk
        .updateSettings({
          sidebar: { width: sidebarWidth, fileViewMode: nextMode, showEmptyFolders }
        })
        .catch(() => {})
    },
    [showEmptyFolders, sidebarWidth]
  )

  const handleToggleShowEmptyFolders = useCallback(() => {
    setShowEmptyFolders((prev) => {
      const next = !prev
      void window.litheDesk
        .updateSettings({
          sidebar: { width: sidebarWidth, fileViewMode, showEmptyFolders: next }
        })
        .catch(() => {})
      return next
    })
  }, [fileViewMode, sidebarWidth])

  // Auto-reveal the active document's ancestor folders in the compact tree
  useEffect(() => {
    if (!documentPath || tree.length === 0) return
    const compact = compactSingleChildDirs(
      showEmptyFolders ? tree : pruneEmptyDirectories(tree)
    )
    const ancestors = collectAncestorPaths(compact, documentPath)
    if (ancestors.length === 0) return
    setExpandedFolders((prev) => {
      const existing = new Set(prev)
      let added = false
      for (const ancestor of ancestors) {
        if (!existing.has(ancestor)) {
          existing.add(ancestor)
          added = true
        }
      }
      if (!added) return prev
      const merged = Array.from(existing)
      if (workspacePath) {
        void window.litheDesk.setWorkspaceExpandedFolders(workspacePath, merged).catch(() => {})
      }
      return merged
    })
  }, [documentPath, showEmptyFolders, tree, workspacePath])

  const handleOpenFolder = useCallback(async () => {
    try {
      const folder = await window.litheDesk.openFolder()
      if (!folder) return
      setWorkspacePath(folder)
      await refreshTree(folder)
      const savedExpanded = await window.litheDesk
        .getWorkspaceExpandedFolders(folder)
        .catch(() => [])
      setExpandedFolders(Array.isArray(savedExpanded) ? savedExpanded : [])
    } catch (err) {
      reportError(err instanceof Error ? err.message : '打开文件夹失败。')
    }
  }, [refreshTree, reportError])

  const handleOpenFile = useCallback(async () => {
    try {
      await flushPendingSave()
      const payload = await window.litheDesk.openSingleFile()
      if (!payload) return
      applyDocumentPayload(payload)
      setRecentFiles((prev) => [payload.path, ...prev.filter((p) => p !== payload.path)].slice(0, 10))
    } catch (err) {
      reportError(err instanceof Error ? err.message : '打开文件失败。')
    }
  }, [applyDocumentPayload, flushPendingSave, reportError])

  const handleSelectFile = useCallback(
    async (filePath: string) => {
      try {
        await flushPendingSave()
        const payload = await window.litheDesk.readDocument(filePath)
        applyDocumentPayload(payload)
        setInfoNotice(null)
        setRecentFiles((prev) => [payload.path, ...prev.filter((p) => p !== payload.path)].slice(0, 10))
      } catch (err) {
        reportError(err instanceof Error ? err.message : '读取文档失败。')
      }
    },
    [applyDocumentPayload, flushPendingSave, reportError]
  )

  const handleChangeFontFamily = useCallback(
    (next: EditorFontSelection) => {
      setFontFamily(next)
      void window.litheDesk.updateSettings({ fontFamily: next }).catch((err) => {
        reportError(err instanceof Error ? err.message : '保存字体设置失败。')
      })
    },
    [reportError]
  )

  const createFreshDocument = useCallback(
    async (
      prevPath: string | null,
      prevName: string | null,
      opts?: { discardedUntitled?: boolean; targetDir?: string }
    ) => {
      let createdName: string | null = null
      if (!workspacePath) {
        docCounterRef.current += 1
        setDocumentKey(`untitled-${docCounterRef.current}`)
        setDocumentPath(null)
        setFileName(DEFAULT_UNTITLED_NAME)
        setInitialMarkdown('')
        setContent('')
        setIsDirty(false)
        void window.litheDesk.clearDraft('__untitled__').catch(() => {})
      } else {
        try {
          const explicitDir = opts?.targetDir
          const prevDocDir = getDirName(prevPath)
          const createDir =
            explicitDir && isPathInsideDir(workspacePath, explicitDir)
              ? explicitDir
              : prevDocDir && isPathInsideDir(workspacePath, prevDocDir)
                ? prevDocDir
                : workspacePath
          const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
          const payload = await window.litheDesk.createDocument(createDir, `新建文档-${stamp}.md`)
          createdName = payload.name
          applyDocumentPayload(payload)
          setRecentFiles((prev) =>
            [payload.path, ...prev.filter((p) => p !== payload.path)].slice(0, 10)
          )
          await refreshTree(workspacePath)
        } catch (err) {
          reportError(err instanceof Error ? err.message : '新建文档失败。')
          return
        }
      }

      if (prevPath && prevName) {
        setInfoNotice({
          message: `已新建文档。上一篇「${prevName}」已自动保存在 ${prevPath}，可在左侧文件栏或「最近文件」中随时找回。`,
          actionLabel: '回到上一篇',
          onAction: () => {
            void handleSelectFile(prevPath)
          }
        })
      } else if (opts?.discardedUntitled && prevName) {
        setInfoNotice({
          message: `已新建空白文档（未保存草稿「${prevName}」已清空）。`
        })
      } else if (createdName) {
        setInfoNotice({
          message: `已在工作区新建「${createdName}」，打字时会自动保存。`
        })
      }
    },
    [applyDocumentPayload, handleSelectFile, refreshTree, reportError, workspacePath]
  )

  const handleCreateDocument = useCallback(
    async (targetDir?: string) => {
      if (!documentPath && content.trim().length > 0) {
        pendingCreateDirRef.current = targetDir
        setNewDocGuardOpen(true)
        return
      }
      if (documentPath) {
        const ok = await flushPendingSave()
        if (!ok) return
        setRecentFiles((prev) =>
          [documentPath, ...prev.filter((p) => p !== documentPath)].slice(0, 10)
        )
        await createFreshDocument(documentPath, fileName, { targetDir })
        return
      }
      await createFreshDocument(null, null, { targetDir })
    },
    [content, createFreshDocument, documentPath, fileName, flushPendingSave]
  )

  const handleSaveAndCreateNew = useCallback(async () => {
    setNewDocGuardOpen(false)
    const prevName = fileName
    const targetDir = pendingCreateDirRef.current
    pendingCreateDirRef.current = undefined
    const saved = await handleSaveAs(content)
    if (!saved || !saved.ok) {
      return
    }
    await createFreshDocument(saved.path, getBaseName(saved.path) || prevName, { targetDir })
  }, [content, createFreshDocument, fileName, handleSaveAs])

  const handleDiscardAndCreateNew = useCallback(async () => {
    setNewDocGuardOpen(false)
    const prevName = fileName
    const targetDir = pendingCreateDirRef.current
    pendingCreateDirRef.current = undefined
    await createFreshDocument(null, prevName, { discardedUntitled: true, targetDir })
  }, [createFreshDocument, fileName])

  const handleRenameDocument = useCallback(
    async (newName: string) => {
      const trimmed = newName.trim()
      if (!trimmed || trimmed === fileName) return
      if (!documentPath) {
        setFileName(/\.[a-z0-9]+$/i.test(trimmed) ? trimmed : `${trimmed}.md`)
        return
      }
      if (pendingDocxSource) {
        try {
          const result = await materializePendingDocx(content, trimmed)
          if (!result || !result.ok) {
            reportError(result?.error || '保存 Markdown 副本失败。')
          }
        } catch (err) {
          reportError(err instanceof Error ? err.message : '保存 Markdown 副本失败。')
        }
        return
      }
      try {
        const nextPath = await window.litheDesk.renameDocument(documentPath, trimmed)
        setDocumentPath(nextPath)
        setFileName(getBaseName(nextPath))
        setRecentFiles((prev) =>
          [nextPath, ...prev.filter((p) => p !== documentPath && p !== nextPath)].slice(0, 10)
        )
        if (workspacePath) {
          await refreshTree(workspacePath)
        }
      } catch (err) {
        reportError(err instanceof Error ? err.message : '重命名文档失败。')
      }
    },
    [content, documentPath, fileName, materializePendingDocx, pendingDocxSource, refreshTree, reportError, workspacePath]
  )

  const handleInsertImage = useCallback(async () => {
    if (!editor) return
    if (!documentPath) {
      reportError('请先保存当前文档，再插入本地图片。')
      return
    }
    if (pendingDocxSource) {
      const converted = await materializePendingDocx(content)
      if (!converted || !converted.ok) {
        reportError(converted?.error || '请先保存文档后再插入图片。')
        return
      }
      try {
        const relativePath = await window.litheDesk.importImage(converted.path)
        if (!relativePath) return
        const displayUrl = toDisplayImageUrl(relativePath, getDirName(converted.path))
        editor.chain().focus().setImage({ src: displayUrl, alt: getBaseName(relativePath) }).run()
      } catch (err) {
        reportError(err instanceof Error ? err.message : '插入图片失败。')
      }
      return
    }
    try {
      const relativePath = await window.litheDesk.importImage(documentPath)
      if (!relativePath) return
      const displayUrl = toDisplayImageUrl(relativePath, getDirName(documentPath))
      editor.chain().focus().setImage({ src: displayUrl, alt: getBaseName(relativePath) }).run()
    } catch (err) {
      reportError(err instanceof Error ? err.message : '插入图片失败。')
    }
  }, [content, documentPath, editor, materializePendingDocx, pendingDocxSource, reportError])

  const handleToggleOfflineLock = useCallback(async () => {
    const next = !offlineLock
    setOfflineLock(next)
    try {
      await window.litheDesk.updateSettings({ offlineLock: next })
      const stats = await window.litheDesk.getOfflineStats()
      setOfflineStats(stats)
    } catch (err) {
      reportError(err instanceof Error ? err.message : '更新离线安全锁状态失败。')
    }
  }, [offlineLock, reportError])

  useEffect(() => {
    if (!aiSettings) {
      setModelContextInfo(null)
      return
    }
    let active = true
    void window.litheDesk
      .inspectAiModelContext(aiSettings)
      .then((info) => {
        if (active) setModelContextInfo(info)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [
    aiSettings?.provider,
    aiSettings?.model,
    aiSettings?.ollamaBaseUrl,
    aiSettings?.openaiBaseUrl,
    aiSettings?.contextWindowTokens
  ])

  const handleQuickChangeContextWindow = useCallback(
    (nextTokens: number | null) => {
      if (!aiSettings) return
      const nextAi: AiSettings = {
        ...aiSettings,
        contextWindowTokens: nextTokens,
        ...(nextTokens !== null ? { maxDocumentContextChars: Math.floor(nextTokens / 0.65) } : {})
      }
      setAiSettings(nextAi)
      void window.litheDesk
        .updateSettings({ ai: nextAi })
        .then((updated) => {
          setAiSettings(updated.ai)
        })
        .catch((err) => {
          reportError(err instanceof Error ? err.message : '保存上下文上限失败。')
        })
    },
    [aiSettings, reportError]
  )

  const handleSaveAiSettings = useCallback(
    async (next: AiSettings) => {
      try {
        const updated = await window.litheDesk.updateSettings({ ai: next })
        setAiSettings(updated.ai)
        const stats = await window.litheDesk.getOfflineStats()
        setOfflineStats(stats)
      } catch (err) {
        reportError(err instanceof Error ? err.message : '保存 AI 模型设置失败。')
      }
    },
    [reportError]
  )

  const handleCompleteOnboarding = useCallback(
    async (selectedOllamaModel?: string) => {
      try {
        const patch: { onboardingCompleted: boolean; ai?: AiSettings } = {
          onboardingCompleted: true
        }
        if (selectedOllamaModel && aiSettings) {
          patch.ai = {
            ...aiSettings,
            provider: 'ollama',
            model: selectedOllamaModel
          }
        }
        const updated = await window.litheDesk.updateSettings(patch)
        setAiSettings(updated.ai)
        setOnboardingOpen(false)
      } catch (err) {
        reportError(err instanceof Error ? err.message : '保存新手引导状态失败。')
      }
    },
    [aiSettings, reportError]
  )

  const handleDismissOnboarding = useCallback(() => {
    setOnboardingOpen(false)
    void window.litheDesk.updateSettings({ onboardingCompleted: true }).catch(() => {})
  }, [])

  const handleOpenAiSettingsFromOnboarding = useCallback(() => {
    void handleCompleteOnboarding(undefined).then(() => {
      setSettingsOpen(true)
    })
  }, [handleCompleteOnboarding])

  const handleAddReferenceFiles = useCallback(async () => {
    setReferencesBusy(true)
    try {
      const updated = await window.litheDesk.addReferenceFiles()
      setReferences(updated)
    } catch (err) {
      reportError(err instanceof Error ? err.message : '添加参考资料失败。')
    } finally {
      setReferencesBusy(false)
    }
  }, [reportError])

  const handleDropReferencePaths = useCallback(
    async (paths: string[]) => {
      if (paths.length === 0) return
      setReferencesBusy(true)
      try {
        const updated = await window.litheDesk.addReferencePaths(paths)
        setReferences(updated)
      } catch (err) {
        reportError(err instanceof Error ? err.message : '添加拖入的参考资料失败。')
      } finally {
        setReferencesBusy(false)
      }
    },
    [reportError]
  )

  const handleToggleReference = useCallback(
    async (refId: string, enabled: boolean) => {
      setReferencesBusy(true)
      try {
        const updated = await window.litheDesk.toggleReference(refId, enabled)
        setReferences(updated)
      } catch (err) {
        reportError(err instanceof Error ? err.message : '更新参考资料状态失败。')
      } finally {
        setReferencesBusy(false)
      }
    },
    [reportError]
  )

  const handleRemoveReference = useCallback(
    async (refId: string) => {
      setReferencesBusy(true)
      try {
        const updated = await window.litheDesk.removeReference(refId)
        setReferences(updated)
      } catch (err) {
        reportError(err instanceof Error ? err.message : '移除参考资料失败。')
      } finally {
        setReferencesBusy(false)
      }
    },
    [reportError]
  )

  const handleMarkdownChange = useCallback((nextMarkdown: string) => {
    setContent(nextMarkdown)
    setIsDirty(true)
  }, [])

  const handleManualCheckUpdates = useCallback(async () => {
    setUpdateModalOpen(true)
    setUpdateChecking(true)
    setUpdateInstalling(false)
    setUpdateInstallError(null)
    setUpdateDownloadProgress(null)
    try {
      const res = await window.litheDesk.checkForUpdates('manual')
      setUpdateResult(res)
    } catch {
      setUpdateResult({
        status: 'error',
        currentVersion: appVersion,
        error: '检查更新失败，请稍后重试。'
      })
    } finally {
      setUpdateChecking(false)
    }
  }, [appVersion])

  const handleToggleAutoCheckUpdates = useCallback(
    (enabled: boolean) => {
      const next: UpdateSettings = {
        autoCheckOnStartup: enabled,
        ignoredVersion: updateSettings?.ignoredVersion ?? null
      }
      setUpdateSettings(next)
      void window.litheDesk.updateSettings({ update: next }).catch((err) => {
        reportError(err instanceof Error ? err.message : '保存更新设置失败。')
      })
    },
    [reportError, updateSettings]
  )

  const handleIgnoreUpdateVersion = useCallback(
    (version: string) => {
      const next: UpdateSettings = {
        autoCheckOnStartup: updateSettings?.autoCheckOnStartup ?? true,
        ignoredVersion: version
      }
      setUpdateSettings(next)
      setUpdateModalOpen(false)
      void window.litheDesk.updateSettings({ update: next }).catch(() => {})
      setInfoNotice({
        message: `已忽略版本 v${version}，后续仍可通过「视图 → 检查更新…」手动检查。`
      })
    },
    [updateSettings]
  )

  const handleStartUpdateDownload = useCallback((asset: UpdateAssetInfo) => {
    setUpdateInstalling(false)
    setUpdateInstallError(null)
    setUpdateDownloadProgress({
      state: 'downloading',
      fileName: asset.name,
      downloadedBytes: 0,
      totalBytes: asset.sizeBytes,
      packageKind: asset.kind
    })
    void window.litheDesk.downloadUpdateAsset(asset).catch(() => {})
  }, [])

  const handleInstallDownloadedUpdate = useCallback(async () => {
    await flushPendingSave()
    setUpdateInstalling(true)
    setUpdateInstallError(null)
    try {
      const res = await window.litheDesk.launchDownloadedInstaller()
      if (!res.ok) {
        setUpdateInstalling(false)
        setUpdateInstallError(res.error || '覆盖安装失败，请重试或展开下方手动命令。')
      }
    } catch (err) {
      setUpdateInstalling(false)
      setUpdateInstallError(
        err instanceof Error ? err.message : '覆盖安装失败，请重试或展开下方手动命令。'
      )
    }
  }, [flushPendingSave])

  useEffect(() => {
    return window.litheDesk.onUpdateDownloadProgress((event) => {
      setUpdateDownloadProgress(event)
    })
  }, [])

  // Subscribe to native menu commands
  useEffect(() => {
    return window.litheDesk.onMenuCommand((command) => {
      if (command === 'new-document') void handleCreateDocument()
      else if (command === 'open-file') void handleOpenFile()
      else if (command === 'open-folder') void handleOpenFolder()
      else if (command === 'save') void saveNow()
      else if (command === 'save-as') void handleSaveAs(content)
      else if (command === 'toggle-sidebar') setSidebarOpen((v) => !v)
      else if (command === 'toggle-outline') setOutlineOpen((v) => !v)
      else if (command === 'zoom-in') handleZoomIn()
      else if (command === 'zoom-out') handleZoomOut()
      else if (command === 'zoom-reset') handleZoomReset()
      else if (command === 'open-export') setExportOpen(true)
      else if (command === 'open-settings') setSettingsOpen(true)
      else if (command === 'check-updates') void handleManualCheckUpdates()
    })
  }, [
    content,
    handleCreateDocument,
    handleManualCheckUpdates,
    handleOpenFile,
    handleOpenFolder,
    handleSaveAs,
    handleZoomIn,
    handleZoomOut,
    handleZoomReset,
    saveNow
  ])

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey
      if (!mod) return
      const key = event.key.toLowerCase()
      if (key === 's') {
        event.preventDefault()
        if (event.shiftKey) void handleSaveAs(content)
        else void saveNow()
      } else if (key === 'n') {
        event.preventDefault()
        void handleCreateDocument()
      } else if (key === 'o') {
        event.preventDefault()
        if (event.shiftKey) void handleOpenFolder()
        else void handleOpenFile()
      } else if (event.key === '\\') {
        event.preventDefault()
        setSidebarOpen((v) => !v)
      } else if (key === 'b' && event.shiftKey) {
        event.preventDefault()
        setOutlineOpen((v) => !v)
      } else if (event.key === ',') {
        event.preventDefault()
        setSettingsOpen(true)
      } else if (key === 'e' && event.shiftKey) {
        event.preventDefault()
        setExportOpen(true)
      } else if (event.key === '=' || event.key === '+' || event.code === 'NumpadAdd') {
        event.preventDefault()
        handleZoomIn()
      } else if (event.key === '-' || event.key === '_' || event.code === 'NumpadSubtract') {
        event.preventDefault()
        handleZoomOut()
      } else if (event.key === '0' || event.code === 'Numpad0') {
        event.preventDefault()
        handleZoomReset()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    content,
    handleCreateDocument,
    handleOpenFile,
    handleOpenFolder,
    handleSaveAs,
    handleZoomIn,
    handleZoomOut,
    handleZoomReset,
    saveNow
  ])

  const stats = useMemo(() => countChineseDocumentStats(content), [content])

  return (
    <div className="app-shell">
      <TitleBar
        fileName={fileName}
        documentPath={documentPath}
        isDirty={isDirty}
        saveStatus={saveStatus}
        sidebarOpen={sidebarOpen}
        outlineOpen={outlineOpen}
        resolvedTheme={resolvedTheme}
        offlineLock={offlineLock}
        offlineStats={offlineStats}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
        onToggleOutline={() => setOutlineOpen((v) => !v)}
        onToggleTheme={toggleTheme}
        onToggleOfflineLock={() => void handleToggleOfflineLock()}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenExport={() => setExportOpen(true)}
        onSaveNow={() => void saveNow()}
        onRenameDocument={(newName) => void handleRenameDocument(newName)}
      />

      {errorMessage && (
        <div className="error-banner" role="alert">
          <span>{errorMessage}</span>
          <button
            type="button"
            className="error-banner-close"
            onClick={() => setErrorMessage(null)}
          >
            关闭
          </button>
        </div>
      )}

      {infoNotice && (
        <div className="info-banner" role="status" aria-live="polite">
          <span>{infoNotice.message}</span>
          <div className="info-banner-actions">
            {infoNotice.actionLabel && infoNotice.onAction && (
              <button
                type="button"
                className="info-banner-action"
                onClick={() => {
                  const action = infoNotice.onAction
                  setInfoNotice(null)
                  action?.()
                }}
              >
                {infoNotice.actionLabel}
              </button>
            )}
            <button
              type="button"
              className="info-banner-close"
              onClick={() => setInfoNotice(null)}
            >
              关闭
            </button>
          </div>
        </div>
      )}

      <div className="workspace-body">
        {sidebarOpen && (
          <Sidebar
            workspacePath={workspacePath}
            tree={tree}
            recentFiles={recentFiles}
            activePath={documentPath}
            width={sidebarWidth}
            fileViewMode={fileViewMode}
            showEmptyFolders={showEmptyFolders}
            expandedFolders={expandedFolders}
            references={references}
            referencesBusy={referencesBusy}
            onResizeWidth={setSidebarWidth}
            onCommitWidth={handleCommitSidebarWidth}
            onChangeFileViewMode={handleChangeFileViewMode}
            onToggleShowEmptyFolders={handleToggleShowEmptyFolders}
            onChangeExpandedFolders={handleChangeExpandedFolders}
            onOpenFolder={() => void handleOpenFolder()}
            onOpenFile={() => void handleOpenFile()}
            onCreateDocument={(targetDir) => void handleCreateDocument(targetDir)}
            onSelectFile={(path) => void handleSelectFile(path)}
            onAddReferenceFiles={() => void handleAddReferenceFiles()}
            onDropReferencePaths={(paths) => void handleDropReferencePaths(paths)}
            onToggleReference={(refId, enabled) => void handleToggleReference(refId, enabled)}
            onRemoveReference={(refId) => void handleRemoveReference(refId)}
            onOpenReference={(path) => void handleSelectFile(path)}
            onAddFileToReferences={(path) => void handleDropReferencePaths([path])}
          />
        )}

        <div className="center-column">
          <Toolbar
            editor={editor}
            fontFamily={fontFamily}
            localFonts={localFonts}
            onChangeFontFamily={handleChangeFontFamily}
            onInsertImage={() => void handleInsertImage()}
          />
          {pendingDocxSource && (
            <div className="docx-preview-banner" role="status">
              <span>
                {pendingDocxSource.existingSiblingMarkdownPath
                  ? `当前为 Word 预览（原文件只读）。同目录已存在「${getBaseName(pendingDocxSource.existingSiblingMarkdownPath)}」，修改将自动另存为「${getBaseName(pendingDocxSource.suggestedMarkdownPath)}」。`
                  : `当前为 Word 预览（原文件只读），首次编辑将自动转换为「${getBaseName(pendingDocxSource.suggestedMarkdownPath)}」并保留原 .docx。`}
              </span>
              {pendingDocxSource.existingSiblingMarkdownPath && (
                <button
                  type="button"
                  className="docx-preview-banner-btn"
                  onClick={() =>
                    void handleSelectFile(pendingDocxSource.existingSiblingMarkdownPath!)
                  }
                >
                  打开已有 {getBaseName(pendingDocxSource.existingSiblingMarkdownPath)}
                </button>
              )}
            </div>
          )}
          <EditorCanvas
            documentKey={documentKey}
            documentPath={documentPath}
            initialMarkdown={initialMarkdown}
            aiSettings={aiSettings}
            onOpenSettings={() => setSettingsOpen(true)}
            onEditorReady={setEditor}
            onMarkdownChange={handleMarkdownChange}
            onDropDocumentPath={(path) => void handleSelectFile(path)}
            onWheelZoom={(dir) => (dir === 'in' ? handleZoomIn() : handleZoomOut())}
            onError={reportError}
          />
        </div>

        {outlineOpen && (
          <RightOutlinePane
            editor={editor}
            documentContent={content}
            aiSettings={aiSettings}
            modelContextInfo={modelContextInfo}
            references={references}
            onOpenSettings={() => setSettingsOpen(true)}
            onQuickChangeContextWindow={handleQuickChangeContextWindow}
            onError={reportError}
          />
        )}
      </div>

      <StatusBar
        stats={stats}
        documentPath={documentPath}
        coldStartMs={metrics?.coldStartMs ?? null}
        lastSaveMs={lastSaveMs ?? metrics?.lastAtomicSaveMs ?? null}
        zoom={editorZoom}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onZoomChange={handleZoomChange}
        onZoomReset={handleZoomReset}
      />

      <AiSettingsModal
        open={settingsOpen}
        aiSettings={aiSettings}
        modelContextInfo={modelContextInfo}
        offlineLock={offlineLock}
        appVersion={appVersion}
        updateSettings={updateSettings}
        onToggleAutoCheckUpdates={handleToggleAutoCheckUpdates}
        onCheckUpdates={() => {
          setSettingsOpen(false)
          void handleManualCheckUpdates()
        }}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveAiSettings}
        onOpenOnboarding={() => {
          setSettingsOpen(false)
          setOnboardingOpen(true)
        }}
      />

      <OnboardingModal
        open={onboardingOpen}
        aiSettings={aiSettings}
        onClose={handleDismissOnboarding}
        onComplete={handleCompleteOnboarding}
        onOpenAiSettings={handleOpenAiSettingsFromOnboarding}
      />

      <ExportModal
        open={exportOpen}
        documentContent={content}
        documentPath={documentPath}
        fileName={fileName}
        exportSettings={exportSettings}
        onClose={() => setExportOpen(false)}
        onError={reportError}
      />

      <NewDocumentGuardModal
        open={newDocGuardOpen}
        fileName={fileName}
        onSaveAndCreate={() => void handleSaveAndCreateNew()}
        onDiscardAndCreate={() => void handleDiscardAndCreateNew()}
        onCancel={() => setNewDocGuardOpen(false)}
      />

      <UpdateModal
        open={updateModalOpen}
        checking={updateChecking}
        installing={updateInstalling}
        installError={updateInstallError}
        result={updateResult}
        downloadProgress={updateDownloadProgress}
        onClose={() => setUpdateModalOpen(false)}
        onRetryCheck={() => void handleManualCheckUpdates()}
        onStartDownload={handleStartUpdateDownload}
        onCancelDownload={() => void window.litheDesk.abortUpdateDownload()}
        onOpenReleasePage={(url) => void window.litheDesk.openUpdateReleasePage(url)}
        onRevealDownloaded={() => void window.litheDesk.revealDownloadedUpdate()}
        onLaunchInstaller={() => void handleInstallDownloadedUpdate()}
        onIgnoreVersion={handleIgnoreUpdateVersion}
      />
    </div>
  )
}
