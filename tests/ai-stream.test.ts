import { describe, expect, it } from 'vitest'
import { parseOllamaNdjsonLines, parseSseLines } from '../src/shared/ai-stream'

describe('parseSseLines', () => {
  it('parses chunked/split SSE lines across calls', () => {
    const part1 = 'data: {"choices":[{"delta":{"content":"你"}}]}\n\ndata: {"choices":[{"delta":{"con'
    const r1 = parseSseLines(part1)
    expect(r1.deltas).toEqual(['你'])
    expect(r1.done).toBe(false)
    expect(r1.rest).toBe('data: {"choices":[{"delta":{"con')

    const part2 = r1.rest + 'tent":"好"}}]}\n\n'
    const r2 = parseSseLines(part2)
    expect(r2.deltas).toEqual(['好'])
    expect(r2.done).toBe(false)
    expect(r2.rest).toBe('')
  })

  it('handles coalesced packets, [DONE], empty lines, and comments', () => {
    const buffer = [
      ': keep-alive',
      '',
      'data: {"choices":[{"delta":{"content":"A"}}]}',
      '',
      'data: {"choices":[{"text":"B"}]}',
      'data: malformed-json',
      'data:   ',
      'data: [DONE]',
      ''
    ].join('\r\n')

    const result = parseSseLines(buffer)
    expect(result.deltas).toEqual(['A', 'B'])
    expect(result.done).toBe(true)
    expect(result.rest).toBe('')
  })

  it('marks done on finish_reason stop or length', () => {
    const buffer = 'data: {"choices":[{"delta":{"content":"完"},"finish_reason":"stop"}]}\n'
    const result = parseSseLines(buffer)
    expect(result.deltas).toEqual(['完'])
    expect(result.done).toBe(true)
  })
})

describe('parseOllamaNdjsonLines', () => {
  it('parses line-by-line JSON and handles split chunks', () => {
    const r1 = parseOllamaNdjsonLines(
      '{"message":{"content":"你好"},"done":false}\n{"message":{"con'
    )
    expect(r1.deltas).toEqual(['你好'])
    expect(r1.done).toBe(false)
    expect(r1.rest).toBe('{"message":{"con')

    const r2 = parseOllamaNdjsonLines(r1.rest + 'tent":"世界"},"done":false}\n')
    expect(r2.deltas).toEqual(['世界'])
    expect(r2.done).toBe(false)
    expect(r2.rest).toBe('')
  })

  it('detects done: true and tolerates malformed or blank lines', () => {
    const buffer = [
      '',
      '{not valid json',
      '{"response":"!","done":false}',
      '{"message":{"content":""},"done":true}',
      ''
    ].join('\n')

    const result = parseOllamaNdjsonLines(buffer)
    expect(result.deltas).toEqual(['!'])
    expect(result.done).toBe(true)
    expect(result.rest).toBe('')
  })
})
