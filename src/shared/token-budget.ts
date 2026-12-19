export type ContextBudgetLevel = 'ok' | 'warn' | 'overflow'

export interface ContextBudgetInput {
  docChars: number
  refChars: number
  maxContextChars: number
}

export interface ContextBudgetSummary {
  docChars: number
  refChars: number
  totalChars: number
  maxContextChars: number
  estimatedTokens: number
  maxEstimatedTokens: number
  usageRatio: number
  level: ContextBudgetLevel
}

const CJK_CHAR_RE = /[\u4e00-\u9fff\u3400-\u4dbf\u3000-\u303f\uff00-\uffef]/g

/**
 * Estimates LLM token count for mixed Chinese/English text without loading a heavy tokenizer.
 * Roughly: CJK characters ~1.1 tokens each, non-CJK characters ~0.28 tokens each (~3.5 chars/token).
 */
export function estimateTokenCount(text: string): number {
  if (!text) return 0
  const cjkMatches = text.match(CJK_CHAR_RE)
  const cjkCount = cjkMatches ? cjkMatches.length : 0
  const otherCount = Math.max(0, text.length - cjkCount)
  return Math.ceil(cjkCount * 1.1 + otherCount * 0.28)
}

/**
 * Computes context window usage summary and warning level from character counts.
 * - level === 'overflow' when usageRatio > 1
 * - level === 'warn' when usageRatio >= 0.8
 * - level === 'ok' otherwise
 */
export function computeContextBudget(input: ContextBudgetInput): ContextBudgetSummary {
  const docChars = Math.max(0, Math.floor(input.docChars))
  const refChars = Math.max(0, Math.floor(input.refChars))
  const maxContextChars = Math.max(1, Math.floor(input.maxContextChars))
  const totalChars = docChars + refChars
  const usageRatio = totalChars / maxContextChars

  const estimatedTokens = Math.ceil(totalChars * 0.65)
  const maxEstimatedTokens = Math.ceil(maxContextChars * 0.65)

  let level: ContextBudgetLevel = 'ok'
  if (usageRatio > 1) {
    level = 'overflow'
  } else if (usageRatio >= 0.8) {
    level = 'warn'
  }

  return {
    docChars,
    refChars,
    totalChars,
    maxContextChars,
    estimatedTokens,
    maxEstimatedTokens,
    usageRatio,
    level
  }
}
