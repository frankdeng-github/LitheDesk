import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Document, Packer, Paragraph, TextRun } from 'docx'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createReferenceManager, parseReferenceFile } from '../src/main/reference-service'

/**
 * Builds a minimal valid PDF 1.4 buffer with optional ASCII text stream.
 * Constructed purely in memory so no binary fixture files are committed.
 */
function buildMinimalPdf(textLines: string[] = []): Buffer {
  const objects: string[] = []
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')
  objects.push('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n')

  if (textLines.length === 0) {
    objects.push(
      '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>\nendobj\n'
    )
  } else {
    const contentLines = [
      'BT',
      '/F1 12 Tf',
      '72 750 Td',
      ...textLines.map((line, i) => {
        const escaped = line.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
        return i === 0 ? `(${escaped}) Tj` : `0 -16 Td (${escaped}) Tj`
      }),
      'ET'
    ].join('\n')
    const contentLen = Buffer.byteLength(contentLines, 'latin1')
    objects.push(
      '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n'
    )
    objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n')
    objects.push(
      `5 0 obj\n<< /Length ${contentLen} >>\nstream\n${contentLines}\nendstream\nendobj\n`
    )
  }

  let body = '%PDF-1.4\n'
  const offsets: number[] = [0]
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, 'latin1'))
    body += obj
  }

  const xrefOffset = Buffer.byteLength(body, 'latin1')
  body += `xref\n0 ${offsets.length}\n`
  body += '0000000000 65535 f \n'
  for (let i = 1; i < offsets.length; i++) {
    body += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }
  body += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  return Buffer.from(body, 'latin1')
}

describe('reference-service', () => {
  let tmpDir: string
  let txtPath: string
  let docxPath: string
  let textPdfPath: string
  let scannedPdfPath: string

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lithedesk-ref-test-'))

    // 1. Real Chinese .txt file
    txtPath = path.join(tmpDir, 'policy.txt')
    await fs.writeFile(
      txtPath,
      '关于加强数字化办公安全的通知：各业务部门须统一使用内网离线文档工具，严禁上传涉密材料至外部云端。',
      'utf8'
    )

    // 2. Real Chinese .docx file generated via docx library
    docxPath = path.join(tmpDir, 'report.docx')
    const doc = new Document({
      sections: [
        {
          children: [
            new Paragraph({
              children: [new TextRun({ text: '年度安全检查报告', bold: true })]
            }),
            new Paragraph({
              children: [
                new TextRun(
                  '专项整改措施：针对配电室巡检记录缺失问题，责任科室需在五个工作日内完成台账补录与复核。'
                )
              ]
            })
          ]
        }
      ]
    })
    const docxBuffer = await Packer.toBuffer(doc)
    await fs.writeFile(docxPath, docxBuffer)

    // 3. Minimal valid text PDF (>= 30 non-whitespace chars so not flagged as scanned)
    textPdfPath = path.join(tmpDir, 'standard.pdf')
    const textPdf = buildMinimalPdf([
      'LitheDesk offline reference verification document.',
      'This PDF contains sufficient selectable text content for parsing.'
    ])
    await fs.writeFile(textPdfPath, textPdf)

    // 4. Minimal valid blank/scanned PDF (0 chars extracted)
    scannedPdfPath = path.join(tmpDir, 'scanned.pdf')
    await fs.writeFile(scannedPdfPath, buildMinimalPdf([]))
  })

  afterAll(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true })
  })

  it('parses Chinese .txt reference file', async () => {
    const parsed = await parseReferenceFile(txtPath)
    expect(parsed.kind).toBe('txt')
    expect(parsed.fileName).toBe('policy.txt')
    expect(parsed.text).toContain('数字化办公安全')
    expect(parsed.isLikelyScannedPdf).toBe(false)
    expect(parsed.charCount).toBeGreaterThan(20)
  })

  it('parses real Chinese .docx reference file via mammoth', async () => {
    const parsed = await parseReferenceFile(docxPath)
    expect(parsed.kind).toBe('docx')
    expect(parsed.fileName).toBe('report.docx')
    expect(parsed.text).toContain('年度安全检查报告')
    expect(parsed.text).toContain('配电室巡检记录')
    expect(parsed.isLikelyScannedPdf).toBe(false)
  })

  it('parses minimal valid text PDF without scanned warning', async () => {
    const parsed = await parseReferenceFile(textPdfPath)
    expect(parsed.kind).toBe('pdf')
    expect(parsed.pageCount).toBe(1)
    expect(parsed.text).toContain('LitheDesk offline reference')
    expect(parsed.isLikelyScannedPdf).toBe(false)
    expect(parsed.warning).toBeUndefined()
  })

  it('flags blank/scanned PDF with isLikelyScannedPdf and Chinese warning', async () => {
    const parsed = await parseReferenceFile(scannedPdfPath)
    expect(parsed.kind).toBe('pdf')
    expect(parsed.pageCount).toBe(1)
    expect(parsed.isLikelyScannedPdf).toBe(true)
    expect(parsed.warning).toContain('疑似扫描版图片 PDF')
    expect(parsed.warning).toContain('OCR')
  })

  it('rejects unsupported file extensions', async () => {
    await expect(parseReferenceFile(path.join(tmpDir, 'bad.exe'))).rejects.toThrow(
      '不支持的参考资料格式'
    )
  })

  it('switches between direct and bm25 retrieval modes in reference manager', async () => {
    const manager = createReferenceManager()
    const summaries = await manager.addPaths([txtPath, docxPath, scannedPdfPath])
    expect(summaries).toHaveLength(3)

    const scanned = summaries.find((s) => s.fileName === 'scanned.pdf')
    expect(scanned?.isLikelyScannedPdf).toBe(true)
    expect(scanned?.enabled).toBe(false)

    // Large budget -> direct mode
    const directRes = manager.retrieve('配电室巡检', 5000)
    expect(directRes.mode).toBe('direct')
    expect(directRes.excerpts.length).toBeGreaterThanOrEqual(2)

    // Tight budget -> bm25 mode, ranks matching docx chunk first
    const bm25Res = manager.retrieve('配电室巡检 台账补录', 60)
    expect(bm25Res.mode).toBe('bm25')
    expect(bm25Res.excerpts).toHaveLength(1)
    expect(bm25Res.excerpts[0]?.fileName).toBe('report.docx')
    expect(bm25Res.usedChars).toBeLessThanOrEqual(60)

    // Toggle off report.docx and verify it is excluded
    const reportSummary = summaries.find((s) => s.fileName === 'report.docx')!
    manager.toggle(reportSummary.id, false)
    const afterToggle = manager.retrieve('配电室巡检', 5000)
    expect(afterToggle.excerpts.every((e) => e.fileName !== 'report.docx')).toBe(true)

    // Remove and verify list shrinkage
    const afterRemove = manager.remove(reportSummary.id)
    expect(afterRemove).toHaveLength(2)
  })
})
