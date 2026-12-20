import type { AiProviderMode, AiSettings } from './ipc'

export type ContextBudgetLevel = 'ok' | 'warn' | 'overflow'

export const LEGACY_DEFAULT_MAX_CONTEXT_CHARS = 12000
export const OLLAMA_AUTO_CAP_TOKENS = 32_000
export const DEFAULT_CLOUD_CONTEXT_TOKENS = 128_000
export const MIN_CONTEXT_WINDOW_TOKENS = 2048
export const MAX_CONTEXT_WINDOW_TOKENS = 2_000_000

export interface ContextWindowPreset {
  value: number | null
  label: string
}

export const CONTEXT_WINDOW_PRESETS: readonly ContextWindowPreset[] = [
  { value: null, label: '自动跟随模型' },
  { value: 8192, label: '8K' },
  { value: 32768, label: '32K' },
  { value: 65536, label: '64K' },
  { value: 131072, label: '128K' },
  { value: 262144, label: '256K' },
  { value: 1000000, label: '1M' }
] as const

export interface InferredModelContext {
  detectedTokens: number | null
  effectiveTokens: number
  source: 'reported' | 'inferred' | 'default'
  cappedForLocalVram: boolean
}

export interface EffectiveContextBudget {
  tokens: number
  maxChars: number
  isAuto: boolean
  source: 'manual' | 'reported' | 'inferred' | 'default'
  detectedTokens: number | null
  cappedForLocalVram: boolean
}

export function inferModelContextWindowTokens(
  provider: AiProviderMode,
  modelId: string,
  reportedTokens?: number | null
): InferredModelContext {
  const validReported =
    typeof reportedTokens === 'number' &&
    Number.isFinite(reportedTokens) &&
    reportedTokens >= MIN_CONTEXT_WINDOW_TOKENS
      ? Math.round(reportedTokens)
      : null

  if (provider === 'ollama') {
    if (validReported !== null) {
      return {
        detectedTokens: validReported,
        effectiveTokens: Math.min(validReported, OLLAMA_AUTO_CAP_TOKENS),
        source: 'reported',
        cappedForLocalVram: validReported > OLLAMA_AUTO_CAP_TOKENS
      }
    }
    return {
      detectedTokens: null,
      effectiveTokens: OLLAMA_AUTO_CAP_TOKENS,
      source: 'default',
      cappedForLocalVram: false
    }
  }

  if (validReported !== null) {
    return {
      detectedTokens: validReported,
      effectiveTokens: validReported,
      source: 'reported',
      cappedForLocalVram: false
    }
  }

  const lower = (modelId || '').toLowerCase()
  if (/gemini|gpt-4\.1|qwen[-_.\s]*long|minimax/.test(lower)) {
    return {
      detectedTokens: null,
      effectiveTokens: 1_000_000,
      source: 'inferred',
      cappedForLocalVram: false
    }
  }
  if (/claude/.test(lower)) {
    return {
      detectedTokens: null,
      effectiveTokens: 200_000,
      source: 'inferred',
      cappedForLocalVram: false
    }
  }
  if (/deepseek|qwen|gpt-4o|gpt-5|\bo[134]\b|kimi|moonshot|glm-4|llama-?3\.[123]|mistral|grok/.test(lower)) {
    return {
      detectedTokens: null,
      effectiveTokens: 128_000,
      source: 'inferred',
      cappedForLocalVram: false
    }
  }

  return {
    detectedTokens: null,
    effectiveTokens: DEFAULT_CLOUD_CONTEXT_TOKENS,
    source: 'default',
    cappedForLocalVram: false
  }
}

export function resolveEffectiveContextBudget(
  aiSettings:
    | Pick<AiSettings, 'provider' | 'model' | 'contextWindowTokens' | 'maxDocumentContextChars'>
    | null
    | undefined,
  detectedModelTokens?: number | null
): EffectiveContextBudget {
  const manual = aiSettings?.contextWindowTokens
  if (
    typeof manual === 'number' &&
    Number.isFinite(manual) &&
    manual >= MIN_CONTEXT_WINDOW_TOKENS
  ) {
    const tokens = Math.min(MAX_CONTEXT_WINDOW_TOKENS, Math.round(manual))
    return {
      tokens,
      maxChars: Math.max(1000, Math.floor(tokens / 0.65)),
      isAuto: false,
      source: 'manual',
      detectedTokens:
        typeof detectedModelTokens === 'number' && Number.isFinite(detectedModelTokens)
          ? Math.round(detectedModelTokens)
          : null,
      cappedForLocalVram: false
    }
  }

  const provider: AiProviderMode = aiSettings?.provider ?? 'openai-compatible'
  const model = aiSettings?.model ?? ''
  const inferred = inferModelContextWindowTokens(provider, model, detectedModelTokens)
  return {
    tokens: inferred.effectiveTokens,
    maxChars: Math.max(1000, Math.floor(inferred.effectiveTokens / 0.65)),
    isAuto: true,
    source: inferred.source,
    detectedTokens: inferred.detectedTokens,
    cappedForLocalVram: inferred.cappedForLocalVram
  }
}

const EXACT_BINARY_K_LABELS = new Map<number, string>([
  [8192, '8K'],
  [16384, '16K'],
  [32768, '32K'],
  [65536, '64K'],
  [131072, '128K'],
  [262144, '256K'],
  [524288, '512K']
])

export function formatTokenCount(tokens: number): string {
  const safe = Math.max(0, Math.round(tokens))
  if (safe === 1_000_000 || safe === 1_048_576) {
    return '1M'
  }
  if (safe >= 1_000_000) {
    const m = safe / 1_000_000
    return Number.isInteger(m) ? `${m}M` : `${m.toFixed(1).replace(/\.0$/, '')}M`
  }
  const binaryLabel = EXACT_BINARY_K_LABELS.get(safe)
  if (binaryLabel) return binaryLabel
  if (safe >= 10_000) {
    return `${Math.round(safe / 1000)}K`
  }
  return String(safe)
}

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
