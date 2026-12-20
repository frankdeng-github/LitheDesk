import { contextBridge, ipcRenderer, webUtils } from 'electron'
import {
  IPC_CHANNELS,
  type AiSettings,
  type AiStreamEvent,
  type AiStreamStartRequest,
  type AppSettings,
  type ExportOptions,
  type LitheDeskApi,
  type MenuCommand,
  type UpdateAssetInfo,
  type UpdateCheckSource,
  type UpdateDownloadProgressEvent
} from '@shared/ipc'

const api: LitheDeskApi = {
  openFolder: () => ipcRenderer.invoke(IPC_CHANNELS.OPEN_FOLDER),
  getWorkspaceTree: (folderPath?: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.GET_WORKSPACE_TREE, folderPath),
  createDocument: (folderPath: string, fileName: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.CREATE_DOCUMENT, folderPath, fileName),
  renameDocument: (oldPath: string, newName: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.RENAME_DOCUMENT, oldPath, newName),
  openSingleFile: () => ipcRenderer.invoke(IPC_CHANNELS.OPEN_SINGLE_FILE),
  readDocument: (filePath: string) => ipcRenderer.invoke(IPC_CHANNELS.READ_DOCUMENT, filePath),
  materializeDocxDocument: (docxPath: string, content: string, customName?: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.MATERIALIZE_DOCX, docxPath, content, customName),
  saveDocument: (filePath: string, content: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.SAVE_DOCUMENT, filePath, content),
  saveDocumentAs: (content: string, suggestedName?: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.SAVE_DOCUMENT_AS, content, suggestedName),
  saveDraft: (filePath: string, content: string, title?: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.SAVE_DRAFT, filePath, content, title),
  loadDraft: (filePath: string) => ipcRenderer.invoke(IPC_CHANNELS.LOAD_DRAFT, filePath),
  clearDraft: (filePath: string) => ipcRenderer.invoke(IPC_CHANNELS.CLEAR_DRAFT, filePath),
  importImage: (documentPath: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.IMPORT_IMAGE, documentPath),
  importImageFromBuffer: (documentPath: string, fileName: string, buffer: ArrayBuffer) =>
    ipcRenderer.invoke(IPC_CHANNELS.IMPORT_IMAGE_FROM_BUFFER, documentPath, fileName, buffer),
  getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.GET_SETTINGS),
  updateSettings: (patch: Partial<AppSettings>) =>
    ipcRenderer.invoke(IPC_CHANNELS.UPDATE_SETTINGS, patch),
  getOfflineStats: () => ipcRenderer.invoke(IPC_CHANNELS.GET_OFFLINE_STATS),
  reportEditorReady: () => ipcRenderer.invoke(IPC_CHANNELS.REPORT_EDITOR_READY),
  getMetrics: () => ipcRenderer.invoke(IPC_CHANNELS.GET_METRICS),
  onMenuCommand: (callback: (command: MenuCommand) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, command: MenuCommand) => {
      callback(command)
    }
    ipcRenderer.on(IPC_CHANNELS.MENU_COMMAND, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.MENU_COMMAND, listener)
    }
  },
  probeOllama: (baseUrl?: string) => ipcRenderer.invoke(IPC_CHANNELS.AI_PROBE_OLLAMA, baseUrl),
  listAiModels: (overrideSettings?: Partial<AiSettings>) =>
    ipcRenderer.invoke(IPC_CHANNELS.AI_LIST_MODELS, overrideSettings),
  testAiConnection: (overrideSettings?: Partial<AiSettings>) =>
    ipcRenderer.invoke(IPC_CHANNELS.AI_TEST_CONNECTION, overrideSettings),
  inspectAiModelContext: (overrideSettings?: Partial<AiSettings>) =>
    ipcRenderer.invoke(IPC_CHANNELS.AI_INSPECT_MODEL, overrideSettings),
  startAiStream: (request: AiStreamStartRequest) =>
    ipcRenderer.invoke(IPC_CHANNELS.AI_STREAM_START, request),
  abortAiStream: (requestId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.AI_STREAM_ABORT, requestId),
  onAiStreamEvent: (callback: (event: AiStreamEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: AiStreamEvent) => {
      callback(payload)
    }
    ipcRenderer.on(IPC_CHANNELS.AI_STREAM_EVENT, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.AI_STREAM_EVENT, listener)
    }
  },
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  addReferenceFiles: () => ipcRenderer.invoke(IPC_CHANNELS.REF_ADD_FILES),
  addReferencePaths: (paths: string[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.REF_ADD_PATHS, paths),
  listReferences: () => ipcRenderer.invoke(IPC_CHANNELS.REF_LIST),
  toggleReference: (refId: string, enabled: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.REF_TOGGLE, refId, enabled),
  removeReference: (refId: string) => ipcRenderer.invoke(IPC_CHANNELS.REF_REMOVE, refId),
  retrieveReferences: (query: string, budgetChars?: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.REF_RETRIEVE, query, budgetChars),
  detectExportFonts: () => ipcRenderer.invoke(IPC_CHANNELS.EXPORT_DETECT_FONTS),
  listLocalFonts: () => ipcRenderer.invoke(IPC_CHANNELS.FONT_LIST_LOCAL),
  exportDocx: (options: ExportOptions) =>
    ipcRenderer.invoke(IPC_CHANNELS.EXPORT_DOCX, options),
  exportPdf: (options: ExportOptions) =>
    ipcRenderer.invoke(IPC_CHANNELS.EXPORT_PDF, options),
  getAppVersion: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATE_GET_VERSION),
  checkForUpdates: (source: UpdateCheckSource) =>
    ipcRenderer.invoke(IPC_CHANNELS.UPDATE_CHECK, source),
  downloadUpdateAsset: (asset: UpdateAssetInfo) =>
    ipcRenderer.invoke(IPC_CHANNELS.UPDATE_DOWNLOAD_START, asset),
  abortUpdateDownload: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATE_DOWNLOAD_ABORT),
  onUpdateDownloadProgress: (callback: (event: UpdateDownloadProgressEvent) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: UpdateDownloadProgressEvent
    ) => {
      callback(payload)
    }
    ipcRenderer.on(IPC_CHANNELS.UPDATE_DOWNLOAD_PROGRESS, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.UPDATE_DOWNLOAD_PROGRESS, listener)
    }
  },
  openUpdateReleasePage: (url?: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.UPDATE_OPEN_RELEASE_PAGE, url),
  revealDownloadedUpdate: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATE_REVEAL_DOWNLOADED),
  launchDownloadedInstaller: () =>
    ipcRenderer.invoke(IPC_CHANNELS.UPDATE_LAUNCH_INSTALLER),
  getWorkspaceExpandedFolders: (workspacePath: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_GET_EXPANDED, workspacePath),
  setWorkspaceExpandedFolders: (workspacePath: string, expandedFolders: string[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_SET_EXPANDED, workspacePath, expandedFolders)
}

contextBridge.exposeInMainWorld('litheDesk', api)
