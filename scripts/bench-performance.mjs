import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { promisify } from 'node:util'
import { Document, ImageRun, Packer, Paragraph, TextRun } from 'docx'

const execFileAsync = promisify(execFile)

const BUDGETS = {
  coldStartMs: 2500,
  rssMb: 350,
  atomicWriteMs: 50,
  docxExportMs: 3000,
  bm25IndexAndQueryMs: 1500,
  paragraphDiffMs: 16
}

// Valid minimal 1x1 PNG buffer
const TINY_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
)

function stats(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const median =
    sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
  return {
    min: sorted[0],
    median,
    max: sorted[sorted.length - 1]
  }
}

function fmtMs(value) {
  return `${value.toFixed(2)}ms`
}

function fmtMb(value) {
  return `${value.toFixed(1)}MB`
}

function generateChineseText(targetChars) {
  const seed =
    '轻墨桌面端致力于提供流畅、离线优先的中文文档写作与审校体验，支持 Markdown、Word 与 PDF 的本地处理和智能检索。'
  let out = ''
  while (out.length < targetChars) {
    out += seed
  }
  return out.slice(0, targetChars)
}

function generateChineseParagraphs(totalChars, paragraphSize = 200) {
  const base = generateChineseText(paragraphSize)
  const paragraphs = []
  let written = 0
  let idx = 0
  while (written < totalChars) {
    idx += 1
    const chunk = `第${idx}段：${base}`
    paragraphs.push(chunk)
    written += chunk.length
  }
  return paragraphs.join('\n\n')
}

async function benchColdStart(cwd) {
  const mainEntry = path.join(cwd, 'out', 'main', 'index.js')
  if (!fs.existsSync(mainEntry)) {
    return {
      skipped: true,
      note: '未检测到 out/main/index.js，请先执行 `pnpm build` 后再运行冷启动基准。'
    }
  }

  const coldStarts = []
  const rssList = []

  for (let i = 0; i < 3; i += 1) {
    const { stdout } = await execFileAsync(
      process.execPath,
      [path.join(cwd, 'scripts', 'smoke-electron.mjs')],
      { cwd, timeout: 30_000 }
    )
    const coldMatch = stdout.match(/coldStartMs=([\d.]+)ms/)
    const rssMatch = stdout.match(/rss=([\d.]+)MB/)
    if (!coldMatch) {
      throw new Error(`无法从 smoke-electron 输出解析 coldStartMs:\n${stdout}`)
    }
    coldStarts.push(Number(coldMatch[1]))
    if (rssMatch) {
      rssList.push(Number(rssMatch[1]))
    }
  }

  return {
    skipped: false,
    coldStart: stats(coldStarts),
    rss: rssList.length > 0 ? stats(rssList) : null
  }
}

async function benchAtomicWrite(tmpDir) {
  const content = generateChineseText(10_000)
  const targetPath = path.join(tmpDir, 'atomic-10k.md')
  const durations = []

  for (let i = 0; i < 10; i += 1) {
    const tempPath = path.join(tmpDir, `.atomic-10k.${process.pid}.${i}.tmp`)
    const start = performance.now()
    await fs.promises.writeFile(tempPath, content, 'utf8')
    await fs.promises.rename(tempPath, targetPath)
    durations.push(performance.now() - start)
  }

  return stats(durations)
}

async function benchDocxExport(tmpDir) {
  const text = generateChineseText(10_000)
  const imagePaths = []
  for (let i = 0; i < 10; i += 1) {
    const imgPath = path.join(tmpDir, `sample-${i}.png`)
    await fs.promises.writeFile(imgPath, TINY_PNG_BUFFER)
    imagePaths.push(imgPath)
  }

  const start = performance.now()
  const children = [
    new Paragraph({
      children: [new TextRun(text)]
    })
  ]

  for (const imgPath of imagePaths) {
    const imgData = await fs.promises.readFile(imgPath)
    children.push(
      new Paragraph({
        children: [
          new ImageRun({
            data: imgData,
            transformation: { width: 100, height: 100 },
            type: 'png'
          })
        ]
      })
    )
  }

  const doc = new Document({
    sections: [{ children }]
  })

  const buffer = await Packer.toBuffer(doc)
  const outPath = path.join(tmpDir, 'export-10k-10imgs.docx')
  await fs.promises.writeFile(outPath, buffer)
  const elapsedMs = performance.now() - start
  const stat = await fs.promises.stat(outPath)

  return { elapsedMs, sizeBytes: stat.size }
}

function tokenizeChineseAndWords(text) {
  const tokens = []
  const cleaned = text.toLowerCase()
  const segments = cleaned.match(/[a-z0-9]+|[\u4e00-\u9fff]+/g) || []
  for (const seg of segments) {
    if (/^[\u4e00-\u9fff]+$/.test(seg)) {
      if (seg.length === 1) {
        tokens.push(seg)
      } else {
        for (let i = 0; i < seg.length - 1; i += 1) {
          tokens.push(seg.slice(i, i + 2))
        }
      }
    } else {
      tokens.push(seg)
    }
  }
  return tokens
}

function benchBm25() {
  // >1MB UTF-8 Chinese text (~500,000 chars)
  const docText = generateChineseParagraphs(500_000, 500)
  const sizeBytes = Buffer.byteLength(docText, 'utf8')

  const start = performance.now()
  // Split into ~1000-char chunks
  const chunks = []
  const chunkSize = 1000
  for (let i = 0; i < docText.length; i += chunkSize) {
    chunks.push(docText.slice(i, i + chunkSize))
  }

  // Build BM25 inverted index
  const k1 = 1.5
  const b = 0.75
  const docFreq = new Map()
  const docTermFreqs = []
  let totalDocLen = 0

  for (let docId = 0; docId < chunks.length; docId += 1) {
    const terms = tokenizeChineseAndWords(chunks[docId])
    totalDocLen += terms.length
    const tf = new Map()
    for (const term of terms) {
      tf.set(term, (tf.get(term) || 0) + 1)
    }
    for (const term of tf.keys()) {
      docFreq.set(term, (docFreq.get(term) || 0) + 1)
    }
    docTermFreqs.push({ len: terms.length, tf })
  }

  const avgDl = totalDocLen / chunks.length
  const N = chunks.length

  // Run query
  const queryTerms = tokenizeChineseAndWords('离线优先 中文文档 智能检索')
  const scores = []
  for (let docId = 0; docId < N; docId += 1) {
    const { len, tf } = docTermFreqs[docId]
    let score = 0
    for (const term of queryTerms) {
      const f = tf.get(term)
      if (!f) continue
      const df = docFreq.get(term) || 0
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5))
      score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * len) / avgDl)))
    }
    if (score > 0) {
      scores.push({ docId, score })
    }
  }
  scores.sort((a, b) => b.score - a.score)
  const elapsedMs = performance.now() - start

  return {
    sizeBytes,
    chunkCount: chunks.length,
    hitCount: scores.length,
    elapsedMs
  }
}

function diffLines(aLines, bLines) {
  const n = aLines.length
  const m = bLines.length
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1))

  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      if (aLines[i - 1] === bLines[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1
      } else {
        dp[i][j] = dp[i - 1][j] >= dp[i][j - 1] ? dp[i - 1][j] : dp[i][j - 1]
      }
    }
  }

  let i = n
  let j = m
  let added = 0
  let removed = 0
  let same = 0
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && aLines[i - 1] === bLines[j - 1]) {
      same += 1
      i -= 1
      j -= 1
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      added += 1
      j -= 1
    } else {
      removed += 1
      i -= 1
    }
  }
  return { same, added, removed }
}

function benchParagraphDiff() {
  const origText = generateChineseParagraphs(2000, 100)
  const origLines = origText.split('\n\n')
  const modLines = [...origLines]
  // Simulate typical edits on a few paragraphs
  if (modLines.length > 5) {
    modLines[2] = modLines[2].replace('流畅', '稳定且流畅')
    modLines[5] = modLines[5] + '（已审校补充）'
    modLines.splice(4, 0, '新增段落：本段用于验证中文段落级 Diff 计算性能。')
  }

  const start = performance.now()
  const result = diffLines(origLines, modLines)
  const elapsedMs = performance.now() - start

  return { elapsedMs, ...result }
}

async function main() {
  const cwd = process.cwd()
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lithedesk-bench-'))
  const outDir = path.join(cwd, 'outputs', 'phase4-2026-12-19')
  const reportPath = path.join(outDir, 'benchmark-report.md')

  try {
    const cold = await benchColdStart(cwd)
    const atomic = await benchAtomicWrite(tmpDir)
    const docxRes = await benchDocxExport(tmpDir)
    const bm25Res = benchBm25()
    const diffRes = benchParagraphDiff()

    const rows = []

    if (cold.skipped) {
      rows.push(['冷启动耗时 (3次)', 'SKIP', `< ${BUDGETS.coldStartMs}ms`, cold.note])
      rows.push(['RSS 内存 (3次)', 'SKIP', `< ${BUDGETS.rssMb}MB`, cold.note])
    } else {
      const csPass = cold.coldStart.median < BUDGETS.coldStartMs ? 'PASS' : 'OVER'
      rows.push([
        '冷启动耗时 (3次)',
        `min ${fmtMs(cold.coldStart.min)} / med ${fmtMs(cold.coldStart.median)} / max ${fmtMs(cold.coldStart.max)}`,
        `< ${BUDGETS.coldStartMs}ms`,
        csPass
      ])
      if (cold.rss) {
        const rssPass = cold.rss.median < BUDGETS.rssMb ? 'PASS' : 'OVER'
        rows.push([
          'RSS 内存 (3次)',
          `min ${fmtMb(cold.rss.min)} / med ${fmtMb(cold.rss.median)} / max ${fmtMb(cold.rss.max)}`,
          `< ${BUDGETS.rssMb}MB`,
          rssPass
        ])
      } else {
        rows.push(['RSS 内存 (3次)', 'N/A', `< ${BUDGETS.rssMb}MB`, '未解析到 rss'])
      }
    }

    rows.push([
      '10,000字 .md 原子落盘 (10次)',
      `min ${fmtMs(atomic.min)} / med ${fmtMs(atomic.median)} / max ${fmtMs(atomic.max)}`,
      `< ${BUDGETS.atomicWriteMs}ms`,
      atomic.median < BUDGETS.atomicWriteMs ? 'PASS' : 'OVER'
    ])

    rows.push([
      '10,000字 + 10图 .docx 导出',
      `${fmtMs(docxRes.elapsedMs)} (${(docxRes.sizeBytes / 1024).toFixed(1)}KB)`,
      `< ${BUDGETS.docxExportMs}ms`,
      docxRes.elapsedMs < BUDGETS.docxExportMs ? 'PASS' : 'OVER'
    ])

    rows.push([
      '1MB+ 中文切块 + BM25 建索引与检索',
      `${fmtMs(bm25Res.elapsedMs)} (${(bm25Res.sizeBytes / 1024 / 1024).toFixed(2)}MB, ${bm25Res.chunkCount}块, ${bm25Res.hitCount}命中)`,
      `< ${BUDGETS.bm25IndexAndQueryMs}ms`,
      bm25Res.elapsedMs < BUDGETS.bm25IndexAndQueryMs ? 'PASS' : 'OVER'
    ])

    rows.push([
      '2,000字中文段落 Diff',
      `${fmtMs(diffRes.elapsedMs)} (same=${diffRes.same}, +${diffRes.added}, -${diffRes.removed})`,
      `< ${BUDGETS.paragraphDiffMs}ms`,
      diffRes.elapsedMs < BUDGETS.paragraphDiffMs ? 'PASS' : 'OVER'
    ])

    const lines = [
      '# LitheDesk Phase 4 Performance Benchmark Report',
      '',
      `- Date: ${new Date().toISOString()}`,
      `- Node: ${process.version}`,
      `- Platform: ${process.platform} ${process.arch}`,
      '',
      '| 基准项 | 实测结果 | 性能预算 | 状态 |',
      '| --- | --- | --- | --- |',
      ...rows.map((r) => `| ${r[0]} | ${r[1]} | ${r[2]} | ${r[3]} |`),
      ''
    ]

    const report = lines.join('\n')
    await fs.promises.mkdir(outDir, { recursive: true })
    await fs.promises.writeFile(reportPath, report, 'utf8')
    console.log(report)
    console.log(`Report saved to: ${reportPath}`)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err))
  process.exit(1)
})
