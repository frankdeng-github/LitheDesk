export const REFERENCES_IPC_CHANNELS = {
  REF_ADD_FILES: 'ref:add-files',
  REF_ADD_PATHS: 'ref:add-paths',
  REF_LIST: 'ref:list',
  REF_TOGGLE: 'ref:toggle',
  REF_REMOVE: 'ref:remove',
  REF_RETRIEVE: 'ref:retrieve'
} as const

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

export interface ReferencesApi {
  addReferenceFiles: () => Promise<ReferenceDocSummary[]>
  addReferencePaths: (paths: string[]) => Promise<ReferenceDocSummary[]>
  listReferences: () => Promise<ReferenceDocSummary[]>
  toggleReference: (refId: string, enabled: boolean) => Promise<ReferenceDocSummary[]>
  removeReference: (refId: string) => Promise<ReferenceDocSummary[]>
  retrieveReferences: (query: string, budgetChars?: number) => Promise<ReferenceRetrievalResult>
}
