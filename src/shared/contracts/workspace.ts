import type { SidebarFileViewMode, SidebarSettings } from '../workspace-tree'
import type { DocumentPayload } from './document'

export type { SidebarFileViewMode, SidebarSettings }

export const WORKSPACE_IPC_CHANNELS = {
  OPEN_FOLDER: 'workspace:open-folder',
  GET_WORKSPACE_TREE: 'workspace:get-tree',
  CREATE_DOCUMENT: 'workspace:create-document',
  RENAME_DOCUMENT: 'workspace:rename-document',
  WORKSPACE_GET_EXPANDED: 'workspace:get-expanded',
  WORKSPACE_SET_EXPANDED: 'workspace:set-expanded'
} as const

export interface WorkspaceEntry {
  name: string
  path: string
  isDirectory: boolean
  children?: WorkspaceEntry[]
}

export interface WorkspaceApi {
  openFolder: () => Promise<string | null>
  getWorkspaceTree: (folderPath?: string) => Promise<WorkspaceEntry[]>
  createDocument: (folderPath: string, fileName: string) => Promise<DocumentPayload>
  renameDocument: (oldPath: string, newName: string) => Promise<string>
  getWorkspaceExpandedFolders: (workspacePath: string) => Promise<string[]>
  setWorkspaceExpandedFolders: (
    workspacePath: string,
    expandedFolders: string[]
  ) => Promise<void>
}
