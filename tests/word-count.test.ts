import { describe, expect, it } from 'vitest'
import { countChineseDocumentStats } from '@shared/word-count'

describe('countChineseDocumentStats', () => {
  it('returns zeros for empty text', () => {
    expect(countChineseDocumentStats('')).toEqual({
      cjkChars: 0,
      latinWords: 0,
      totalWords: 0,
      nonWhitespaceChars: 0,
      estimatedReadMinutes: 0
    })
  })

  it('counts mixed Chinese, English, punctuation, and Markdown syntax accurately', () => {
    const sample = '# 标题测试\n\n你好世界！这是一个 **Markdown** 文档，包含 `v2.0` 和 AI-powered 功能。'
    const stats = countChineseDocumentStats(sample)
    // CJK chars: 标题测试(4) + 你好世界(4) + 这是一个(4) + 文档(2) + 包含(2) + 和(1) + 功能(2) = 19
    expect(stats.cjkChars).toBe(19)
    // Latin/numeric tokens: Markdown, v2, 0, AI-powered => 4
    expect(stats.latinWords).toBe(4)
    expect(stats.totalWords).toBe(23)
    expect(stats.nonWhitespaceChars).toBeGreaterThan(stats.cjkChars)
    expect(stats.estimatedReadMinutes).toBe(1)
  })

  it('computes stats and read minutes for a 10,000-character Chinese document', () => {
    const longDoc = '中文测试文字内容标点'.repeat(1000) // 10,000 CJK chars
    const stats = countChineseDocumentStats(longDoc)
    expect(stats.cjkChars).toBe(10000)
    expect(stats.latinWords).toBe(0)
    expect(stats.totalWords).toBe(10000)
    expect(stats.nonWhitespaceChars).toBe(10000)
    expect(stats.estimatedReadMinutes).toBe(25)
  })
})
