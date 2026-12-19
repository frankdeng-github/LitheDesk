import type {
  AiModelInfo,
  AiProbeResult,
  AiSettings,
  AiStreamEvent,
  AiStreamStartRequest
} from '@shared/ipc'
import { parseOllamaNdjsonLines, parseSseLines } from '@shared/ai-stream'

const MAX_REDIRECT_HOPS = 2
const PROBE_TIMEOUT_MS = 2500

export class OfflineLockError extends Error {
  readonly blockedByOfflineLock = true

  constructor(message = '纯离线锁已开启，已拦截非本地外部网络请求') {
    super(message)
    this.name = 'OfflineLockError'
  }
}

export interface AiServiceOptions {
  checkUrl: (url: string) => { allowed: boolean; reason?: string }
  fetchImpl?: typeof fetch
}

export interface AiService {
  safeFetch: (url: string, init?: RequestInit) => Promise<Response>
  probeOllama: (baseUrl: string) => Promise<AiProbeResult>
  listModels: (settings: AiSettings) => Promise<AiProbeResult>
  testConnection: (settings: AiSettings) => Promise<AiProbeResult>
  startStream: (
    request: AiStreamStartRequest,
    settings: AiSettings,
    onEvent: (event: AiStreamEvent) => void
  ) => Promise<void>
  abortStream: (requestId: string) => void
  abortAll: () => void
}

function normalizeBaseUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '')
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError')
}

function buildAuthHeaders(settings: AiSettings, extra?: HeadersInit): Headers {
  const headers = new Headers(extra)
  const key = settings.apiKey.trim()
  if (key.length > 0) {
    headers.set('Authorization', `Bearer ${key}`)
  }
  return headers
}

export function createAiService(options: AiServiceOptions): AiService {
  const { checkUrl } = options
  const fetchFn: typeof fetch = options.fetchImpl ?? globalThis.fetch
  const activeStreams = new Map<string, AbortController>()

  async function safeFetch(url: string, init: RequestInit = {}): Promise<Response> {
    let currentUrl = url
    let hops = 0

    while (true) {
      const verdict = checkUrl(currentUrl)
      if (!verdict.allowed) {
        throw new OfflineLockError(verdict.reason)
      }

      const response = await fetchFn(currentUrl, {
        ...init,
        redirect: 'manual'
      })

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location')
        if (!location) {
          return response
        }
        if (hops >= MAX_REDIRECT_HOPS) {
          throw new Error(`重定向次数超过限制（最多 ${MAX_REDIRECT_HOPS} 次）`)
        }
        currentUrl = new URL(location, currentUrl).toString()
        hops += 1
        continue
      }

      return response
    }
  }

  async function probeOllama(baseUrl: string): Promise<AiProbeResult> {
    const normalized = normalizeBaseUrl(baseUrl)
    const startedAt = Date.now()
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS)

    try {
      const res = await safeFetch(`${normalized}/api/tags`, {
        method: 'GET',
        signal: controller.signal
      })
      const latencyMs = Math.max(0, Date.now() - startedAt)

      if (!res.ok) {
        return {
          reachable: false,
          baseUrl: normalized,
          models: [],
          latencyMs,
          error: `Ollama 返回 HTTP ${res.status}`
        }
      }

      const data = (await res.json()) as {
        models?: Array<{
          name?: unknown
          model?: unknown
          size?: unknown
          modified_at?: unknown
        }>
      }
      const models: AiModelInfo[] = []
      if (Array.isArray(data.models)) {
        for (const item of data.models) {
          const id =
            typeof item.name === 'string'
              ? item.name
              : typeof item.model === 'string'
                ? item.model
                : ''
          if (!id) continue
          const modelInfo: AiModelInfo = { id, name: id }
          if (typeof item.size === 'number') modelInfo.sizeBytes = item.size
          if (typeof item.modified_at === 'string') modelInfo.modifiedAt = item.modified_at
          models.push(modelInfo)
        }
      }

      return {
        reachable: true,
        baseUrl: normalized,
        models,
        latencyMs
      }
    } catch (err) {
      const latencyMs = Math.max(0, Date.now() - startedAt)
      if (err instanceof OfflineLockError) {
        return {
          reachable: false,
          baseUrl: normalized,
          models: [],
          latencyMs,
          blockedByOfflineLock: true,
          error: err.message
        }
      }
      return {
        reachable: false,
        baseUrl: normalized,
        models: [],
        latencyMs,
        error: '未检测到本机运行中的 Ollama 服务，请先启动 Ollama 或切换到兼容接口。'
      }
    } finally {
      clearTimeout(timer)
    }
  }

  async function listModels(settings: AiSettings): Promise<AiProbeResult> {
    if (settings.provider === 'ollama') {
      return probeOllama(settings.ollamaBaseUrl)
    }

    const normalized = normalizeBaseUrl(settings.openaiBaseUrl)
    const startedAt = Date.now()
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS)

    try {
      const res = await safeFetch(`${normalized}/models`, {
        method: 'GET',
        headers: buildAuthHeaders(settings),
        signal: controller.signal
      })
      const latencyMs = Math.max(0, Date.now() - startedAt)

      if (!res.ok) {
        return {
          reachable: false,
          baseUrl: normalized,
          models: [],
          latencyMs,
          error: `兼容接口返回 HTTP ${res.status}`
        }
      }

      const data = (await res.json()) as {
        data?: Array<{ id?: unknown }>
      }
      const models: AiModelInfo[] = Array.isArray(data.data)
        ? data.data
            .map((item) => {
              if (typeof item.id !== 'string' || !item.id) return null
              return { id: item.id, name: item.id } satisfies AiModelInfo
            })
            .filter((item): item is AiModelInfo => item !== null)
        : []

      return {
        reachable: true,
        baseUrl: normalized,
        models,
        latencyMs
      }
    } catch (err) {
      const latencyMs = Math.max(0, Date.now() - startedAt)
      if (err instanceof OfflineLockError) {
        return {
          reachable: false,
          baseUrl: normalized,
          models: [],
          latencyMs,
          blockedByOfflineLock: true,
          error: err.message
        }
      }
      return {
        reachable: false,
        baseUrl: normalized,
        models: [],
        latencyMs,
        error: err instanceof Error ? err.message : String(err)
      }
    } finally {
      clearTimeout(timer)
    }
  }

  async function testConnection(settings: AiSettings): Promise<AiProbeResult> {
    return listModels(settings)
  }

  function abortStream(requestId: string): void {
    const controller = activeStreams.get(requestId)
    if (controller) {
      activeStreams.delete(requestId)
      controller.abort()
    }
  }

  function abortAll(): void {
    for (const controller of activeStreams.values()) {
      controller.abort()
    }
    activeStreams.clear()
  }

  async function startStream(
    request: AiStreamStartRequest,
    settings: AiSettings,
    onEvent: (event: AiStreamEvent) => void
  ): Promise<void> {
    const { requestId } = request
    const startedAt = Date.now()

    abortStream(requestId)
    const controller = new AbortController()
    activeStreams.set(requestId, controller)

    let fullText = ''

    try {
      let model = settings.model.trim()
      let url: string
      let headers: Headers
      let body: string
      let parser: typeof parseOllamaNdjsonLines

      if (settings.provider === 'ollama') {
        const baseUrl = normalizeBaseUrl(settings.ollamaBaseUrl)
        if (!model) {
          const probe = await probeOllama(baseUrl)
          if (probe.blockedByOfflineLock) {
            onEvent({
              requestId,
              kind: 'error',
              blockedByOfflineLock: true,
              error: probe.error,
              durationMs: Math.max(0, Date.now() - startedAt)
            })
            return
          }
          if (!probe.reachable || probe.models.length === 0) {
            onEvent({
              requestId,
              kind: 'error',
              error:
                probe.error ??
                '未找到可用的本地 Ollama 模型，请先在 Ollama 中拉取模型或手动指定模型名称。',
              durationMs: Math.max(0, Date.now() - startedAt)
            })
            return
          }
          const firstModel = probe.models[0]
          if (!firstModel) {
            onEvent({
              requestId,
              kind: 'error',
              error:
                probe.error ??
                '未找到可用的本地 Ollama 模型，请先在 Ollama 中拉取模型或手动指定模型名称。',
              durationMs: Math.max(0, Date.now() - startedAt)
            })
            return
          }
          model = firstModel.id
        }

        url = `${baseUrl}/api/chat`
        headers = new Headers({ 'Content-Type': 'application/json' })
        body = JSON.stringify({
          model,
          messages: request.messages,
          stream: true,
          options: { temperature: settings.temperature }
        })
        parser = parseOllamaNdjsonLines
      } else {
        const baseUrl = normalizeBaseUrl(settings.openaiBaseUrl)
        url = `${baseUrl}/chat/completions`
        headers = buildAuthHeaders(settings, { 'Content-Type': 'application/json' })
        body = JSON.stringify({
          model,
          messages: request.messages,
          stream: true,
          temperature: settings.temperature
        })
        parser = parseSseLines
      }

      const res = await safeFetch(url, {
        method: 'POST',
        headers,
        body,
        signal: controller.signal
      })

      if (!res.ok) {
        onEvent({
          requestId,
          kind: 'error',
          error: `模型服务返回 HTTP ${res.status}`,
          durationMs: Math.max(0, Date.now() - startedAt)
        })
        return
      }

      if (!res.body) {
        onEvent({
          requestId,
          kind: 'done',
          fullText: '',
          durationMs: Math.max(0, Date.now() - startedAt)
        })
        return
      }

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let done = false

      while (!done) {
        const { value, done: streamDone } = await reader.read()
        if (controller.signal.aborted) {
          onEvent({
            requestId,
            kind: 'aborted',
            fullText,
            durationMs: Math.max(0, Date.now() - startedAt)
          })
          return
        }

        if (value) {
          buffer += decoder.decode(value, { stream: true })
          const parsed = parser(buffer)
          buffer = parsed.rest
          for (const delta of parsed.deltas) {
            fullText += delta
            onEvent({ requestId, kind: 'delta', delta })
          }
          if (parsed.done) {
            done = true
          }
        }

        if (streamDone) {
          buffer += decoder.decode()
          if (buffer.trim().length > 0) {
            const parsed = parser(`${buffer}\n`)
            for (const delta of parsed.deltas) {
              fullText += delta
              onEvent({ requestId, kind: 'delta', delta })
            }
          }
          done = true
        }
      }

      onEvent({
        requestId,
        kind: 'done',
        fullText,
        durationMs: Math.max(0, Date.now() - startedAt)
      })
    } catch (err) {
      const durationMs = Math.max(0, Date.now() - startedAt)
      if (controller.signal.aborted || isAbortError(err)) {
        onEvent({ requestId, kind: 'aborted', fullText, durationMs })
        return
      }
      if (err instanceof OfflineLockError) {
        onEvent({
          requestId,
          kind: 'error',
          error: err.message,
          blockedByOfflineLock: true,
          durationMs
        })
        return
      }
      onEvent({
        requestId,
        kind: 'error',
        error: err instanceof Error ? err.message : String(err),
        durationMs
      })
    } finally {
      if (activeStreams.get(requestId) === controller) {
        activeStreams.delete(requestId)
      }
    }
  }

  return {
    safeFetch,
    probeOllama,
    listModels,
    testConnection,
    startStream,
    abortStream,
    abortAll
  }
}
