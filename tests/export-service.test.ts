import { execFileSync } from 'node:child_process'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import mammoth from 'mammoth'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  exportToDocx,
  renderExportHtml,
  resolveSafeExportImage,
  stripLeadingIdeographicSpaces
} from '../src/main/export-service'
import { parseMarkdownBlocksForExport } from '../src/shared/export-templates'
import type { ExportOptions } from '../src/shared/ipc'

// 1x1 transparent PNG
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
)

describe('export-service', () => {
  let tmpDir: string
  let docPath: string
  let validImgPath: string

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lithedesk-export-test-'))
    docPath = path.join(tmpDir, 'draft.md')
    await fs.writeFile(docPath, '# 测试文档\n', 'utf8')
    validImgPath = path.join(tmpDir, 'assets', 'pixel.png')
    await fs.mkdir(path.dirname(validImgPath), { recursive: true })
    await fs.writeFile(validImgPath, TINY_PNG)
  })

  afterAll(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true })
  })

  describe('parseMarkdownBlocksForExport', () => {
    it('parses headings, paragraphs, lists, tables, images, and code blocks', () => {
      const md = [
        '# 一级标题',
        '',
        '这是一段包含 **加粗** 与 `代码` 的正文。',
        '',
        '- 列表项一',
        '- 列表项二',
        '',
        '| 科目 | 金额 |',
        '| --- | --- |',
        '| 差旅费 | 1200元 |',
        '',
        '![示意图](assets/pixel.png)',
        '',
        '```ts',
        'const ok = true',
        '```'
      ].join('\n')

      const blocks = parseMarkdownBlocksForExport(md)
      expect(blocks.map((b) => b.type)).toEqual([
        'heading',
        'paragraph',
        'list',
        'table',
        'image',
        'code'
      ])
    })
  })

  describe('resolveSafeExportImage', () => {
    it('allows valid local image inside document directory', () => {
      const res = resolveSafeExportImage('assets/pixel.png', tmpDir)
      expect(res.ok).toBe(true)
      if (res.ok) {
        expect(res.filePath).toBe(validImgPath)
        expect(res.mimeType).toBe('image/png')
      }
    })

    it('blocks path traversal (../), remote URLs, and disallowed extensions', () => {
      expect(resolveSafeExportImage('../secret.png', tmpDir).ok).toBe(false)
      expect(resolveSafeExportImage('assets/../../etc/passwd.png', tmpDir).ok).toBe(false)
      expect(resolveSafeExportImage('https://example.com/a.png', tmpDir).ok).toBe(false)
      expect(resolveSafeExportImage('data:image/png;base64,AAAA', tmpDir).ok).toBe(false)
      expect(resolveSafeExportImage('assets/script.svg', tmpDir).ok).toBe(false)
    })
  })

  describe('stripLeadingIdeographicSpaces', () => {
    it('strips leading ideographic spaces from the first text run and preserves content and other runs', () => {
      const runs = [
        { kind: 'text' as const, text: '\u3000\u3000正文开始' },
        { kind: 'bold' as const, text: '加粗内容' },
        { kind: 'text' as const, text: '\u3000保留中间空格' }
      ]
      expect(stripLeadingIdeographicSpaces(runs)).toEqual([
        { kind: 'text', text: '正文开始' },
        { kind: 'bold', text: '加粗内容' },
        { kind: 'text', text: '\u3000保留中间空格' }
      ])
    })

    it('drops a first text run that consists solely of ideographic spaces', () => {
      const runs = [
        { kind: 'text' as const, text: '\u3000\u3000' },
        { kind: 'bold' as const, text: '加粗开头' }
      ]
      expect(stripLeadingIdeographicSpaces(runs)).toEqual([{ kind: 'bold', text: '加粗开头' }])
    })
  })

  describe('renderExportHtml', () => {
    it('strips redundant leading ideographic spaces for official template but preserves them for modern report template', async () => {
      const md = '\u3000\u3000这是一段带有首行全角缩进的正文。'

      const officialHtml = await renderExportHtml(md, {
        markdown: md,
        templateId: 'official-gb9704',
        fontMode: 'open-source',
        includePageNumbers: false
      })
      expect(officialHtml).toContain('<p class="body-p">这是一段带有首行全角缩进的正文。</p>')
      expect(officialHtml).not.toContain('<p class="body-p">\u3000\u3000')

      const modernHtml = await renderExportHtml(md, {
        markdown: md,
        templateId: 'modern-report',
        fontMode: 'open-source',
        includePageNumbers: false
      })
      expect(modernHtml).toContain(
        '<p class="body-p">\u3000\u3000这是一段带有首行全角缩进的正文。</p>'
      )
    })

    it('renders GB/T 9704 margins (37mm), line-height (28pt), open-source & system font CSS, and embeds safe image', async () => {
      const md = [
        '## 一、工作要求',
        '',
        '各单位要严格执行规范。',
        '',
        '![合规图片](assets/pixel.png)',
        '![越权图片](../outside.png)'
      ].join('\n')

      const openSourceOpts: ExportOptions = {
        markdown: md,
        templateId: 'official-gb9704',
        fontMode: 'open-source',
        includePageNumbers: true,
        title: '关于推进离线办公的通知',
        documentPath: docPath
      }
      const htmlOpen = await renderExportHtml(md, openSourceOpts)
      expect(htmlOpen).toContain('37mm')
      expect(htmlOpen).toContain('28pt')
      expect(htmlOpen).toContain('Noto Serif SC')
      expect(htmlOpen).toContain('data:image/png;base64,')
      expect(htmlOpen).not.toContain('../outside.png')

      const systemOpts: ExportOptions = {
        ...openSourceOpts,
        fontMode: 'system-gb9704'
      }
      const htmlSys = await renderExportHtml(md, systemOpts)
      expect(htmlSys).toContain('方正小标宋简体')
      expect(htmlSys).toContain('仿宋_GB2312')
    })
  })

  describe('exportToDocx', () => {
    it('exports Chinese headings, body, and table intact with eastAsia font XML', async () => {
      const md = [
        '# 第一部分 总体要求',
        '',
        '坚持安全第一、预防为主的原则，全面提升综合治理能力。',
        '',
        '| 序号 | 责任部门 | 完成时限 |',
        '| --- | --- | --- |',
        '| 1 | 信息技术部 | 2026年12月 |'
      ].join('\n')

      const outPath = path.join(tmpDir, 'official.docx')
      const result = await exportToDocx(
        md,
        {
          markdown: md,
          templateId: 'official-gb9704',
          fontMode: 'system-gb9704',
          includePageNumbers: true,
          title: '工作实施方案',
          documentPath: docPath
        },
        outPath
      )

      expect(result.outputPath).toBe(outPath)
      expect(result.bytes).toBeGreaterThan(1000)

      // Reverse-verify Chinese text integrity via mammoth
      const buffer = await fs.readFile(outPath)
      const extracted = await mammoth.extractRawText({ buffer })
      expect(extracted.value).toContain('工作实施方案')
      expect(extracted.value).toContain('第一部分 总体要求')
      expect(extracted.value).toContain('坚持安全第一、预防为主的原则')
      expect(extracted.value).toContain('信息技术部')
      expect(extracted.value).toContain('2026年12月')

      // Verify eastAsia font XML attribute is present
      const docXml = execFileSync('unzip', ['-p', outPath, 'word/document.xml'], {
        encoding: 'utf8'
      })
      expect(docXml).toContain('w:eastAsia=')
      expect(docXml).toContain('仿宋_GB2312')
    })

    it('exports 10,000 Chinese characters to .docx within 3000ms', async () => {
      const sentence =
        '为贯彻落实国家信息化发展战略，切实提高机关事业单位公文处理规范化水平，特制定本操作指南。\n\n'
      // ~42 Chinese chars per sentence * 260 ~= 10,920 chars
      const longMarkdown = '# 十千字性能压测\n\n' + sentence.repeat(260)
      const outPath = path.join(tmpDir, 'perf-10k.docx')

      const start = performance.now()
      const result = await exportToDocx(
        longMarkdown,
        {
          markdown: longMarkdown,
          templateId: 'official-gb9704',
          fontMode: 'open-source',
          includePageNumbers: true,
          title: '长文档导出性能测试'
        },
        outPath
      )
      const elapsedMs = performance.now() - start

      expect(result.bytes).toBeGreaterThan(5000)
      expect(elapsedMs).toBeLessThan(3000)
    })
  })
})
