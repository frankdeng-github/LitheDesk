export const IPC_CHANNELS = {
  OPEN_FOLDER: 'workspace:open-folder',
  GET_WORKSPACE_TREE: 'workspace:get-tree',
  CREATE_DOCUMENT: 'workspace:create-document',
  RENAME_DOCUMENT: 'workspace:rename-document',
  OPEN_SINGLE_FILE: 'document:open-single-file',
  READ_DOCUMENT: 'document:read',
  SAVE_DOCUMENT: 'document:save',
  SAVE_DOCUMENT_AS: 'document:save-as',
  SAVE_DRAFT: 'document:save-draft',
  CLEAR_DRAFT: 'document:clear-draft',
  IMPORT_IMAGE: 'asset:import-image',
  IMPORT_IMAGE_FROM_BUFFER: 'asset:import-image-from-buffer',
  GET_SETTINGS: 'settings:get',
  UPDATE_SETTINGS: 'settings:update',
  GET_OFFLINE_STATS: 'offline:get-stats',
  REPORT_EDITOR_READY: 'metrics:report-editor-ready',
  GET_METRICS: 'metrics:get',
  MENU_COMMAND: 'menu:command'
} as const

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS]

export type MenuCommand =
  | 'new-document'
  | 'open-file'
  | 'open-folder'
  | 'save'
  | 'save-as'
  | 'toggle-sidebar'
  | 'toggle-source-mode'
  | 'toggle-focus-mode'
  | 'toggle-typewriter-mode'
  | 'open-settings'

export interface WorkspaceEntry {
  name: string
  path: string
  isDirectory: boolean
  children?: WorkspaceEntry[]
}

export interface DocumentPayload {
  path: string
  name: string
  content: string
  mtimeMs: number
  hasDraft: boolean
  draftContent?: string
  draftSavedAtMs?: number
}

export interface SaveResult {
  ok: boolean
  path: string
  mtimeMs: number
  durationMs: number
  error?: string
}

export interface AppSettings {
  theme: 'light' | 'dark' | 'system'
  fontSize: number
  lineHeight: number
  offlineLock: boolean
  allowLan: boolean
  autoSaveDebounceMs: number
  lastWorkspacePath: string | null
  recentFiles: string[]
}

export interface OfflineGuardStats {
  enabled: boolean
  allowLan: boolean
  blockedCount: number
  allowedCount: number
  lastBlockedUrl: string | null
  lastBlockedAtMs: number | null
}

export interface StartupMetrics {
  appStartMs: number
  windowCreatedMs: number | null
  editorReadyMs: number | null
  coldStartMs: number | null
  rssBytes: number
  lastAtomicSaveMs: number | null
}

export interface LitheDeskApi {
  openFolder: () => Promise<string | null>
  getWorkspaceTree: (folderPath?: string) => Promise<WorkspaceEntry[]>
  createDocument: (folderPath: string, fileName: string) => Promise<DocumentPayload>
  renameDocument: (oldPath: string, newName: string) => Promise<string>
  openSingleFile: () => Promise<DocumentPayload | null>
  readDocument: (filePath: string) => Promise<DocumentPayload>
  saveDocument: (filePath: string, content: string) => Promise<SaveResult>
  saveDocumentAs: (content: string, suggestedName?: string) => Promise<SaveResult | null>
  saveDraft: (filePath: string, content: string) => Promise<void>
  clearDraft: (filePath: string) => Promise<void>
  importImage: (documentPath: string) => Promise<string | null>
  importImageFromBuffer: (
    documentPath: string,
    fileName: string,
    buffer: ArrayBuffer
  ) => Promise<string>
  getSettings: () => Promise<AppSettings>
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>
  getOfflineStats: () => Promise<OfflineGuardStats>
  reportEditorReady: () => Promise<void>
  getMetrics: () => Promise<StartupMetrics>
  onMenuCommand: (callback: (command: MenuCommand) => void) => () => void
}
