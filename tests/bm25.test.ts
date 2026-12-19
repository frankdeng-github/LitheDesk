import { describe, expect, it } from 'vitest'
import {
  chunkDocumentText,
  retrieveRelevantChunks,
  tokenizeForBm25
} from '../src/shared/bm25'

describe('bm25', () => {
  describe('tokenizeForBm25', () => {
    it('returns empty array for empty text', () => {
      expect(tokenizeForBm25('')).toEqual([])
    })

    it('emits CJK unigrams and bigrams', () => {
      const tokens = tokenizeForBm25('武汉地铁')
      expect(tokens).toContain('武')
      expect(tokens).toContain('汉')
      expect(tokens).toContain('地')
      expect(tokens).toContain('铁')
      expect(tokens).toContain('武汉')
      expect(tokens).toContain('汉地')
      expect(tokens).toContain('地铁')
    })

    it('emits lowercased ASCII alphanumeric tokens for mixed text', () => {
      const tokens = tokenizeForBm25('GB/T 9704-2012 公文排版')
      expect(tokens).toContain('gb')
      expect(tokens).toContain('t')
      expect(tokens).toContain('9704')
      expect(tokens).toContain('2012')
      expect(tokens).toContain('公文')
      expect(tokens).toContain('排版')
    })
  })

  describe('chunkDocumentText', () => {
    it('returns empty array for blank or whitespace-only text', () => {
      expect(chunkDocumentText('ref-1', 'empty.txt', '   \n\t  ')).toEqual([])
    })

    it('creates single chunk for short document and preserves pageOrSection', () => {
      const chunks = chunkDocumentText('ref-1', 'note.txt', '这是一段简短的中文说明。', {
        pageOrSection: '第1节'
      })
      expect(chunks).toHaveLength(1)
      expect(chunks[0]).toMatchObject({
        id: 'ref-1#0',
        refId: 'ref-1',
        fileName: 'note.txt',
        index: 0,
        text: '这是一段简短的中文说明。',
        pageOrSection: '第1节'
      })
    })

    it('splits long text into overlapping chunks preferring sentence boundaries', () => {
      const sentences = Array.from(
        { length: 40 },
        (_, i) => `第${i + 1}条规定：各部门应当严格落实安全生产责任制，定期开展隐患排查工作。`
      ).join('')
      const chunks = chunkDocumentText('ref-2', 'policy.txt', sentences, {
        targetChars: 200,
        overlapChars: 40
      })
      expect(chunks.length).toBeGreaterThan(3)
      chunks.forEach((chunk, idx) => {
        expect(chunk.id).toBe(`ref-2#${idx}`)
        expect(chunk.index).toBe(idx)
        expect(chunk.text.length).toBeGreaterThan(0)
        expect(chunk.text.length).toBeLessThanOrEqual(200)
      })
    })
  })

  describe('retrieveRelevantChunks', () => {
    it('returns none mode when chunks are empty or budget is zero', () => {
      expect(retrieveRelevantChunks([], '查询', { budgetChars: 500 }).mode).toBe('none')

      const chunks = chunkDocumentText('ref-1', 'a.txt', '正文内容。')
      const zero = retrieveRelevantChunks(chunks, '正文', { budgetChars: 0 })
      expect(zero.mode).toBe('none')
      expect(zero.excerpts).toEqual([])
      expect(zero.usedChars).toBe(0)
    })

    it('uses direct mode for short documents within budget', () => {
      const chunks = chunkDocumentText('ref-1', 'short.txt', '简短参考材料，全部直喂模型。')
      const res = retrieveRelevantChunks(chunks, '无关查询', { budgetChars: 500 })
      expect(res.mode).toBe('direct')
      expect(res.excerpts).toHaveLength(1)
      expect(res.excerpts[0]?.mode).toBe('direct')
      expect(res.usedChars).toBeLessThanOrEqual(res.budgetChars)
      expect(res.usedChars).toBe(res.totalEnabledChars)
    })

    it('uses bm25 mode for long documents and ranks exact Chinese hit first', () => {
      const filler = '关于日常办公用品采购与报销流程的说明，请各部门按照年度预算执行。'.repeat(6)
      const target = '专项应急预案：发现防汛排涝水位异常上升时，须在15分钟内启动一级响应并上报指挥中心。'
      const chunks = [
        ...chunkDocumentText('ref-1', 'filler1.txt', filler, { targetChars: 180, overlapChars: 20 }),
        ...chunkDocumentText('ref-2', 'emergency.txt', target, { targetChars: 180, overlapChars: 20 }),
        ...chunkDocumentText('ref-3', 'filler2.txt', filler, { targetChars: 180, overlapChars: 20 })
      ]

      const budgetChars = 300
      const res = retrieveRelevantChunks(chunks, '防汛排涝 一级响应', { budgetChars })
      expect(res.mode).toBe('bm25')
      expect(res.excerpts.length).toBeGreaterThan(0)
      expect(res.excerpts[0]?.refId).toBe('ref-2')
      expect(res.excerpts[0]?.fileName).toBe('emergency.txt')
      expect(res.excerpts[0]?.score).toBeGreaterThan(0)
      expect(res.usedChars).toBeLessThanOrEqual(budgetChars)
    })

    it('respects budget even when budget is smaller than a single chunk', () => {
      const longText = '这是一段超过预算长度的测试文本。'.repeat(30)
      const chunks = chunkDocumentText('ref-1', 'big.txt', longText, {
        targetChars: 200,
        overlapChars: 20
      })
      const res = retrieveRelevantChunks(chunks, '测试文本', { budgetChars: 40 })
      expect(res.mode).toBe('bm25')
      expect(res.excerpts).toHaveLength(1)
      expect(res.usedChars).toBeLessThanOrEqual(40)
      expect(res.excerpts[0]?.text.length).toBe(40)
    })

    it('falls back to first chunk per document when query has zero matches', () => {
      const docA = '甲文档内容关于财务核算与票据归档要求。'.repeat(12)
      const docB = '乙文档内容关于人事考勤与年假审批规则。'.repeat(12)
      const chunks = [
        ...chunkDocumentText('doc-a', 'a.txt', docA, { targetChars: 150, overlapChars: 20 }),
        ...chunkDocumentText('doc-b', 'b.txt', docB, { targetChars: 150, overlapChars: 20 })
      ]
      const res = retrieveRelevantChunks(chunks, 'zzzznonexistent', { budgetChars: 350 })
      expect(res.mode).toBe('bm25')
      expect(res.excerpts.length).toBeGreaterThan(0)
      expect(res.excerpts[0]?.score).toBe(0)
      expect(res.usedChars).toBeLessThanOrEqual(350)
    })

    it('chunks and retrieves 100KB of Chinese text within 200ms', () => {
      // ~100KB UTF-8 Chinese text (~34,000 CJK chars)
      const paragraph =
        '为进一步规范信息系统安全运维管理，提升数据备份与容灾演练水平，各单位应建立健全分级分类保护制度，定期开展渗透测试与漏洞修复。\n\n'
      const needle =
        '关键验收指标：核心业务数据库切换时间不得超过三分钟，异地容灾演练每年至少组织两次并形成书面评估报告。\n\n'
      const repeated = paragraph.repeat(280)
      const fullText = repeated + needle + repeated

      const start = performance.now()
      const chunks = chunkDocumentText('perf-1', '100kb.txt', fullText, {
        targetChars: 450,
        overlapChars: 60
      })
      const res = retrieveRelevantChunks(chunks, '异地容灾演练 切换时间', {
        budgetChars: 2000
      })
      const elapsedMs = performance.now() - start

      expect(Buffer.byteLength(fullText, 'utf8')).toBeGreaterThanOrEqual(100_000)
      expect(chunks.length).toBeGreaterThan(50)
      expect(res.mode).toBe('bm25')
      expect(res.excerpts[0]?.text).toContain('异地容灾演练')
      expect(res.usedChars).toBeLessThanOrEqual(2000)
      expect(elapsedMs).toBeLessThan(200)
    })
  })
})
