export interface DiffSegment {
  type: 'equal' | 'delete' | 'insert'
  text: string
}

const TOKEN_PATTERN = /[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]|[A-Za-z0-9_]+|\s+|[^\sA-Za-z0-9_\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g
const MAX_LCS_CELLS = 600_000

function tokenize(text: string): string[] {
  if (!text) return []
  return text.match(TOKEN_PATTERN) ?? []
}

function appendSegment(segments: DiffSegment[], type: DiffSegment['type'], text: string): void {
  if (!text) return
  const last = segments[segments.length - 1]
  if (last && last.type === type) {
    last.text += text
  } else {
    segments.push({ type, text })
  }
}

function computePrefixSuffixDiff(a: string[], b: string[]): DiffSegment[] {
  let prefix = 0
  const minLen = Math.min(a.length, b.length)
  while (prefix < minLen && a[prefix] === b[prefix]) {
    prefix++
  }

  let aEnd = a.length
  let bEnd = b.length
  while (aEnd > prefix && bEnd > prefix && a[aEnd - 1] === b[bEnd - 1]) {
    aEnd--
    bEnd--
  }

  const segments: DiffSegment[] = []
  if (prefix > 0) {
    appendSegment(segments, 'equal', a.slice(0, prefix).join(''))
  }
  if (aEnd > prefix) {
    appendSegment(segments, 'delete', a.slice(prefix, aEnd).join(''))
  }
  if (bEnd > prefix) {
    appendSegment(segments, 'insert', b.slice(prefix, bEnd).join(''))
  }
  if (aEnd < a.length) {
    appendSegment(segments, 'equal', a.slice(aEnd).join(''))
  }
  return segments
}

export function computeChineseDiff(original: string, revised: string): DiffSegment[] {
  if (original === revised) {
    return original ? [{ type: 'equal', text: original }] : []
  }
  if (!original) {
    return [{ type: 'insert', text: revised }]
  }
  if (!revised) {
    return [{ type: 'delete', text: original }]
  }

  const a = tokenize(original)
  const b = tokenize(revised)

  // Strip common prefix/suffix first to shrink DP table and speed up edits.
  let prefix = 0
  const minLen = Math.min(a.length, b.length)
  while (prefix < minLen && a[prefix] === b[prefix]) {
    prefix++
  }

  let aEnd = a.length
  let bEnd = b.length
  while (aEnd > prefix && bEnd > prefix && a[aEnd - 1] === b[bEnd - 1]) {
    aEnd--
    bEnd--
  }

  const midA = a.slice(prefix, aEnd)
  const midB = b.slice(prefix, bEnd)
  const m = midA.length
  const n = midB.length

  if (m * n > MAX_LCS_CELLS) {
    return computePrefixSuffixDiff(a, b)
  }

  const segments: DiffSegment[] = []
  if (prefix > 0) {
    appendSegment(segments, 'equal', a.slice(0, prefix).join(''))
  }

  if (m === 0 && n > 0) {
    appendSegment(segments, 'insert', midB.join(''))
  } else if (n === 0 && m > 0) {
    appendSegment(segments, 'delete', midA.join(''))
  } else if (m > 0 && n > 0) {
    const cols = n + 1
    const dp = new Uint32Array((m + 1) * cols)

    for (let i = m - 1; i >= 0; i--) {
      const aTok = midA[i]
      const rowOffset = i * cols
      const nextRowOffset = (i + 1) * cols
      for (let j = n - 1; j >= 0; j--) {
        if (aTok === midB[j]) {
          dp[rowOffset + j] = (dp[nextRowOffset + j + 1] ?? 0) + 1
        } else {
          const down = dp[nextRowOffset + j] ?? 0
          const right = dp[rowOffset + j + 1] ?? 0
          dp[rowOffset + j] = down >= right ? down : right
        }
      }
    }

    let i = 0
    let j = 0
    while (i < m && j < n) {
      const aTok = midA[i] ?? ''
      const bTok = midB[j] ?? ''
      if (aTok === bTok) {
        appendSegment(segments, 'equal', aTok)
        i++
        j++
      } else {
        const down = dp[(i + 1) * cols + j] ?? 0
        const right = dp[i * cols + j + 1] ?? 0
        if (down >= right) {
          appendSegment(segments, 'delete', aTok)
          i++
        } else {
          appendSegment(segments, 'insert', bTok)
          j++
        }
      }
    }
    while (i < m) {
      appendSegment(segments, 'delete', midA[i] ?? '')
      i++
    }
    while (j < n) {
      appendSegment(segments, 'insert', midB[j] ?? '')
      j++
    }
  }

  if (aEnd < a.length) {
    appendSegment(segments, 'equal', a.slice(aEnd).join(''))
  }

  return segments
}
