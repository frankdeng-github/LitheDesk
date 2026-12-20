import { describe, expect, it } from 'vitest'
import {
  OLLAMA_AUTO_CAP_TOKENS,
  computeContextBudget,
  estimateTokenCount,
  formatTokenCount,
  inferModelContextWindowTokens,
  resolveEffectiveContextBudget
} from '../src/shared/token-budget'

describe('token-budget', () => {
  describe('estimateTokenCount', () => {
    it('returns 0 for empty string', () => {
      expect(estimateTokenCount('')).toBe(0)
    })

    it('estimates higher token density for CJK text than ASCII text of same length', () => {
      const cjk = '中华人民共和国国家标准公文格式规范说明文档内容'
      const ascii = 'abcdefghijklmnopqrstuvwxyz'
      expect(cjk.length).toBeLessThan(ascii.length)
      expect(estimateTokenCount(cjk)).toBeGreaterThan(estimateTokenCount(ascii))
    })

    it('estimates mixed Chinese and English text reasonably', () => {
      const tokens = estimateTokenCount('LitheDesk 支持 GB/T 9704 排版导出。')
      expect(tokens).toBeGreaterThan(0)
      expect(tokens).toBeLessThan(100)
    })
  })

  describe('computeContextBudget', () => {
    it('returns ok level when usageRatio is below 0.8', () => {
      const summary = computeContextBudget({
        docChars: 500,
        refChars: 299,
        maxContextChars: 1000
      })
      expect(summary.totalChars).toBe(799)
      expect(summary.usageRatio).toBeCloseTo(0.799, 5)
      expect(summary.level).toBe('ok')
      expect(summary.estimatedTokens).toBe(Math.ceil(799 * 0.65))
      expect(summary.maxEstimatedTokens).toBe(Math.ceil(1000 * 0.65))
    })

    it('returns warn level at exactly 0.8 and at 1.0 boundary', () => {
      const atEighty = computeContextBudget({
        docChars: 500,
        refChars: 300,
        maxContextChars: 1000
      })
      expect(atEighty.usageRatio).toBeCloseTo(0.8, 5)
      expect(atEighty.level).toBe('warn')

      const atHundred = computeContextBudget({
        docChars: 600,
        refChars: 400,
        maxContextChars: 1000
      })
      expect(atHundred.usageRatio).toBe(1)
      expect(atHundred.level).toBe('warn')
    })

    it('returns overflow level when usageRatio exceeds 1.0', () => {
      const over = computeContextBudget({
        docChars: 600,
        refChars: 401,
        maxContextChars: 1000
      })
      expect(over.totalChars).toBe(1001)
      expect(over.usageRatio).toBeGreaterThan(1)
      expect(over.level).toBe('overflow')
    })

    it('clamps negative inputs and guards maxContextChars >= 1', () => {
      const safe = computeContextBudget({
        docChars: -10,
        refChars: -5,
        maxContextChars: 0
      })
      expect(safe.docChars).toBe(0)
      expect(safe.refChars).toBe(0)
      expect(safe.totalChars).toBe(0)
      expect(safe.maxContextChars).toBe(1)
      expect(safe.level).toBe('ok')
    })
  })

  describe('inferModelContextWindowTokens & resolveEffectiveContextBudget', () => {
    it('infers sensible cloud defaults and caps local Ollama in auto mode', () => {
      expect(inferModelContextWindowTokens('openai-compatible', 'gemini-2.5-flash').effectiveTokens).toBe(
        1_000_000
      )
      expect(inferModelContextWindowTokens('openai-compatible', 'claude-3-7-sonnet').effectiveTokens).toBe(
        200_000
      )
      expect(inferModelContextWindowTokens('openai-compatible', 'deepseek-chat').effectiveTokens).toBe(
        128_000
      )
      const ollamaCapped = inferModelContextWindowTokens('ollama', 'qwen2.5:7b', 131072)
      expect(ollamaCapped.detectedTokens).toBe(131072)
      expect(ollamaCapped.effectiveTokens).toBe(OLLAMA_AUTO_CAP_TOKENS)
      expect(ollamaCapped.cappedForLocalVram).toBe(true)
    })

    it('honors manual contextWindowTokens override and formats labels cleanly', () => {
      const resolved = resolveEffectiveContextBudget(
        {
          provider: 'ollama',
          model: 'qwen2.5:7b',
          contextWindowTokens: 65536,
          maxDocumentContextChars: 12000
        },
        131072
      )
      expect(resolved.isAuto).toBe(false)
      expect(resolved.tokens).toBe(65536)
      expect(resolved.cappedForLocalVram).toBe(false)

      expect(formatTokenCount(1_000_000)).toBe('1M')
      expect(formatTokenCount(131072)).toBe('128K')
      expect(formatTokenCount(32768)).toBe('32K')
      expect(formatTokenCount(8944)).toBe('8944')
    })
  })
})
