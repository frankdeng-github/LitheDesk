import { describe, expect, it } from 'vitest'
import {
  parseMarkdownToJson,
  serializeJsonToMarkdown,
  toDisplayImageUrl,
  toPortableMarkdownImageUrl
} from '@renderer/editor/markdown-codec'

describe('markdown-codec image URL conversion', () => {
  it('converts relative assets/... paths to lithe-asset://local/... and back losslessly', () => {
    const baseDir = '/home/user/docs'
    const relative = 'assets/季度报告/cover.png'

    const displayUrl = toDisplayImageUrl(relative, baseDir)
    expect(displayUrl.startsWith('lithe-asset://local/')).toBe(true)

    const portable = toPortableMarkdownImageUrl(displayUrl)
    expect(portable).toBe(relative)
  })

  it('preserves external and data URLs unchanged', () => {
    expect(toDisplayImageUrl('https://example.com/a.png', '/home/user/docs')).toBe('https://example.com/a.png')
    expect(toPortableMarkdownImageUrl('https://example.com/a.png')).toBe('https://example.com/a.png')
  })
})

describe('markdown-codec round-trip', () => {
  it('round-trips Chinese headings, bold/italic, lists, quotes, tables, and relative images', () => {
    const baseDir = '/home/user/workspace'
    const md = [
      '# 季度工作总结',
      '',
      '这是**加粗**和*斜体*的中文正文。',
      '',
      '- 条目一',
      '- 条目二',
      '',
      '> 这是一段引用文字',
      '',
      '| 项目 | 状态 |',
      '| --- | --- |',
      '| 阶段一 | 完成 |',
      '',
      '![封面图](assets/季度工作总结/cover.png)'
    ].join('\n')

    const json = parseMarkdownToJson(md, baseDir)
    expect(json.type).toBe('doc')

    const serialized = serializeJsonToMarkdown(json)
    expect(serialized).toContain('# 季度工作总结')
    expect(serialized).toContain('**加粗**')
    expect(serialized).toContain('*斜体*')
    expect(serialized).toContain('条目一')
    expect(serialized).toContain('条目二')
    expect(serialized).toContain('> 这是一段引用文字')
    expect(serialized).toContain('项目')
    expect(serialized).toContain('阶段一')
    expect(serialized).toContain('assets/季度工作总结/cover.png')
    expect(serialized).not.toContain('lithe-asset://')
  })

  it('preserves leading two-ideographic-space paragraph indentation across round-trip', () => {
    const md = '\u3000\u3000这是一段首行空两格的公文正文。\n\n\u3000\u3000第二段同样保留缩进。'
    const json = parseMarkdownToJson(md, '/home/user/workspace')
    const serialized = serializeJsonToMarkdown(json)

    expect(serialized).toContain('\u3000\u3000这是一段首行空两格的公文正文。')
    expect(serialized).toContain('\u3000\u3000第二段同样保留缩进。')
  })
})
