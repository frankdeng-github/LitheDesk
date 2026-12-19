import { contextBridge, ipcRenderer } from 'electron'
import {
  IPC_CHANNELS,
  type AppSettings,
  type LitheDeskApi,
  type MenuCommand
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
  saveDocument: (filePath: string, content: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.SAVE_DOCUMENT, filePath, content),
  saveDocumentAs: (content: string, suggestedName?: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.SAVE_DOCUMENT_AS, content, suggestedName),
  saveDraft: (filePath: string, content: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.SAVE_DRAFT, filePath, content),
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
  }
}

contextBridge.exposeInMainWorld('litheDesk', api)
