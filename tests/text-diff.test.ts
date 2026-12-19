import { describe, expect, it } from 'vitest'
import { computeChineseDiff, type DiffSegment } from '../src/shared/text-diff'

function reconstructOriginal(segments: DiffSegment[]): string {
  return segments
    .filter((s) => s.type === 'equal' || s.type === 'delete')
    .map((s) => s.text)
    .join('')
}

function reconstructRevised(segments: DiffSegment[]): string {
  return segments
    .filter((s) => s.type === 'equal' || s.type === 'insert')
    .map((s) => s.text)
    .join('')
}

describe('computeChineseDiff', () => {
  it('handles Chinese character-level diff', () => {
    const original = '今天天气真好'
    const revised = '今天心情非常好'
    const segments = computeChineseDiff(original, revised)

    expect(reconstructOriginal(segments)).toBe(original)
    expect(reconstructRevised(segments)).toBe(revised)
    expect(segments).toEqual([
      { type: 'equal', text: '今天' },
      { type: 'delete', text: '天气真' },
      { type: 'insert', text: '心情非常' },
      { type: 'equal', text: '好' }
    ])
  })

  it('handles English word-level diff', () => {
    const original = 'hello brave world'
    const revised = 'hello new world'
    const segments = computeChineseDiff(original, revised)

    expect(reconstructOriginal(segments)).toBe(original)
    expect(reconstructRevised(segments)).toBe(revised)
    expect(segments).toEqual([
      { type: 'equal', text: 'hello ' },
      { type: 'delete', text: 'brave' },
      { type: 'insert', text: 'new' },
      { type: 'equal', text: ' world' }
    ])
  })

  it('handles identical texts', () => {
    expect(computeChineseDiff('相同文本内容', '相同文本内容')).toEqual([
      { type: 'equal', text: '相同文本内容' }
    ])
  })

  it('handles empty texts', () => {
    expect(computeChineseDiff('', '')).toEqual([])
    expect(computeChineseDiff('', '新增内容')).toEqual([{ type: 'insert', text: '新增内容' }])
    expect(computeChineseDiff('被删内容', '')).toEqual([{ type: 'delete', text: '被删内容' }])
  })

  it('falls back to O(N) prefix/suffix diff on huge texts without timing out', () => {
    const prefix = '开头'.repeat(50)
    const suffix = '结尾'.repeat(50)
    // Mid lengths > sqrt(600_000) (~775) trigger MAX_LCS_CELLS fallback.
    const original = prefix + '甲'.repeat(1200) + suffix
    const revised = prefix + '乙'.repeat(1200) + suffix

    const start = Date.now()
    const segments = computeChineseDiff(original, revised)
    const elapsed = Date.now() - start

    expect(elapsed).toBeLessThan(1000)
    expect(reconstructOriginal(segments)).toBe(original)
    expect(reconstructRevised(segments)).toBe(revised)
    expect(segments).toEqual([
      { type: 'equal', text: prefix },
      { type: 'delete', text: '甲'.repeat(1200) },
      { type: 'insert', text: '乙'.repeat(1200) },
      { type: 'equal', text: suffix }
    ])
  })
})
