import type { EditorFontSelection, LocalFontInfo } from './editor-fonts'

export type { EditorFontSelection, LocalFontInfo }

import type {
  SidebarFileViewMode,
  SidebarSettings
} from './workspace-tree'

export type {
  SidebarFileViewMode,
  SidebarSettings
}
import type {
  PackageKind,
  UpdateAssetInfo,
  UpdateCheckResult,
  UpdateCheckSource,
  UpdateDownloadProgressEvent,
  UpdateInstallResult,
  UpdateSettings
} from './update-policy'

export type {
  PackageKind,
  UpdateAssetInfo,
  UpdateCheckResult,
  UpdateCheckSource,
  UpdateDownloadProgressEvent,
  UpdateInstallResult,
  UpdateSettings
}

export const IPC_CHANNELS = {
  OPEN_FOLDER: 'workspace:open-folder',
  GET_WORKSPACE_TREE: 'workspace:get-tree',
  CREATE_DOCUMENT: 'workspace:create-document',
  RENAME_DOCUMENT: 'workspace:rename-document',
  OPEN_SINGLE_FILE: 'document:open-single-file',
  READ_DOCUMENT: 'document:read',
  MATERIALIZE_DOCX: 'document:materialize-docx',
  SAVE_DOCUMENT: 'document:save',
  SAVE_DOCUMENT_AS: 'document:save-as',
  SAVE_DRAFT: 'document:save-draft',
  LOAD_DRAFT: 'document:load-draft',
  CLEAR_DRAFT: 'document:clear-draft',
  IMPORT_IMAGE: 'asset:import-image',
  IMPORT_IMAGE_FROM_BUFFER: 'asset:import-image-from-buffer',
  WORKSPACE_GET_EXPANDED: 'workspace:get-expanded',
  WORKSPACE_SET_EXPANDED: 'workspace:set-expanded',
  GET_SETTINGS: 'settings:get',
  UPDATE_SETTINGS: 'settings:update',
  GET_OFFLINE_STATS: 'offline:get-stats',
  REPORT_EDITOR_READY: 'metrics:report-editor-ready',
  GET_METRICS: 'metrics:get',
  MENU_COMMAND: 'menu:command',
  AI_PROBE_OLLAMA: 'ai:probe-ollama',
  AI_LIST_MODELS: 'ai:list-models',
  AI_TEST_CONNECTION: 'ai:test-connection',
  AI_INSPECT_MODEL: 'ai:inspect-model',
  AI_STREAM_START: 'ai:stream-start',
  AI_STREAM_ABORT: 'ai:stream-abort',
  AI_STREAM_EVENT: 'ai:stream-event',
  REF_ADD_FILES: 'ref:add-files',
  REF_ADD_PATHS: 'ref:add-paths',
  REF_LIST: 'ref:list',
  REF_TOGGLE: 'ref:toggle',
  REF_REMOVE: 'ref:remove',
  REF_RETRIEVE: 'ref:retrieve',
  EXPORT_DETECT_FONTS: 'export:detect-fonts',
  FONT_LIST_LOCAL: 'font:list-local',
  EXPORT_DOCX: 'export:docx',
  EXPORT_PDF: 'export:pdf',
  UPDATE_GET_VERSION: 'update:get-version',
  UPDATE_CHECK: 'update:check',
  UPDATE_DOWNLOAD_START: 'update:download-start',
  UPDATE_DOWNLOAD_ABORT: 'update:download-abort',
  UPDATE_DOWNLOAD_PROGRESS: 'update:download-progress',
  UPDATE_OPEN_RELEASE_PAGE: 'update:open-release-page',
  UPDATE_REVEAL_DOWNLOADED: 'update:reveal-downloaded',
  UPDATE_LAUNCH_INSTALLER: 'update:launch-installer'
} as const

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS]

export type MenuCommand =
  | 'new-document'
  | 'open-file'
  | 'open-folder'
  | 'save'
  | 'save-as'
  | 'toggle-sidebar'
  | 'toggle-outline'
  | 'toggle-source-mode'
  | 'toggle-focus-mode'
  | 'toggle-typewriter-mode'
  | 'zoom-in'
  | 'zoom-out'
  | 'zoom-reset'
  | 'open-export'
  | 'open-settings'
  | 'check-updates'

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
  sourceKind?: 'markdown' | 'docx'
  sourceDocxPath?: string
  existingSiblingMarkdownPath?: string | null
  suggestedMarkdownPath?: string
}

export interface MaterializeDocxResult extends SaveResult {
  name?: string
  content?: string
  rewrittenImages?: Record<string, string>
}

export interface DraftRecord {
  content: string
  savedAtMs: number
  title?: string
}

export interface SaveResult {
  ok: boolean
  path: string
  mtimeMs: number
  durationMs: number
  error?: string
}

export type AiProviderMode = 'ollama' | 'openai-compatible'

export interface AiSettings {
  provider: AiProviderMode
  ollamaBaseUrl: string
  openaiBaseUrl: string
  apiKey: string
  model: string
  temperature: number
  maxDocumentContextChars: number
  contextWindowTokens?: number | null
}

export interface AiModelInfo {
  id: string
  name: string
  sizeBytes?: number
  modifiedAt?: string
  contextLength?: number
}

export interface AiModelContextInfo {
  provider: AiProviderMode
  model: string
  detectedTokens: number | null
  effectiveTokens: number
  source: 'manual' | 'reported' | 'inferred' | 'default'
  cappedForLocalVram?: boolean
}

export interface AiProbeResult {
  reachable: boolean
  baseUrl: string
  models: AiModelInfo[]
  latencyMs: number
  blockedByOfflineLock?: boolean
  error?: string
}

export type AiRewriteAction =
  | 'polish'
  | 'concise'
  | 'expand'
  | 'proofread'
  | 'formal'
  | 'translate'
  | 'custom'

export interface AiChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAtMs: number
}

export interface AiStreamStartRequest {
  requestId: string
  mode: 'rewrite' | 'chat'
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>
  overrideSettings?: Partial<AiSettings>
}

export interface AiStreamEvent {
  requestId: string
  kind: 'delta' | 'done' | 'aborted' | 'error'
  delta?: string
  fullText?: string
  durationMs?: number
  error?: string
  blockedByOfflineLock?: boolean
}

export type ReferenceFileKind = 'docx' | 'pdf' | 'txt' | 'md'

export interface ReferenceChunk {
  id: string
  refId: string
  fileName: string
  index: number
  text: string
  pageOrSection?: string
}

export interface ReferenceDocSummary {
  id: string
  path: string
  fileName: string
  kind: ReferenceFileKind
  enabled: boolean
  charCount: number
  chunkCount: number
  pageCount?: number
  isLikelyScannedPdf: boolean
  warning?: string
  parseDurationMs: number
  addedAtMs: number
}

export interface RetrievedExcerpt {
  refId: string
  chunkId: string
  fileName: string
  text: string
  mode: 'direct' | 'bm25'
  score: number
  pageOrSection?: string
}

export interface ReferenceRetrievalResult {
  mode: 'none' | 'direct' | 'bm25'
  excerpts: RetrievedExcerpt[]
  usedChars: number
  budgetChars: number
  totalEnabledChars: number
  retrievalMs: number
}

export type ExportTemplateId = 'official-gb9704' | 'modern-report'

export type ExportFontMode = 'open-source' | 'system-gb9704'

export interface ExportSettings {
  defaultTemplateId: ExportTemplateId
  defaultFontMode: ExportFontMode
  includePageNumbers: boolean
}

export interface DetectedFontsInfo {
  hasGb9704Set: boolean
  matchedGbFonts: string[]
  missingGbFonts: string[]
  openSourceFonts: string[]
  bundledOflFiles: string[]
}

export interface ExportOptions {
  markdown: string
  title?: string
  documentPath?: string | null
  templateId: ExportTemplateId
  fontMode: ExportFontMode
  includePageNumbers: boolean
  suggestedFileName?: string
}

export interface ExportResult {
  ok: boolean
  canceled?: boolean
  outputPath?: string
  format: 'docx' | 'pdf'
  durationMs: number
  bytes?: number
  warning?: string
  error?: string
}

export interface AppSettings {
  theme: 'light' | 'dark' | 'system'
  fontFamily: EditorFontSelection
  fontSize: number
  lineHeight: number
  editorZoom?: number
  offlineLock: boolean
  allowLan: boolean
  autoSaveDebounceMs: number
  lastWorkspacePath: string | null
  recentFiles: string[]
  onboardingCompleted: boolean
  ai: AiSettings
  export: ExportSettings
  update: UpdateSettings
  sidebar: SidebarSettings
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
  materializeDocxDocument: (
    docxPath: string,
    content: string,
    customName?: string
  ) => Promise<MaterializeDocxResult>
  saveDocument: (filePath: string, content: string) => Promise<SaveResult>
  saveDocumentAs: (content: string, suggestedName?: string) => Promise<SaveResult | null>
  saveDraft: (filePath: string, content: string, title?: string) => Promise<void>
  loadDraft: (filePath: string) => Promise<DraftRecord | null>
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
  probeOllama: (baseUrl?: string) => Promise<AiProbeResult>
  listAiModels: (overrideSettings?: Partial<AiSettings>) => Promise<AiProbeResult>
  testAiConnection: (overrideSettings?: Partial<AiSettings>) => Promise<AiProbeResult>
  inspectAiModelContext: (overrideSettings?: Partial<AiSettings>) => Promise<AiModelContextInfo>
  startAiStream: (request: AiStreamStartRequest) => Promise<void>
  abortAiStream: (requestId: string) => Promise<void>
  onAiStreamEvent: (callback: (event: AiStreamEvent) => void) => () => void
  getPathForFile: (file: File) => string
  addReferenceFiles: () => Promise<ReferenceDocSummary[]>
  addReferencePaths: (paths: string[]) => Promise<ReferenceDocSummary[]>
  listReferences: () => Promise<ReferenceDocSummary[]>
  toggleReference: (refId: string, enabled: boolean) => Promise<ReferenceDocSummary[]>
  removeReference: (refId: string) => Promise<ReferenceDocSummary[]>
  retrieveReferences: (query: string, budgetChars?: number) => Promise<ReferenceRetrievalResult>
  detectExportFonts: () => Promise<DetectedFontsInfo>
  listLocalFonts: () => Promise<LocalFontInfo[]>
  exportDocx: (options: ExportOptions) => Promise<ExportResult>
  exportPdf: (options: ExportOptions) => Promise<ExportResult>
  getAppVersion: () => Promise<string>
  checkForUpdates: (source: UpdateCheckSource) => Promise<UpdateCheckResult>
  downloadUpdateAsset: (asset: UpdateAssetInfo) => Promise<{ ok: boolean; error?: string }>
  abortUpdateDownload: () => Promise<void>
  onUpdateDownloadProgress: (
    callback: (event: UpdateDownloadProgressEvent) => void
  ) => () => void
  openUpdateReleasePage: (url?: string) => Promise<void>
  revealDownloadedUpdate: () => Promise<boolean>
  launchDownloadedInstaller: () => Promise<UpdateInstallResult>
  getWorkspaceExpandedFolders: (workspacePath: string) => Promise<string[]>
  setWorkspaceExpandedFolders: (
    workspacePath: string,
    expandedFolders: string[]
  ) => Promise<void>
}
