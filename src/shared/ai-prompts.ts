import { chunkDocumentText, retrieveRelevantChunks } from './bm25'
import type { AiChatMessage, AiRewriteAction, RetrievedExcerpt } from './ipc'

export interface RewritePreset {
  action: Exclude<AiRewriteAction, 'custom'>
  label: string
  description: string
  instruction: string
}

export const REWRITE_PRESETS: readonly RewritePreset[] = [
  {
    action: 'polish',
    label: '润色',
    description: '优化用词与句式，使表达更自然流畅',
    instruction: '在不改变原意的前提下，润色以下文字，使表达更清晰、自然、流畅。'
  },
  {
    action: 'concise',
    label: '精简',
    description: '删减冗余表达，保留核心信息',
    instruction: '在不丢失关键信息的前提下，精简以下文字，去除冗余与重复表达。'
  },
  {
    action: 'expand',
    label: '扩写',
    description: '补充细节与论证，丰富段落层次',
    instruction: '围绕原有核心观点适当扩写以下文字，补充合理细节与衔接，使内容更充实。'
  },
  {
    action: 'proofread',
    label: '纠错',
    description: '修正错别字、病句与标点问题',
    instruction: '检查并修正以下文字中的错别字、语法错误和标点符号问题，尽量保留原句风格。'
  },
  {
    action: 'formal',
    label: '转公文',
    description: '改写为正式规范的公文风格，正文段落首行自动缩进两格',
    instruction:
      '将以下文字改写为正式、严谨、规范的中文公文或商务书面语，保留核心事实。每个正文段落首行使用两个全角空格（\u3000\u3000）缩进。'
  },
  {
    action: 'translate',
    label: '翻译',
    description: '中英文互译，保持语义准确自然',
    instruction: '将以下文字进行自然准确的中英互译（中文译为英文，英文译为中文）。'
  }
] as const

const REWRITE_SYSTEM_PROMPT =
  '你是一名专业文字编辑。只输出改写后的纯正文，不加客套开场白、不加解释、不加引号或额外标记。'

export function buildRewriteMessages(
  action: AiRewriteAction,
  selectedText: string,
  customInstruction?: string
): Array<{ role: 'system' | 'user' | 'assistant'; content: string }> {
  let instruction: string
  if (action === 'custom') {
    const trimmed = customInstruction?.trim()
    instruction = trimmed && trimmed.length > 0 ? trimmed : '润色并改进以下文字。'
  } else {
    const preset = REWRITE_PRESETS.find((item) => item.action === action)
    instruction = preset?.instruction ?? '润色以下文字。'
  }

  return [
    { role: 'system', content: REWRITE_SYSTEM_PROMPT },
    { role: 'user', content: `${instruction}\n\n${selectedText}` }
  ]
}

export interface BuiltChatMessages {
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>
  includedChars: number
  totalDocChars: number
  truncated: boolean
}

function trimHeadBoundary(text: string, budget: number): string {
  if (text.length <= budget) return text
  const slice = text.slice(0, budget)
  const floor = Math.floor(budget * 0.8)
  const lastBreak = Math.max(
    slice.lastIndexOf('\n\n'),
    slice.lastIndexOf('\n'),
    slice.lastIndexOf('。'),
    slice.lastIndexOf('！'),
    slice.lastIndexOf('？')
  )
  return lastBreak >= floor ? slice.slice(0, lastBreak + 1) : slice
}

function trimTailBoundary(text: string, budget: number): string {
  if (text.length <= budget) return text
  const start = Math.max(0, text.length - budget)
  const slice = text.slice(start)
  const ceiling = Math.floor(slice.length * 0.2)
  const firstCandidates = [
    slice.indexOf('\n\n'),
    slice.indexOf('\n'),
    slice.indexOf('。')
  ].filter((idx) => idx >= 0 && idx <= ceiling)
  if (firstCandidates.length === 0) return slice
  const firstBreak = Math.min(...firstCandidates)
  return slice.slice(firstBreak + 1)
}

export function buildChatMessages(
  history: AiChatMessage[],
  userInput: string,
  documentContext: string,
  maxContextChars: number,
  referenceExcerpts?: RetrievedExcerpt[]
): BuiltChatMessages {
  const safeLimit = Math.max(0, Math.floor(maxContextChars))
  const totalDocChars = documentContext.length
  const truncated = totalDocChars > safeLimit
  let includedContext = documentContext
  let noteText = `（文档共 ${totalDocChars} 字）`

  if (truncated) {
    if (safeLimit < 400) {
      includedContext = documentContext.slice(0, safeLimit)
      noteText = `（文档共 ${totalDocChars} 字，已按上限截取前 ${includedContext.length} 字）`
    } else {
      const headBudget = Math.max(120, Math.floor(safeLimit * 0.25))
      const tailBudget = Math.max(120, Math.floor(safeLimit * 0.2))
      const head = trimHeadBoundary(documentContext, headBudget)
      const tail = trimTailBoundary(
        documentContext.slice(head.length),
        Math.min(tailBudget, Math.max(0, safeLimit - head.length))
      )
      const middleEnd = totalDocChars - tail.length
      const middle = documentContext.slice(head.length, middleEnd).trim()
      const middleBudget = Math.max(0, safeLimit - head.length - tail.length - 80)

      const parts: string[] = [head]
      if (middle.length > 0 && middleBudget >= 80) {
        const chunks = chunkDocumentText('__doc__', '当前文档', middle, {
          targetChars: 450,
          overlapChars: 60
        })
        const chunkIndexById = new Map<string, number>(chunks.map((c) => [c.id, c.index]))
        const retrieved = retrieveRelevantChunks(chunks, userInput, {
          budgetChars: middleBudget
        })
        if (retrieved.excerpts.length > 0) {
          const ordered = [...retrieved.excerpts].sort(
            (a, b) => (chunkIndexById.get(a.chunkId) ?? 0) - (chunkIndexById.get(b.chunkId) ?? 0)
          )
          const middleText = ordered.map((item) => item.text).join('\n\n…\n\n')
          parts.push(`\n\n[…中间相关段落…]\n\n${middleText}`)
        }
      }
      if (tail.trim().length > 0) {
        parts.push(`\n\n[…文档结尾…]\n\n${tail}`)
      }
      const assembled = parts.join('')
      includedContext = assembled.length > safeLimit ? assembled.slice(0, safeLimit) : assembled
      noteText = `（文档共 ${totalDocChars} 字，超出当前上限，已保留开头/结尾并按问题召回相关段落，共送入 ${includedContext.length} 字）`
    }
  }
  const includedChars = includedContext.length

  const systemParts: string[] = [
    '你是 LitheDesk 的本地写作助手，请基于用户需求与当前文档内容进行清晰、准确的中文回答。'
  ]
  if (includedChars > 0) {
    systemParts.push(`当前文档上下文${noteText}：\n\n${includedContext}`)
  }

  if (referenceExcerpts && referenceExcerpts.length > 0) {
    const formattedRefs = referenceExcerpts
      .map((excerpt, idx) => {
        const location = excerpt.pageOrSection ? `（${excerpt.pageOrSection}）` : ''
        return `[参考资料 ${idx + 1}：${excerpt.fileName}]${location}\n${excerpt.text}`
      })
      .join('\n\n')
    systemParts.push(
      `引用以下参考资料时，请在回答中注明来源编号（如 [参考资料 1：文件名]）：\n\n${formattedRefs}`
    )
  }

  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: systemParts.join('\n\n') }
  ]

  for (const item of history) {
    messages.push({ role: item.role, content: item.content })
  }
  messages.push({ role: 'user', content: userInput })

  return { messages, includedChars, totalDocChars, truncated }
}

/**
 * Normalizes formal (公文) paragraph indentation by ensuring every non-empty
 * body paragraph starts with exactly two ideographic spaces (\u3000\u3000).
 * Blank lines, Markdown headings, and list items are left unindented.
 */
export function normalizeFormalParagraphIndent(text: string): string {
  const normalized = text.replace(/\r\n/g, '\n')
  return normalized
    .split('\n')
    .map((line) => {
      if (line.trim().length === 0) {
        return ''
      }
      const trimmedStart = line.replace(/^[ \t\u3000]+/, '')
      if (/^#{1,6}\s/.test(trimmedStart) || /^(?:[-*+]|\d+[.)])\s/.test(trimmedStart)) {
        return trimmedStart
      }
      return `\u3000\u3000${trimmedStart}`
    })
    .join('\n')
}

export interface WritingStyleDescription {
  label: string
  shortHint: string
  detail: string
}

/**
 * Maps a model temperature value to a plain-language Chinese writing style description.
 */
export function describeWritingStyle(temperature: number): WritingStyleDescription {
  if (temperature <= 0.35) {
    return {
      label: '严谨稳妥',
      shortHint: '表达克制准确，适合公文、报告、纠错和翻译',
      detail: '数值越低，回答越稳定保守、少自由发挥，适合需要准确规范的公文、报告、纠错和翻译场景。'
    }
  }
  if (temperature <= 0.7) {
    return {
      label: '均衡自然',
      shortHint: '兼顾准确与流畅，适合日常润色、扩写和总结',
      detail: '数值适中，在保持准确的前提下表达更自然顺畅，适合日常润色、扩写、改写和总结场景。'
    }
  }
  return {
    label: '发散有创意',
    shortHint: '用词更丰富、更有想象力，适合头脑风暴和创意写作',
    detail: '数值越高，用词和思路越多样有想象力，适合头脑风暴、故事构思和创意写作场景。'
  }
}
