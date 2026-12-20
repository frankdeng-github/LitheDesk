import { describe, expect, it } from 'vitest'
import {
  REWRITE_PRESETS,
  buildChatMessages,
  buildRewriteMessages,
  describeWritingStyle,
  normalizeFormalParagraphIndent
} from '../src/shared/ai-prompts'

describe('REWRITE_PRESETS', () => {
  it('contains all expected preset actions with non-empty metadata', () => {
    const actions = REWRITE_PRESETS.map((p) => p.action)
    expect(actions).toEqual(['polish', 'concise', 'expand', 'proofread', 'formal', 'translate'])
    for (const preset of REWRITE_PRESETS) {
      expect(preset.label.length).toBeGreaterThan(0)
      expect(preset.description.length).toBeGreaterThan(0)
      expect(preset.instruction.length).toBeGreaterThan(0)
    }
  })

  it('requires two-ideographic-space first-line indent in formal preset', () => {
    const formal = REWRITE_PRESETS.find((p) => p.action === 'formal')
    expect(formal).toBeDefined()
    expect(formal?.description).toContain('缩进两格')
    expect(formal?.instruction).toContain('\u3000\u3000')
  })
})

describe('normalizeFormalParagraphIndent', () => {
  it('adds two ideographic spaces to a single body paragraph', () => {
    expect(normalizeFormalParagraphIndent('这是正文内容。')).toBe('\u3000\u3000这是正文内容。')
  })

  it('indents multiple paragraphs while preserving blank lines', () => {
    const input = '第一段内容。\n\n第二段内容。\n第三段内容。'
    expect(normalizeFormalParagraphIndent(input)).toBe(
      '\u3000\u3000第一段内容。\n\n\u3000\u3000第二段内容。\n\u3000\u3000第三段内容。'
    )
  })

  it('does not stack duplicate leading ideographic spaces', () => {
    expect(normalizeFormalParagraphIndent('\u3000\u3000已缩进正文。')).toBe('\u3000\u3000已缩进正文。')
    expect(normalizeFormalParagraphIndent('\u3000\u3000\u3000多余缩进正文。')).toBe(
      '\u3000\u3000多余缩进正文。'
    )
  })

  it('leaves markdown headings and list items unindented', () => {
    const input = ['# 一级标题', '正文段落。', '- 无序列表项', '1. 有序列表项'].join('\n')
    expect(normalizeFormalParagraphIndent(input)).toBe(
      ['# 一级标题', '\u3000\u3000正文段落。', '- 无序列表项', '1. 有序列表项'].join('\n')
    )
  })
})

describe('describeWritingStyle', () => {
  it('returns plain-language Chinese descriptions for low, medium, and high temperatures', () => {
    const low = describeWritingStyle(0.2)
    expect(low.label).toBe('严谨稳妥')
    expect(low.shortHint.length).toBeGreaterThan(0)
    expect(low.detail.length).toBeGreaterThan(0)

    const lowBoundary = describeWritingStyle(0.35)
    expect(lowBoundary.label).toBe('严谨稳妥')

    const mid = describeWritingStyle(0.5)
    expect(mid.label).toBe('均衡自然')
    expect(mid.shortHint.length).toBeGreaterThan(0)
    expect(mid.detail.length).toBeGreaterThan(0)

    const midBoundary = describeWritingStyle(0.7)
    expect(midBoundary.label).toBe('均衡自然')

    const high = describeWritingStyle(0.9)
    expect(high.label).toBe('发散有创意')
    expect(high.shortHint.length).toBeGreaterThan(0)
    expect(high.detail.length).toBeGreaterThan(0)
  })
})

describe('buildRewriteMessages', () => {
  it('includes strict output constraints and selected text for presets', () => {
    const messages = buildRewriteMessages('concise', '这是一段比较啰嗦的文字。')
    expect(messages).toHaveLength(2)
    expect(messages[0]?.role).toBe('system')
    expect(messages[0]?.content).toContain('只输出改写后的纯正文')
    expect(messages[1]?.role).toBe('user')
    expect(messages[1]?.content).toContain('精简')
    expect(messages[1]?.content).toContain('这是一段比较啰嗦的文字。')
  })

  it('uses custom instruction when action is custom', () => {
    const messages = buildRewriteMessages('custom', '原文内容', '改写为三点列表')
    expect(messages[0]?.role).toBe('system')
    expect(messages[0]?.content).toContain('只输出改写后的纯正文')
    expect(messages[1]?.content).toContain('改写为三点列表')
    expect(messages[1]?.content).toContain('原文内容')
  })

  it('falls back to default instruction when custom instruction is blank', () => {
    const messages = buildRewriteMessages('custom', '原文内容', '   ')
    expect(messages[1]?.content).toContain('润色并改进以下文字')
    expect(messages[1]?.content).toContain('原文内容')
  })
})

describe('buildChatMessages', () => {
  it('returns untruncated metadata when document fits within limit', () => {
    const doc = '短文档内容'
    const result = buildChatMessages(
      [{ id: '1', role: 'user', content: '上一问', createdAtMs: 1 }],
      '总结一下',
      doc,
      100
    )

    expect(result.truncated).toBe(false)
    expect(result.totalDocChars).toBe(doc.length)
    expect(result.includedChars).toBe(doc.length)
    expect(result.messages[0]?.role).toBe('system')
    expect(result.messages[0]?.content).toContain(doc)
    expect(result.messages[0]?.content).not.toContain('已按上限截取')
    expect(result.messages[1]).toEqual({ role: 'user', content: '上一问' })
    expect(result.messages[2]).toEqual({ role: 'user', content: '总结一下' })
  })

  it('truncates document context transparently when exceeding limit', () => {
    const doc = '一二三四五六七八九十'
    const result = buildChatMessages([], '概括重点', doc, 4)

    expect(result.truncated).toBe(true)
    expect(result.totalDocChars).toBe(10)
    expect(result.includedChars).toBe(4)
    expect(result.messages[0]?.content).toContain('一二三四')
    expect(result.messages[0]?.content).not.toContain('五六七八')
    expect(result.messages[0]?.content).toContain('已按上限截取前 4 字')
    expect(result.messages[1]).toEqual({ role: 'user', content: '概括重点' })
  })

  it('uses smart head + BM25 middle + tail budgeting when safeLimit >= 400 and overflows', () => {
    const head = '开头背景：项目于2026年启动。\n\n'
    const filler = '常规会议记录与日常事务进展汇总。\n\n'.repeat(40)
    const relevant = '关键指标：本次架构重构将冷启动耗时从800ms降低至240ms。\n\n'
    const tail = '结尾总结：后续重点推进跨平台稳定性验收。'
    const doc = head + filler + relevant + filler + tail

    const result = buildChatMessages([], '冷启动耗时指标是多少？', doc, 900)
    expect(result.truncated).toBe(true)
    expect(result.includedChars).toBeLessThanOrEqual(900)
    expect(result.messages[0]?.content).toContain('开头背景')
    expect(result.messages[0]?.content).toContain('240ms')
    expect(result.messages[0]?.content).toContain('结尾总结')
  })
})
