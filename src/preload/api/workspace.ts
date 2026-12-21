import { ipcRenderer } from 'electron'
import { WORKSPACE_IPC_CHANNELS, type WorkspaceApi } from '@shared/contracts/workspace'

export const workspacePreloadApi: WorkspaceApi = {
  openFolder: () => ipcRenderer.invoke(WORKSPACE_IPC_CHANNELS.OPEN_FOLDER),
  getWorkspaceTree: (folderPath?: string) =>
    ipcRenderer.invoke(WORKSPACE_IPC_CHANNELS.GET_WORKSPACE_TREE, folderPath),
  createDocument: (folderPath: string, fileName: string) =>
    ipcRenderer.invoke(WORKSPACE_IPC_CHANNELS.CREATE_DOCUMENT, folderPath, fileName),
  renameDocument: (oldPath: string, newName: string) =>
    ipcRenderer.invoke(WORKSPACE_IPC_CHANNELS.RENAME_DOCUMENT, oldPath, newName),
  getWorkspaceExpandedFolders: (workspacePath: string) =>
    ipcRenderer.invoke(WORKSPACE_IPC_CHANNELS.WORKSPACE_GET_EXPANDED, workspacePath),
  setWorkspaceExpandedFolders: (workspacePath: string, expandedFolders: string[]) =>
    ipcRenderer.invoke(
      WORKSPACE_IPC_CHANNELS.WORKSPACE_SET_EXPANDED,
      workspacePath,
      expandedFolders
    )
}
