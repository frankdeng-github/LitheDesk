export interface DocumentStats {
  cjkChars: number
  latinWords: number
  totalWords: number
  nonWhitespaceChars: number
  estimatedReadMinutes: number
}

const CJK_REGEX = /[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g
const LATIN_WORD_REGEX = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g
const NON_WHITESPACE_REGEX = /\S/g

const WORDS_PER_MINUTE = 400

export function countChineseDocumentStats(markdown: string): DocumentStats {
  if (!markdown) {
    return {
      cjkChars: 0,
      latinWords: 0,
      totalWords: 0,
      nonWhitespaceChars: 0,
      estimatedReadMinutes: 0
    }
  }

  const cjkMatches = markdown.match(CJK_REGEX)
  const cjkChars = cjkMatches ? cjkMatches.length : 0

  const withoutCjk = markdown.replace(CJK_REGEX, ' ')
  const latinMatches = withoutCjk.match(LATIN_WORD_REGEX)
  const latinWords = latinMatches ? latinMatches.length : 0

  const nonWhitespaceMatches = markdown.match(NON_WHITESPACE_REGEX)
  const nonWhitespaceChars = nonWhitespaceMatches ? nonWhitespaceMatches.length : 0

  const totalWords = cjkChars + latinWords
  const estimatedReadMinutes = totalWords > 0 ? Math.ceil(totalWords / WORDS_PER_MINUTE) : 0

  return {
    cjkChars,
    latinWords,
    totalWords,
    nonWhitespaceChars,
    estimatedReadMinutes
  }
}
