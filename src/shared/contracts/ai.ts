export const AI_IPC_CHANNELS = {
  AI_PROBE_OLLAMA: 'ai:probe-ollama',
  AI_LIST_MODELS: 'ai:list-models',
  AI_TEST_CONNECTION: 'ai:test-connection',
  AI_INSPECT_MODEL: 'ai:inspect-model',
  AI_STREAM_START: 'ai:stream-start',
  AI_STREAM_ABORT: 'ai:stream-abort',
  AI_STREAM_EVENT: 'ai:stream-event'
} as const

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

export interface AiApi {
  probeOllama: (baseUrl?: string) => Promise<AiProbeResult>
  listAiModels: (overrideSettings?: Partial<AiSettings>) => Promise<AiProbeResult>
  testAiConnection: (overrideSettings?: Partial<AiSettings>) => Promise<AiProbeResult>
  inspectAiModelContext: (overrideSettings?: Partial<AiSettings>) => Promise<AiModelContextInfo>
  startAiStream: (request: AiStreamStartRequest) => Promise<void>
  abortAiStream: (requestId: string) => Promise<void>
  onAiStreamEvent: (callback: (event: AiStreamEvent) => void) => () => void
}
