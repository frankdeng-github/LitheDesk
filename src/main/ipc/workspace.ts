import path from 'node:path'
import { ipcMain } from 'electron'
import { WORKSPACE_IPC_CHANNELS } from '@shared/contracts/workspace'
import type { IpcHandlersContext } from '../ipc-handlers'
import {
  loadAppSettings,
  loadWorkspaceMetadata,
  recordRecentFile,
  updateAppSettings,
  updateWorkspaceMetadata
} from '../metadata-store'
import {
  createDocument,
  openFolderDialog,
  renameDocument,
  scanWorkspaceTree
} from '../workspace-service'
import { addAssetRoot, syncWorkspaceLastOpenedFile } from './shared-helpers'

type WorkspaceIpcContext = Pick<
  IpcHandlersContext,
  'userDataDir' | 'getMainWindow' | 'allowedAssetRoots'
>

export function registerWorkspaceIpcHandlers(ctx: WorkspaceIpcContext): void {
  const { userDataDir, getMainWindow, allowedAssetRoots } = ctx

  ipcMain.handle(WORKSPACE_IPC_CHANNELS.OPEN_FOLDER, async () => {
    const folder = await openFolderDialog(getMainWindow())
    if (!folder) return null
    addAssetRoot(allowedAssetRoots, folder)
    await updateAppSettings(userDataDir, { lastWorkspacePath: folder })
    return folder
  })

  ipcMain.handle(
    WORKSPACE_IPC_CHANNELS.GET_WORKSPACE_TREE,
    async (_event, folderPath?: string) => {
      const target =
        folderPath ?? (await loadAppSettings(userDataDir)).lastWorkspacePath
      if (!target) return []
      addAssetRoot(allowedAssetRoots, target)
      return scanWorkspaceTree(target)
    }
  )

  ipcMain.handle(
    WORKSPACE_IPC_CHANNELS.CREATE_DOCUMENT,
    async (_event, folderPath: string, fileName: string) => {
      const payload = await createDocument(folderPath, fileName, '')
      addAssetRoot(allowedAssetRoots, path.dirname(payload.path))
      await recordRecentFile(userDataDir, payload.path)
      await syncWorkspaceLastOpenedFile(userDataDir, payload.path)
      return payload
    }
  )

  ipcMain.handle(
    WORKSPACE_IPC_CHANNELS.RENAME_DOCUMENT,
    async (_event, oldPath: string, newName: string) => {
      const nextPath = await renameDocument(oldPath, newName)
      addAssetRoot(allowedAssetRoots, path.dirname(nextPath))
      await recordRecentFile(userDataDir, nextPath)
      return nextPath
    }
  )

  ipcMain.handle(
    WORKSPACE_IPC_CHANNELS.WORKSPACE_GET_EXPANDED,
    async (_event, workspacePath: string): Promise<string[]> => {
      if (!workspacePath) return []
      const meta = await loadWorkspaceMetadata(workspacePath)
      return meta?.expandedFolders ?? []
    }
  )

  ipcMain.handle(
    WORKSPACE_IPC_CHANNELS.WORKSPACE_SET_EXPANDED,
    async (_event, workspacePath: string, expandedFolders: string[]): Promise<void> => {
      if (!workspacePath) return
      const sanitized = Array.isArray(expandedFolders)
        ? expandedFolders.filter((p): p is string => typeof p === 'string')
        : []
      await updateWorkspaceMetadata(workspacePath, { expandedFolders: sanitized })
    }
  )
}
