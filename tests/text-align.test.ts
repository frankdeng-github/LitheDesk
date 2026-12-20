import { describe, expect, it } from 'vitest'
import {
  parseMarkdownToJson,
  serializeJsonToMarkdown
} from '../src/renderer/src/editor/markdown-codec'
import { parseMarkdownBlocksForExport } from '../src/shared/export-templates'
import { renderExportHtml } from '../src/main/export-service'

describe('markdown-codec alignment round-trip', () => {
  it('keeps default left-aligned markdown pure without HTML wrappers', () => {
    const md = '# 标题\n\n普通左对齐正文段落。'
    const json = parseMarkdownToJson(md)
    const out = serializeJsonToMarkdown(json)
    expect(out).not.toContain('<div align=')
    expect(out).toContain('# 标题')
    expect(out).toContain('普通左对齐正文段落。')
  })

  it('round-trips centered, right, and justified headings and paragraphs', () => {
    const md = [
      '<div align="center">',
      '',
      '# 汇报主标题',
      '',
      '</div>',
      '',
      '<div align="right">',
      '',
      '2026年12月20日',
      '',
      '</div>',
      '',
      '<div align="justify">',
      '',
      '这是一段两端对齐的正文内容。',
      '',
      '</div>'
    ].join('\n')

    const json = parseMarkdownToJson(md)
    expect(json.content?.[0]?.attrs?.textAlign).toBe('center')
    expect(json.content?.[1]?.attrs?.textAlign).toBe('right')
    expect(json.content?.[2]?.attrs?.textAlign).toBe('justify')

    const serialized = serializeJsonToMarkdown(json)
    expect(serialized).toContain('<div align="center">\n\n# 汇报主标题\n\n</div>')
    expect(serialized).toContain('<div align="right">\n\n2026年12月20日\n\n</div>')
    expect(serialized).toContain('<div align="justify">\n\n这是一段两端对齐的正文内容。\n\n</div>')
  })

  it('parses single-line HTML align tags and leaves fenced code blocks untouched', () => {
    const md = [
      '<p align="center">单行居中</p>',
      '',
      '<h2 style="text-align: right">右对齐二级标题</h2>',
      '',
      '```html',
      '<div align="center">代码里的示例不要解析</div>',
      '```'
    ].join('\n')

    const json = parseMarkdownToJson(md)
    expect(json.content?.[0]?.attrs?.textAlign).toBe('center')
    expect(json.content?.[1]?.type).toBe('heading')
    expect(json.content?.[1]?.attrs?.textAlign).toBe('right')
    expect(json.content?.[2]?.type).toBe('codeBlock')
    expect(json.content?.[2]?.content?.[0]?.text).toContain('<div align="center">')
  })
})

describe('markdown-codec CJK bold flanking fix', () => {
  it('converts bold wrapped around CJK quotes/brackets into bold marks', () => {
    const md = [
      '进一步提出**“完善舆论引导机制和舆论应对协同机制”**。',
      '参考**《测试规范》**说明，支持**（核心）**与**「快捷」**。',
      '行内代码 `**“代码”**` 与转义 \\*\\*“文字”\\*\\* 保持原样。'
    ].join('\n\n')

    const json = parseMarkdownToJson(md)
    const p1 = json.content?.[0]?.content ?? []
    expect(p1.some((n) => n.marks?.some((m) => m.type === 'bold') && n.text === '“完善舆论引导机制和舆论应对协同机制”')).toBe(
      true
    )

    const p2 = json.content?.[1]?.content ?? []
    expect(p2.some((n) => n.marks?.some((m) => m.type === 'bold') && n.text === '《测试规范》')).toBe(true)
    expect(p2.some((n) => n.marks?.some((m) => m.type === 'bold') && n.text === '（核心）')).toBe(true)
    expect(p2.some((n) => n.marks?.some((m) => m.type === 'bold') && n.text === '「快捷」')).toBe(true)

    const p3 = json.content?.[2]?.content ?? []
    expect(p3.some((n) => n.marks?.some((m) => m.type === 'code') && n.text === '**“代码”**')).toBe(true)
    expect(p3.some((n) => n.text?.includes('**“文字”**') && !n.marks?.some((m) => m.type === 'bold'))).toBe(
      true
    )
  })
})

describe('export alignment support', () => {
  it('parses aligned blocks and table column alignments and omits indent on centered/right GB9704 paragraphs', async () => {
    const md = [
      '<div align="center">',
      '',
      '## 居中副标题',
      '',
      '</div>',
      '',
      '<div align="right">',
      '',
      '\u3000\u30002026年12月20日',
      '',
      '</div>',
      '',
      '| 左列 | 中列 | 右列 |',
      '| :--- | :---: | ---: |',
      '| a | b | 100 |'
    ].join('\n')

    const blocks = parseMarkdownBlocksForExport(md)
    expect(blocks[0]?.type === 'heading' && blocks[0].align).toBe('center')
    expect(blocks[1]?.type === 'paragraph' && blocks[1].align).toBe('right')
    expect(blocks[2]?.type === 'table' && blocks[2].alignments).toEqual(['left', 'center', 'right'])

    const html = await renderExportHtml(md, {
      markdown: md,
      templateId: 'official-gb9704',
      fontMode: 'open-source',
      includePageNumbers: false
    })
    expect(html).toContain('<h2 style="text-align: center">居中副标题</h2>')
    expect(html).toContain('style="text-align: right; text-indent: 0;"')
    expect(html).toContain('<th style="text-align: center">中列</th>')
    expect(html).toContain('<td style="text-align: right">100</td>')
  })
})
