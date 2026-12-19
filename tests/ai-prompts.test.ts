import { describe, expect, it } from 'vitest'
import {
  REWRITE_PRESETS,
  buildChatMessages,
  buildRewriteMessages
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
})
