import type { ReferenceChunk, ReferenceRetrievalResult, RetrievedExcerpt } from './ipc'

export interface ChunkOptions {
  targetChars?: number
  overlapChars?: number
  pageOrSection?: string
}

export interface RetrieveOptions {
  budgetChars: number
  maxChunks?: number
}

const DEFAULT_TARGET_CHARS = 450
const DEFAULT_OVERLAP_CHARS = 60
const BM25_K1 = 1.5
const BM25_B = 0.75

/**
 * Splits document text into overlapping chunks suitable for BM25 retrieval.
 * Target chunk size defaults to 450 chars with 60-char overlap.
 */
export function chunkDocumentText(
  refId: string,
  fileName: string,
  text: string,
  options?: ChunkOptions
): ReferenceChunk[] {
  const normalized = text.replace(/\r\n/g, '\n').trim()
  if (!normalized) {
    return []
  }

  const targetChars = Math.max(50, Math.floor(options?.targetChars ?? DEFAULT_TARGET_CHARS))
  const overlapChars = Math.max(
    0,
    Math.min(targetChars - 10, Math.floor(options?.overlapChars ?? DEFAULT_OVERLAP_CHARS))
  )
  const step = Math.max(1, targetChars - overlapChars)

  const chunks: ReferenceChunk[] = []
  let start = 0
  let index = 0

  while (start < normalized.length) {
    let end = Math.min(normalized.length, start + targetChars)
    if (end < normalized.length) {
      // Prefer breaking on paragraph or sentence boundaries near the end
      const windowStart = Math.max(start + Math.floor(targetChars * 0.6), start + 1)
      const slice = normalized.slice(windowStart, end)
      const breakOffset = Math.max(
        slice.lastIndexOf('\n\n'),
        slice.lastIndexOf('。'),
        slice.lastIndexOf('！'),
        slice.lastIndexOf('？'),
        slice.lastIndexOf('\n'),
        slice.lastIndexOf('. ')
      )
      if (breakOffset >= 0) {
        end = windowStart + breakOffset + 1
      }
    }

    const chunkText = normalized.slice(start, end).trim()
    if (chunkText.length > 0) {
      const chunk: ReferenceChunk = {
        id: `${refId}#${index}`,
        refId,
        fileName,
        index,
        text: chunkText
      }
      if (options?.pageOrSection) {
        chunk.pageOrSection = options.pageOrSection
      }
      chunks.push(chunk)
      index++
    }

    if (end >= normalized.length) {
      break
    }
    start = Math.max(start + 1, end - overlapChars)
    if (start >= normalized.length) {
      break
    }
    // Safety bound against degenerate step
    if (end - start < 1) {
      start += step
    }
  }

  return chunks
}

const CJK_RUN_RE = /[\u4e00-\u9fff\u3400-\u4dbf]+/g
const ALNUM_RUN_RE = /[a-z0-9]+/gi

/**
 * Tokenizes mixed CJK and Latin/numeric text for BM25:
 * - CJK runs emit single characters (unigrams) and adjacent pairs (bigrams).
 * - ASCII alphanumeric runs emit lowercased tokens.
 */
export function tokenizeForBm25(text: string): string[] {
  const tokens: string[] = []
  if (!text) return tokens

  const cjkMatches = text.match(CJK_RUN_RE)
  if (cjkMatches) {
    for (const run of cjkMatches) {
      for (let i = 0; i < run.length; i++) {
        const ch = run[i]
        if (ch) tokens.push(ch)
        if (i + 1 < run.length) {
          tokens.push(run.slice(i, i + 2))
        }
      }
    }
  }

  const alnumMatches = text.match(ALNUM_RUN_RE)
  if (alnumMatches) {
    for (const word of alnumMatches) {
      const lower = word.toLowerCase()
      if (lower.length > 0) {
        tokens.push(lower)
      }
    }
  }

  return tokens
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now()
}

/**
 * Retrieves relevant reference chunks within the given character budget.
 * - If total chunk chars <= budgetChars, returns all chunks in 'direct' mode.
 * - Otherwise ranks chunks with Okapi BM25 (k1=1.5, b=0.75) and greedily selects up to budgetChars.
 * - If BM25 yields zero positive-scoring matches, falls back to the first chunk of each document.
 */
export function retrieveRelevantChunks(
  chunks: ReferenceChunk[],
  query: string,
  options: RetrieveOptions
): ReferenceRetrievalResult {
  const startedAt = nowMs()
  const budgetChars = Math.max(0, Math.floor(options.budgetChars))
  const maxChunks =
    options.maxChunks !== undefined ? Math.max(1, Math.floor(options.maxChunks)) : undefined

  const totalEnabledChars = chunks.reduce((sum, c) => sum + c.text.length, 0)

  if (chunks.length === 0 || budgetChars === 0) {
    return {
      mode: 'none',
      excerpts: [],
      usedChars: 0,
      budgetChars,
      totalEnabledChars,
      retrievalMs: Math.max(0, nowMs() - startedAt)
    }
  }

  if (totalEnabledChars <= budgetChars) {
    const selected = maxChunks ? chunks.slice(0, maxChunks) : chunks
    const excerpts: RetrievedExcerpt[] = selected.map((c) => ({
      refId: c.refId,
      chunkId: c.id,
      fileName: c.fileName,
      text: c.text,
      mode: 'direct',
      score: 1,
      ...(c.pageOrSection ? { pageOrSection: c.pageOrSection } : {})
    }))
    const usedChars = excerpts.reduce((sum, e) => sum + e.text.length, 0)
    return {
      mode: 'direct',
      excerpts,
      usedChars,
      budgetChars,
      totalEnabledChars,
      retrievalMs: Math.max(0, nowMs() - startedAt)
    }
  }

  // Okapi BM25 scoring
  const docTokens = chunks.map((c) => tokenizeForBm25(c.text))
  const docLengths = docTokens.map((t) => t.length)
  const avgDocLen =
    docLengths.reduce((sum, len) => sum + len, 0) / Math.max(1, docLengths.length)

  const docTermFreqs: Array<Map<string, number>> = docTokens.map((tokens) => {
    const freq = new Map<string, number>()
    for (const tok of tokens) {
      freq.set(tok, (freq.get(tok) ?? 0) + 1)
    }
    return freq
  })

  const queryTerms = Array.from(new Set(tokenizeForBm25(query)))
  const docFreq = new Map<string, number>()
  for (const term of queryTerms) {
    let df = 0
    for (const tfMap of docTermFreqs) {
      if (tfMap.has(term)) df++
    }
    docFreq.set(term, df)
  }

  const N = chunks.length
  const scored: Array<{ chunk: ReferenceChunk; score: number; order: number }> = []

  for (let i = 0; i < N; i++) {
    const chunk = chunks[i]
    const tfMap = docTermFreqs[i]
    const dl = docLengths[i] ?? 0
    if (!chunk || !tfMap) continue

    let score = 0
    for (const term of queryTerms) {
      const tf = tfMap.get(term) ?? 0
      if (tf === 0) continue
      const df = docFreq.get(term) ?? 0
      const idf = Math.log((N - df + 0.5) / (df + 0.5) + 1)
      const denom = tf + BM25_K1 * (1 - BM25_B + BM25_B * (dl / Math.max(1, avgDocLen)))
      score += idf * ((tf * (BM25_K1 + 1)) / denom)
    }

    if (score > 0) {
      scored.push({ chunk, score, order: i })
    }
  }

  scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.order - b.order))

  const excerpts: RetrievedExcerpt[] = []
  let usedChars = 0

  if (scored.length > 0) {
    for (const item of scored) {
      if (maxChunks !== undefined && excerpts.length >= maxChunks) break
      const len = item.chunk.text.length
      if (usedChars + len > budgetChars) {
        if (excerpts.length === 0) {
          // Always include at least a clipped top match when budget is smaller than a single chunk
          const clipped = item.chunk.text.slice(0, budgetChars)
          excerpts.push({
            refId: item.chunk.refId,
            chunkId: item.chunk.id,
            fileName: item.chunk.fileName,
            text: clipped,
            mode: 'bm25',
            score: item.score,
            ...(item.chunk.pageOrSection ? { pageOrSection: item.chunk.pageOrSection } : {})
          })
          usedChars += clipped.length
        }
        continue
      }
      excerpts.push({
        refId: item.chunk.refId,
        chunkId: item.chunk.id,
        fileName: item.chunk.fileName,
        text: item.chunk.text,
        mode: 'bm25',
        score: item.score,
        ...(item.chunk.pageOrSection ? { pageOrSection: item.chunk.pageOrSection } : {})
      })
      usedChars += len
    }
  } else {
    // Fallback: take the first chunk of each unique document
    const seenRefs = new Set<string>()
    for (const chunk of chunks) {
      if (maxChunks !== undefined && excerpts.length >= maxChunks) break
      if (seenRefs.has(chunk.refId)) continue
      seenRefs.add(chunk.refId)
      const len = chunk.text.length
      if (usedChars + len > budgetChars) {
        if (excerpts.length === 0) {
          const clipped = chunk.text.slice(0, budgetChars)
          excerpts.push({
            refId: chunk.refId,
            chunkId: chunk.id,
            fileName: chunk.fileName,
            text: clipped,
            mode: 'bm25',
            score: 0,
            ...(chunk.pageOrSection ? { pageOrSection: chunk.pageOrSection } : {})
          })
          usedChars += clipped.length
        }
        break
      }
      excerpts.push({
        refId: chunk.refId,
        chunkId: chunk.id,
        fileName: chunk.fileName,
        text: chunk.text,
        mode: 'bm25',
        score: 0,
        ...(chunk.pageOrSection ? { pageOrSection: chunk.pageOrSection } : {})
      })
      usedChars += len
    }
  }

  return {
    mode: excerpts.length > 0 ? 'bm25' : 'none',
    excerpts,
    usedChars,
    budgetChars,
    totalEnabledChars,
    retrievalMs: Math.max(0, nowMs() - startedAt)
  }
}
