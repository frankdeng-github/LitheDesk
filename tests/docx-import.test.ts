import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  AlignmentType,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun
} from 'docx'
import { afterEach, describe, expect, it } from 'vitest'
import {
  htmlToGfmMarkdown,
  importDocxForPreview,
  materializeDocxToMarkdown,
  resolveUniqueSiblingMarkdownPath
} from '../src/main/docx-import-service'
import { scanWorkspaceTree } from '../src/main/workspace-service'

const tempDirs: string[] = []

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true })
    }
  }
})

// 1x1 transparent PNG
const ONE_PX_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
)

describe('htmlToGfmMarkdown', () => {
  it('converts headings, inline styles, links, bookmarks, entities, lists, and tables', () => {
    const html = [
      '<h1><a id="_Toc1"></a>测试报告 &amp; 说明</h1>',
      '<p>这是<strong>加粗</strong>和<em>斜体</em>以及<a href="https://example.com">链接</a>。</p>',
      '<ul><li>第一项<ul><li>子项 A</li></ul></li><li>第二项</li></ul>',
      '<table><tr><th>字段</th><th>说明</th></tr><tr><td>A | B</td><td><p>第一行</p><p>第二行</p></td></tr></table>'
    ].join('')

    const md = htmlToGfmMarkdown(html)
    expect(md).toContain('# 测试报告 & 说明')
    expect(md).toContain('**加粗**')
    expect(md).toContain('*斜体*')
    expect(md).toContain('[链接](https://example.com)')
    expect(md).not.toContain('_Toc1')
    expect(md).toContain('- 第一项')
    expect(md).toContain('  - 子项 A')
    expect(md).toContain('| 字段 | 说明 |')
    expect(md).toContain('| --- | --- |')
    expect(md).toContain('| A \\| B | 第一行<br>第二行 |')
  })
})

describe('resolveUniqueSiblingMarkdownPath', () => {
  it('avoids overwriting an existing sibling markdown file', async () => {
    const existing = new Set(['/docs/report.md', '/docs/report (2).md'])
    const result = await resolveUniqueSiblingMarkdownPath('/docs/report.docx', async (p) =>
      existing.has(p)
    )
    expect(result.existingSiblingMarkdownPath).toBe('/docs/report.md')
    expect(result.suggestedMarkdownPath).toBe('/docs/report (3).md')
  })
})

describe('docx preview & materialization lifecycle', () => {
  it('previews without polluting workspace and materializes assets on save', async () => {
    const workspaceDir = await makeTempDir('lithedesk-docx-ws-')
    const cacheDir = await makeTempDir('lithedesk-docx-cache-')
    const docxPath = path.join(workspaceDir, 'report.docx')
    const existingMdPath = path.join(workspaceDir, 'report.md')
    await fs.writeFile(existingMdPath, '# 旧版本', 'utf8')

    const doc = new Document({
      sections: [
        {
          children: [
            new Paragraph({ text: '升级说明', heading: HeadingLevel.HEADING_1 }),
            new Paragraph({
              children: [new TextRun({ text: '核心正文内容', bold: true })]
            }),
            new Paragraph({
              children: [
                new ImageRun({
                  type: 'png',
                  data: ONE_PX_PNG,
                  transformation: { width: 10, height: 10 }
                })
              ]
            }),
            new Table({
              rows: [
                new TableRow({
                  children: [
                    new TableCell({ children: [new Paragraph('模块')] }),
                    new TableCell({ children: [new Paragraph('状态')] })
                  ]
                }),
                new TableRow({
                  children: [
                    new TableCell({ children: [new Paragraph('导出')] }),
                    new TableCell({ children: [new Paragraph('完成')] })
                  ]
                })
              ]
            })
          ]
        }
      ]
    })

    const originalBuffer = await Packer.toBuffer(doc)
    await fs.writeFile(docxPath, originalBuffer)

    // Preview must not create any new files in workspaceDir
    const preview = await importDocxForPreview(docxPath, cacheDir)
    expect(preview.markdown).toContain('# 升级说明')
    expect(preview.markdown).toContain('**核心正文内容**')
    expect(preview.markdown).toContain('| 模块 | 状态 |')
    expect(preview.imageCount).toBe(1)
    expect(preview.markdown).toContain('lithe-asset://local/')

    const wsEntriesAfterPreview = await fs.readdir(workspaceDir)
    expect(wsEntriesAfterPreview.sort()).toEqual(['report.docx', 'report.md'])

    // Materializing creates report (2).md and copies images into assets/
    const saved = await materializeDocxToMarkdown(docxPath, preview.markdown, cacheDir)
    expect(saved.ok).toBe(true)
    expect(saved.name).toBe('report (2).md')
    expect(saved.content).toContain('assets/')
    expect(saved.content).not.toContain(cacheDir)
    expect(Object.keys(saved.rewrittenImages ?? {})).toHaveLength(1)

    // Original files remain intact
    expect(await fs.readFile(existingMdPath, 'utf8')).toBe('# 旧版本')
    expect(await fs.readFile(docxPath)).toEqual(originalBuffer)
  })
})

describe('docx alignment import', () => {
  it('preserves Word paragraph and table cell alignments without leaking internal markers', async () => {
    const dir = await makeTempDir('lithedesk-docx-align-')
    const cacheDir = await makeTempDir('lithedesk-docx-align-cache-')
    const docxPath = path.join(dir, 'aligned.docx')

    const doc = new Document({
      sections: [
        {
          children: [
            new Paragraph({
              text: '居中主标题',
              heading: HeadingLevel.HEADING_1,
              alignment: AlignmentType.CENTER
            }),
            new Paragraph({
              text: '右对齐落款',
              alignment: AlignmentType.RIGHT
            }),
            new Paragraph({
              text: '两端对齐正文',
              alignment: AlignmentType.BOTH
            }),
            new Table({
              rows: [
                new TableRow({
                  children: [
                    new TableCell({ children: [new Paragraph({ text: '项目' })] }),
                    new TableCell({
                      children: [new Paragraph({ text: '数值', alignment: AlignmentType.CENTER })]
                    })
                  ]
                })
              ]
            })
          ]
        }
      ]
    })

    await fs.writeFile(docxPath, await Packer.toBuffer(doc))
    const preview = await importDocxForPreview(docxPath, cacheDir)
    expect(preview.markdown).not.toContain('@@LITHE_ALIGN:')
    expect(preview.markdown).toContain('<div align="center">')
    expect(preview.markdown).toContain('# 居中主标题')
    expect(preview.markdown).toContain('<div align="right">')
    expect(preview.markdown).toContain('右对齐落款')
    expect(preview.markdown).toContain('<div align="justify">')
    expect(preview.markdown).toContain('| --- | :---: |')
  })
})

describe('scanWorkspaceTree with .docx', () => {
  it('lists .docx files and ignores Word ~$ lock files', async () => {
    const dir = await makeTempDir('lithedesk-scan-docx-')
    await fs.writeFile(path.join(dir, 'a.md'), '# A', 'utf8')
    await fs.writeFile(path.join(dir, 'b.docx'), 'fake', 'utf8')
    await fs.writeFile(path.join(dir, '~$b.docx'), 'lock', 'utf8')

    const tree = await scanWorkspaceTree(dir)
    expect(tree.map((e) => e.name)).toEqual(['a.md', 'b.docx'])
  })
})
