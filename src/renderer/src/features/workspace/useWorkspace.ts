import { useCallback, useEffect, useState } from 'react'
import type { SidebarFileViewMode, WorkspaceEntry } from '@shared/ipc'
import {
  DEFAULT_SIDEBAR_WIDTH,
  clampSidebarWidth,
  collectAncestorPaths,
  compactSingleChildDirs,
  pruneEmptyDirectories
} from '@shared/workspace-tree'
import type { AppSettings } from '@shared/contracts/shell'

interface UseWorkspaceOptions {
  activeDocumentPath: string | null
  onError: (message: string) => void
}

export function useWorkspace({ activeDocumentPath, onError }: UseWorkspaceOptions) {
  const [workspacePath, setWorkspacePath] = useState<string | null>(null)
  const [tree, setTree] = useState<WorkspaceEntry[]>([])
  const [recentFiles, setRecentFiles] = useState<string[]>([])
  const [sidebarWidth, setSidebarWidth] = useState(DEFAULT_SIDEBAR_WIDTH)
  const [fileViewMode, setFileViewMode] = useState<SidebarFileViewMode>('tree')
  const [showEmptyFolders, setShowEmptyFolders] = useState(false)
  const [expandedFolders, setExpandedFolders] = useState<string[]>([])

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
        onError(err instanceof Error ? err.message : '读取文件夹失败。')
      }
    },
    [onError]
  )

  const recordRecentFileLocal = useCallback((filePath: string) => {
    setRecentFiles((prev) => [filePath, ...prev.filter((p) => p !== filePath)].slice(0, 10))
  }, [])

  const replaceRecentFileLocal = useCallback((oldPath: string, newPath: string) => {
    setRecentFiles((prev) =>
      [newPath, ...prev.filter((p) => p !== oldPath && p !== newPath)].slice(0, 10)
    )
  }, [])

  const openFolder = useCallback(async () => {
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
      onError(err instanceof Error ? err.message : '打开文件夹失败。')
    }
  }, [onError, refreshTree])

  const changeExpandedFolders = useCallback(
    (next: string[]) => {
      setExpandedFolders(next)
      if (workspacePath) {
        void window.litheDesk.setWorkspaceExpandedFolders(workspacePath, next).catch(() => {})
      }
    },
    [workspacePath]
  )

  const commitSidebarWidth = useCallback(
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

  const changeFileViewMode = useCallback(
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

  const toggleShowEmptyFolders = useCallback(() => {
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
    if (!activeDocumentPath || tree.length === 0) return
    const compact = compactSingleChildDirs(
      showEmptyFolders ? tree : pruneEmptyDirectories(tree)
    )
    const ancestors = collectAncestorPaths(compact, activeDocumentPath)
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
  }, [activeDocumentPath, showEmptyFolders, tree, workspacePath])

  const hydrateFromBootstrap = useCallback(
    (settings: AppSettings, isActive: () => boolean) => {
      if (settings.sidebar) {
        setSidebarWidth(clampSidebarWidth(settings.sidebar.width))
        setFileViewMode(settings.sidebar.fileViewMode === 'flat' ? 'flat' : 'tree')
        setShowEmptyFolders(Boolean(settings.sidebar.showEmptyFolders))
      }
      setRecentFiles(settings.recentFiles ?? [])
      if (settings.lastWorkspacePath) {
        setWorkspacePath(settings.lastWorkspacePath)
        void refreshTree(settings.lastWorkspacePath)
        void window.litheDesk
          .getWorkspaceExpandedFolders(settings.lastWorkspacePath)
          .then((folders) => {
            if (isActive() && Array.isArray(folders)) {
              setExpandedFolders(folders)
            }
          })
          .catch(() => {})
      }
    },
    [refreshTree]
  )

  return {
    workspacePath,
    tree,
    recentFiles,
    sidebarWidth,
    setSidebarWidth,
    fileViewMode,
    showEmptyFolders,
    expandedFolders,
    refreshTree,
    recordRecentFileLocal,
    replaceRecentFileLocal,
    openFolder,
    changeExpandedFolders,
    commitSidebarWidth,
    changeFileViewMode,
    toggleShowEmptyFolders,
    hydrateFromBootstrap
  }
}
