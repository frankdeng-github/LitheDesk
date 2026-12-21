export const DOCUMENT_IPC_CHANNELS = {
  OPEN_SINGLE_FILE: 'document:open-single-file',
  READ_DOCUMENT: 'document:read',
  MATERIALIZE_DOCX: 'document:materialize-docx',
  SAVE_DOCUMENT: 'document:save',
  SAVE_DOCUMENT_AS: 'document:save-as',
  SAVE_DRAFT: 'document:save-draft',
  LOAD_DRAFT: 'document:load-draft',
  CLEAR_DRAFT: 'document:clear-draft',
  IMPORT_IMAGE: 'asset:import-image',
  IMPORT_IMAGE_FROM_BUFFER: 'asset:import-image-from-buffer'
} as const

export type SaveStatus = 'saved' | 'draft-saved' | 'unsaved' | 'saving'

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

export interface SaveResult {
  ok: boolean
  path: string
  mtimeMs: number
  durationMs: number
  error?: string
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

export interface DocumentApi {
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
}
