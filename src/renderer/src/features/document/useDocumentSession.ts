import { useCallback, useRef, useState } from 'react'
import type { Editor } from '@tiptap/react'
import type { DocumentPayload, DraftRecord, SaveResult } from '@shared/ipc'
import { isPathInsideDir } from '@shared/workspace-tree'
import { toDisplayImageUrl } from '../../editor/markdown-codec'
import { useAutoSave } from './useAutoSave'

export const DEFAULT_UNTITLED_NAME = '未命名文档.md'

export interface PendingDocxSource {
  docxPath: string
  existingSiblingMarkdownPath: string | null
  suggestedMarkdownPath: string
}

interface NoticePayload {
  message: string
  actionLabel?: string
  onAction?: () => void
}

interface UseDocumentSessionOptions {
  editor: Editor | null
  workspacePath: string | null
  onRecentFileUsed: (filePath: string) => void
  onRecentFileRenamed: (oldPath: string, newPath: string) => void
  onRefreshWorkspaceTree: (folderPath: string) => Promise<void>
  onError: (message: string) => void
  onClearError: () => void
  onInfo: (notice: NoticePayload) => void
  onClearInfo: () => void
}

function getDirName(filePath: string | null): string | null {
  if (!filePath) return null
  const idx = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'))
  return idx >= 0 ? filePath.slice(0, idx) : null
}

function getBaseName(filePath: string): string {
  const parts = filePath.split(/[\\/]/)
  return parts[parts.length - 1] || filePath
}

export function useDocumentSession({
  editor,
  workspacePath,
  onRecentFileUsed,
  onRecentFileRenamed,
  onRefreshWorkspaceTree,
  onError,
  onClearError,
  onInfo,
  onClearInfo
}: UseDocumentSessionOptions) {
  const [documentKey, setDocumentKey] = useState('initial-untitled')
  const [documentPath, setDocumentPath] = useState<string | null>(null)
  const [fileName, setFileName] = useState(DEFAULT_UNTITLED_NAME)
  const [content, setContent] = useState('')
  const [initialMarkdown, setInitialMarkdown] = useState('')
  const [isDirty, setIsDirty] = useState(false)
  const [pendingDocxSource, setPendingDocxSource] = useState<PendingDocxSource | null>(null)
  const [lastSaveMs, setLastSaveMs] = useState<number | null>(null)
  const [newDocGuardOpen, setNewDocGuardOpen] = useState(false)

  const pendingCreateDirRef = useRef<string | undefined>(undefined)
  const docCounterRef = useRef(0)

  const applyDocumentPayload = useCallback(
    (payload: DocumentPayload) => {
      const nextText =
        payload.hasDraft && payload.draftContent !== undefined
          ? payload.draftContent
          : payload.content
      docCounterRef.current += 1
      setDocumentKey(`doc-${docCounterRef.current}-${payload.path}`)
      setDocumentPath(payload.path)
      setFileName(payload.name)
      setInitialMarkdown(nextText)
      setContent(nextText)
      setIsDirty(Boolean(payload.hasDraft))
      if (
        payload.sourceKind === 'docx' &&
        payload.sourceDocxPath &&
        payload.suggestedMarkdownPath
      ) {
        setPendingDocxSource({
          docxPath: payload.sourceDocxPath,
          existingSiblingMarkdownPath: payload.existingSiblingMarkdownPath ?? null,
          suggestedMarkdownPath: payload.suggestedMarkdownPath
        })
      } else {
        setPendingDocxSource(null)
      }
      onClearError()
    },
    [onClearError]
  )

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
      onRecentFileUsed(result.path)
      if (workspacePath) {
        void onRefreshWorkspaceTree(workspacePath).catch(() => {})
      }
      onInfo({
        message: `已自动转换并保存为「${result.name ?? getBaseName(result.path)}」，原 Word 文档已保留。`
      })
      return result
    },
    [
      applySilentImageRewrites,
      onInfo,
      onRecentFileUsed,
      onRefreshWorkspaceTree,
      pendingDocxSource,
      workspacePath
    ]
  )

  const handleSaved = useCallback(
    (savedPath: string, durationMs: number) => {
      setIsDirty(false)
      setLastSaveMs(durationMs)
      setDocumentPath(savedPath)
      setFileName(getBaseName(savedPath))
      onClearError()
    },
    [onClearError]
  )

  const handleSaveAs = useCallback(
    async (text: string): Promise<SaveResult | null> => {
      const wasUntitled = !documentPath
      const result = await window.litheDesk.saveDocumentAs(text, fileName)
      if (!result) return null
      if (result.ok) {
        handleSaved(result.path, result.durationMs)
        onRecentFileUsed(result.path)
        if (wasUntitled) {
          void window.litheDesk.clearDraft('__untitled__').catch(() => {})
        }
        if (workspacePath) {
          await onRefreshWorkspaceTree(workspacePath)
        }
      } else {
        onError(result.error || '另存为失败，请重试。')
      }
      return result
    },
    [
      documentPath,
      fileName,
      handleSaved,
      onError,
      onRecentFileUsed,
      onRefreshWorkspaceTree,
      workspacePath
    ]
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
    onError,
    onRequestSaveAs: handleSaveAsVoid,
    onCustomSave: pendingDocxSource ? handleCustomSave : undefined
  })

  const restoreUntitledDraft = useCallback(
    (untitledDraft: DraftRecord | null) => {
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
        onInfo({
          message: `已自动恢复上次未命名的暂存草稿「${restoredName}」，按 Ctrl+S 可存为正式文件。`,
          actionLabel: '立即保存',
          onAction: () => {
            void saveNow()
          }
        })
      }
    },
    [markDraftSaved, onInfo, saveNow]
  )

  const handleOpenFile = useCallback(async () => {
    try {
      await flushPendingSave()
      const payload = await window.litheDesk.openSingleFile()
      if (!payload) return
      applyDocumentPayload(payload)
      onRecentFileUsed(payload.path)
    } catch (err) {
      onError(err instanceof Error ? err.message : '打开文件失败。')
    }
  }, [applyDocumentPayload, flushPendingSave, onError, onRecentFileUsed])

  const handleSelectFile = useCallback(
    async (filePath: string) => {
      try {
        await flushPendingSave()
        const payload = await window.litheDesk.readDocument(filePath)
        applyDocumentPayload(payload)
        onClearInfo()
        onRecentFileUsed(payload.path)
      } catch (err) {
        onError(err instanceof Error ? err.message : '读取文档失败。')
      }
    },
    [applyDocumentPayload, flushPendingSave, onClearInfo, onError, onRecentFileUsed]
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
          const payload = await window.litheDesk.createDocument(
            createDir,
            `新建文档-${stamp}.md`
          )
          createdName = payload.name
          applyDocumentPayload(payload)
          onRecentFileUsed(payload.path)
          await onRefreshWorkspaceTree(workspacePath)
        } catch (err) {
          onError(err instanceof Error ? err.message : '新建文档失败。')
          return
        }
      }

      if (prevPath && prevName) {
        onInfo({
          message: `已新建文档。上一篇「${prevName}」已自动保存在 ${prevPath}，可在左侧文件栏或「最近文件」中随时找回。`,
          actionLabel: '回到上一篇',
          onAction: () => {
            void handleSelectFile(prevPath)
          }
        })
      } else if (opts?.discardedUntitled && prevName) {
        onInfo({
          message: `已新建空白文档（未保存草稿「${prevName}」已清空）。`
        })
      } else if (createdName) {
        onInfo({
          message: `已在工作区新建「${createdName}」，打字时会自动保存。`
        })
      }
    },
    [
      applyDocumentPayload,
      handleSelectFile,
      onError,
      onInfo,
      onRecentFileUsed,
      onRefreshWorkspaceTree,
      workspacePath
    ]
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
        onRecentFileUsed(documentPath)
        await createFreshDocument(documentPath, fileName, { targetDir })
        return
      }
      await createFreshDocument(null, null, { targetDir })
    },
    [content, createFreshDocument, documentPath, fileName, flushPendingSave, onRecentFileUsed]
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
            onError(result?.error || '保存 Markdown 副本失败。')
          }
        } catch (err) {
          onError(err instanceof Error ? err.message : '保存 Markdown 副本失败。')
        }
        return
      }
      try {
        const nextPath = await window.litheDesk.renameDocument(documentPath, trimmed)
        setDocumentPath(nextPath)
        setFileName(getBaseName(nextPath))
        onRecentFileRenamed(documentPath, nextPath)
        if (workspacePath) {
          await onRefreshWorkspaceTree(workspacePath)
        }
      } catch (err) {
        onError(err instanceof Error ? err.message : '重命名文档失败。')
      }
    },
    [
      content,
      documentPath,
      fileName,
      materializePendingDocx,
      onError,
      onRecentFileRenamed,
      onRefreshWorkspaceTree,
      pendingDocxSource,
      workspacePath
    ]
  )

  const handleInsertImage = useCallback(async () => {
    if (!editor) return
    if (!documentPath) {
      onError('请先保存当前文档，再插入本地图片。')
      return
    }
    if (pendingDocxSource) {
      const converted = await materializePendingDocx(content)
      if (!converted || !converted.ok) {
        onError(converted?.error || '请先保存文档后再插入图片。')
        return
      }
      try {
        const relativePath = await window.litheDesk.importImage(converted.path)
        if (!relativePath) return
        const displayUrl = toDisplayImageUrl(relativePath, getDirName(converted.path))
        editor.chain().focus().setImage({ src: displayUrl, alt: getBaseName(relativePath) }).run()
      } catch (err) {
        onError(err instanceof Error ? err.message : '插入图片失败。')
      }
      return
    }
    try {
      const relativePath = await window.litheDesk.importImage(documentPath)
      if (!relativePath) return
      const displayUrl = toDisplayImageUrl(relativePath, getDirName(documentPath))
      editor.chain().focus().setImage({ src: displayUrl, alt: getBaseName(relativePath) }).run()
    } catch (err) {
      onError(err instanceof Error ? err.message : '插入图片失败。')
    }
  }, [content, documentPath, editor, materializePendingDocx, onError, pendingDocxSource])

  const handleMarkdownChange = useCallback((nextMarkdown: string) => {
    setContent(nextMarkdown)
    setIsDirty(true)
  }, [])

  return {
    documentKey,
    documentPath,
    fileName,
    content,
    initialMarkdown,
    isDirty,
    pendingDocxSource,
    lastSaveMs,
    newDocGuardOpen,
    setNewDocGuardOpen,
    saveStatus,
    saveNow,
    flushPendingSave,
    applyDocumentPayload,
    materializePendingDocx,
    handleSaveAs,
    handleOpenFile,
    handleSelectFile,
    handleCreateDocument,
    handleSaveAndCreateNew,
    handleDiscardAndCreateNew,
    handleRenameDocument,
    handleInsertImage,
    handleMarkdownChange,
    restoreUntitledDraft
  }
}
