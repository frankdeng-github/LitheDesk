export interface StreamParseResult {
  deltas: string[]
  done: boolean
  rest: string
}

export function parseSseLines(buffer: string): StreamParseResult {
  const deltas: string[] = []
  let done = false

  const lines = buffer.split(/\r?\n/)
  const rest = lines.pop() ?? ''

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line || line.startsWith(':')) continue
    if (!line.startsWith('data:')) continue

    const payload = line.slice(5).trim()
    if (!payload) continue
    if (payload === '[DONE]') {
      done = true
      continue
    }

    try {
      const parsed = JSON.parse(payload) as {
        choices?: Array<{ delta?: { content?: unknown }; text?: unknown; finish_reason?: unknown }>
      }
      const first = parsed.choices?.[0]
      const content = first?.delta?.content ?? first?.text
      if (typeof content === 'string' && content.length > 0) {
        deltas.push(content)
      }
      if (first?.finish_reason === 'stop' || first?.finish_reason === 'length') {
        done = true
      }
    } catch {
      // Ignore malformed SSE JSON chunk without breaking the stream.
    }
  }

  return { deltas, done, rest }
}

export function parseOllamaNdjsonLines(buffer: string): StreamParseResult {
  const deltas: string[] = []
  let done = false

  const lines = buffer.split(/\r?\n/)
  const rest = lines.pop() ?? ''

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue

    try {
      const parsed = JSON.parse(line) as {
        message?: { content?: unknown }
        response?: unknown
        done?: unknown
      }
      const content = parsed.message?.content ?? parsed.response
      if (typeof content === 'string' && content.length > 0) {
        deltas.push(content)
      }
      if (parsed.done === true) {
        done = true
      }
    } catch {
      // Ignore malformed NDJSON chunk without breaking the stream.
    }
  }

  return { deltas, done, rest }
}
