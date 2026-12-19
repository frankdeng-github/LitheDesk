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
    description: '改写为正式、规范的书面公文风格',
    instruction: '将以下文字改写为正式、严谨、规范的中文公文或商务书面语，保留核心事实。'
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
  const includedContext = truncated ? documentContext.slice(0, safeLimit) : documentContext
  const includedChars = includedContext.length

  const systemParts: string[] = [
    '你是 LitheDesk 的本地写作助手，请基于用户需求与当前文档内容进行清晰、准确的中文回答。'
  ]
  if (includedChars > 0) {
    const note = truncated
      ? `（文档共 ${totalDocChars} 字，已按上限截取前 ${includedChars} 字）`
      : `（文档共 ${totalDocChars} 字）`
    systemParts.push(`当前文档上下文${note}：\n\n${includedContext}`)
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
