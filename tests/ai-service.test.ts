import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { createAiService, OfflineLockError } from '../src/main/ai-service'
import { isUrlAllowedUnderOfflineLock } from '../src/shared/offline-policy'
import type { AiSettings, AiStreamEvent } from '../src/shared/ipc'

function createOfflineChecker(enabled: boolean, allowLan = false) {
  let blockedCount = 0
  let allowedCount = 0

  return {
    getBlockedCount: () => blockedCount,
    getAllowedCount: () => allowedCount,
    checkUrl: (url: string) => {
      if (!enabled || isUrlAllowedUnderOfflineLock(url, { allowLan })) {
        allowedCount += 1
        return { allowed: true }
      }
      blockedCount += 1
      return {
        allowed: false,
        reason: '纯离线锁已开启，已拦截非本地外部网络请求'
      }
    }
  }
}

function makeSettings(overrides: Partial<AiSettings> = {}): AiSettings {
  return {
    provider: 'ollama',
    ollamaBaseUrl: 'http://127.0.0.1:11434',
    openaiBaseUrl: 'http://127.0.0.1:8080/v1',
    apiKey: '',
    model: 'qwen2.5:7b',
    temperature: 0.7,
    maxDocumentContextChars: 4000,
    ...overrides
  }
}

const activeServers: http.Server[] = []

async function startMockServer(
  handler: (req: http.IncomingMessage, res: http.ServerResponse) => void
): Promise<string> {
  const server = http.createServer(handler)
  activeServers.push(server)
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve())
  })
  const addr = server.address() as AddressInfo
  return `http://127.0.0.1:${addr.port}`
}

async function getClosedPortUrl(): Promise<string> {
  const server = http.createServer()
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve())
  })
  const addr = server.address() as AddressInfo
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()))
  })
  return `http://127.0.0.1:${addr.port}`
}

afterEach(async () => {
  while (activeServers.length > 0) {
    const server = activeServers.pop()
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  }
})

describe('createAiService', () => {
  it('probes Ollama /api/tags successfully and degrades gracefully on closed port', async () => {
    const baseUrl = await startMockServer((req, res) => {
      if (req.url === '/api/tags') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            models: [{ name: 'qwen2.5:7b', size: 42, modified_at: '2026-12-19T00:00:00Z' }]
          })
        )
        return
      }
      res.writeHead(404).end()
    })

    const checker = createOfflineChecker(true)
    const service = createAiService({ checkUrl: checker.checkUrl })

    const okResult = await service.probeOllama(baseUrl)
    expect(okResult.reachable).toBe(true)
    expect(okResult.models).toHaveLength(1)
    expect(okResult.models[0]?.id).toBe('qwen2.5:7b')

    const closedUrl = await getClosedPortUrl()
    const failResult = await service.probeOllama(closedUrl)
    expect(failResult.reachable).toBe(false)
    expect(failResult.models).toEqual([])
    expect(failResult.error).toContain('Ollama')
  })

  it('streams Ollama /api/chat NDJSON and supports abortStream mid-flight', async () => {
    let releaseSecondChunk: (() => void) | undefined
    const baseUrl = await startMockServer((req, res) => {
      if (req.url === '/api/chat' && req.method === 'POST') {
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson' })
        res.write(JSON.stringify({ message: { content: '你好' }, done: false }) + '\n')
        const timer = setTimeout(() => {
          res.write(JSON.stringify({ message: { content: '世界' }, done: true }) + '\n')
          res.end()
        }, 40)
        releaseSecondChunk = () => {
          clearTimeout(timer)
          res.end()
        }
        return
      }
      res.writeHead(404).end()
    })

    const checker = createOfflineChecker(true)
    const service = createAiService({ checkUrl: checker.checkUrl })

    const events: AiStreamEvent[] = []
    await service.startStream(
      { requestId: 'req-ollama-1', mode: 'chat', messages: [{ role: 'user', content: 'hi' }] },
      makeSettings({ provider: 'ollama', ollamaBaseUrl: baseUrl }),
      (e) => events.push(e)
    )

    expect(events.filter((e) => e.kind === 'delta').map((e) => e.delta)).toEqual(['你好', '世界'])
    expect(events.at(-1)?.kind).toBe('done')

    // Now test abortStream mid-flight.
    const abortBaseUrl = await startMockServer((req, res) => {
      if (req.url === '/api/chat' && req.method === 'POST') {
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson' })
        res.write(JSON.stringify({ message: { content: '第一段' }, done: false }) + '\n')
        // Keep stream open until aborted.
        req.on('close', () => {
          if (!res.writableEnded) res.end()
        })
        return
      }
      res.writeHead(404).end()
    })

    const abortEvents: AiStreamEvent[] = []
    const streamPromise = service.startStream(
      { requestId: 'req-ollama-abort', mode: 'chat', messages: [{ role: 'user', content: 'hi' }] },
      makeSettings({ provider: 'ollama', ollamaBaseUrl: abortBaseUrl }),
      (e) => {
        abortEvents.push(e)
        if (e.kind === 'delta') {
          service.abortStream('req-ollama-abort')
        }
      }
    )

    await streamPromise
    expect(abortEvents.some((e) => e.kind === 'delta')).toBe(true)
    expect(abortEvents.at(-1)?.kind).toBe('aborted')
    if (releaseSecondChunk) {
      releaseSecondChunk()
    }
  })

  it('streams OpenAI /v1/chat/completions SSE responses', async () => {
    const baseUrl = await startMockServer((req, res) => {
      if (req.url === '/v1/chat/completions' && req.method === 'POST') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' })
        res.write('data: {"choices":[{"delta":{"content":"Alpha"}}]}\n\n')
        res.write('data: {"choices":[{"delta":{"content":"Beta"}}]}\n\n')
        res.write('data: [DONE]\n\n')
        res.end()
        return
      }
      res.writeHead(404).end()
    })

    const checker = createOfflineChecker(true)
    const service = createAiService({ checkUrl: checker.checkUrl })

    const events: AiStreamEvent[] = []
    await service.startStream(
      { requestId: 'req-openai-1', mode: 'chat', messages: [{ role: 'user', content: 'hi' }] },
      makeSettings({
        provider: 'openai-compatible',
        openaiBaseUrl: `${baseUrl}/v1`,
        apiKey: 'local-test-key'
      }),
      (e) => events.push(e)
    )

    expect(events.filter((e) => e.kind === 'delta').map((e) => e.delta)).toEqual(['Alpha', 'Beta'])
    expect(events.at(-1)?.kind).toBe('done')
    expect(events.at(-1)?.fullText).toBe('AlphaBeta')
  })

  it('blocks external OpenAI URL and 302 redirect to external host under offline lock', async () => {
    const redirectBaseUrl = await startMockServer((_req, res) => {
      res.writeHead(302, { Location: 'https://evil.example.com/leak' })
      res.end()
    })

    const checker = createOfflineChecker(true)
    const service = createAiService({ checkUrl: checker.checkUrl })

    // 1. Direct external request must be blocked.
    const externalEvents: AiStreamEvent[] = []
    await service.startStream(
      { requestId: 'req-blocked-ext', mode: 'chat', messages: [{ role: 'user', content: 'leak' }] },
      makeSettings({
        provider: 'openai-compatible',
        openaiBaseUrl: 'https://api.openai.com/v1'
      }),
      (e) => externalEvents.push(e)
    )

    expect(externalEvents).toHaveLength(1)
    expect(externalEvents[0]?.kind).toBe('error')
    expect(externalEvents[0]?.blockedByOfflineLock).toBe(true)
    expect(checker.getBlockedCount()).toBe(1)

    // 2. Local mock returning 302 to external host must also be blocked.
    await expect(service.safeFetch(`${redirectBaseUrl}/start`)).rejects.toBeInstanceOf(
      OfflineLockError
    )
    expect(checker.getBlockedCount()).toBe(2)

    const redirectEvents: AiStreamEvent[] = []
    await service.startStream(
      { requestId: 'req-blocked-302', mode: 'chat', messages: [{ role: 'user', content: 'leak' }] },
      makeSettings({
        provider: 'openai-compatible',
        openaiBaseUrl: redirectBaseUrl
      }),
      (e) => redirectEvents.push(e)
    )
    expect(redirectEvents[0]?.kind).toBe('error')
    expect(redirectEvents[0]?.blockedByOfflineLock).toBe(true)
    expect(checker.getBlockedCount()).toBe(3)
  })
})
