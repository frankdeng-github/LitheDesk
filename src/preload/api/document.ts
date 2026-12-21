import { ipcRenderer } from 'electron'
import { DOCUMENT_IPC_CHANNELS, type DocumentApi } from '@shared/contracts/document'

export const documentPreloadApi: DocumentApi = {
  openSingleFile: () => ipcRenderer.invoke(DOCUMENT_IPC_CHANNELS.OPEN_SINGLE_FILE),
  readDocument: (filePath: string) =>
    ipcRenderer.invoke(DOCUMENT_IPC_CHANNELS.READ_DOCUMENT, filePath),
  materializeDocxDocument: (docxPath: string, content: string, customName?: string) =>
    ipcRenderer.invoke(DOCUMENT_IPC_CHANNELS.MATERIALIZE_DOCX, docxPath, content, customName),
  saveDocument: (filePath: string, content: string) =>
    ipcRenderer.invoke(DOCUMENT_IPC_CHANNELS.SAVE_DOCUMENT, filePath, content),
  saveDocumentAs: (content: string, suggestedName?: string) =>
    ipcRenderer.invoke(DOCUMENT_IPC_CHANNELS.SAVE_DOCUMENT_AS, content, suggestedName),
  saveDraft: (filePath: string, content: string, title?: string) =>
    ipcRenderer.invoke(DOCUMENT_IPC_CHANNELS.SAVE_DRAFT, filePath, content, title),
  loadDraft: (filePath: string) =>
    ipcRenderer.invoke(DOCUMENT_IPC_CHANNELS.LOAD_DRAFT, filePath),
  clearDraft: (filePath: string) =>
    ipcRenderer.invoke(DOCUMENT_IPC_CHANNELS.CLEAR_DRAFT, filePath),
  importImage: (documentPath: string) =>
    ipcRenderer.invoke(DOCUMENT_IPC_CHANNELS.IMPORT_IMAGE, documentPath),
  importImageFromBuffer: (documentPath: string, fileName: string, buffer: ArrayBuffer) =>
    ipcRenderer.invoke(
      DOCUMENT_IPC_CHANNELS.IMPORT_IMAGE_FROM_BUFFER,
      documentPath,
      fileName,
      buffer
    )
}
