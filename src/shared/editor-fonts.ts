export type EditorFontFamilyId = 'sans' | 'serif' | 'fangsong' | 'kaiti' | 'mono'
export type LocalFontSelection = `local:${string}`
export type EditorFontSelection = EditorFontFamilyId | LocalFontSelection

export interface LocalFontInfo {
  family: string
  label: string
  isCjk: boolean
}

export interface EditorFontPreset {
  id: EditorFontFamilyId
  label: string
  cssFamily: string
  candidates: readonly string[]
  genericFallback: string
}

export const DEFAULT_EDITOR_FONT_FAMILY: EditorFontFamilyId = 'sans'

const LOCAL_FONT_PREFIX = 'local:'
const SAFE_SERIF_FALLBACK = "'Source Han Serif SC', 'Noto Serif CJK SC', 'Noto Serif SC', serif"

export const EDITOR_FONT_PRESETS: readonly EditorFontPreset[] = [
  {
    id: 'sans',
    label: '黑体（默认）',
    cssFamily: 'var(--font-sans)',
    candidates: ['PingFang SC', 'Noto Sans CJK SC', 'Microsoft YaHei', 'Hiragino Sans GB'],
    genericFallback: 'sans-serif'
  },
  {
    id: 'serif',
    label: '宋体',
    cssFamily:
      "'Source Han Serif SC', 'Noto Serif CJK SC', 'Noto Serif SC', 'Songti SC', 'STSong', 'SimSun', serif",
    candidates: [
      'Source Han Serif SC',
      'Noto Serif CJK SC',
      'Noto Serif SC',
      'Songti SC',
      'STSong',
      'SimSun'
    ],
    genericFallback: 'serif'
  },
  {
    id: 'fangsong',
    label: '仿宋（公文）',
    cssFamily:
      "'Zhuque Fangsong (technical preview)', 'FangSong', 'STFangsong', 'FZFangSong-Z02S', 'FangSong_GB2312', 'Noto Serif CJK SC', 'Source Han Serif SC', serif",
    candidates: [
      'Zhuque Fangsong (technical preview)',
      'FangSong',
      'STFangsong',
      'FZFangSong-Z02S',
      'FangSong_GB2312',
      'Noto Serif CJK SC',
      'Source Han Serif SC'
    ],
    genericFallback: 'serif'
  },
  {
    id: 'kaiti',
    label: '楷体',
    cssFamily:
      "'LXGW WenKai', 'LXGW WenKai Screen', 'KaiTi', 'STKaiti', 'Kaiti SC', 'FZKai-Z03S', 'KaiTi_GB2312', 'Noto Serif CJK SC', 'Source Han Serif SC', serif",
    candidates: [
      'LXGW WenKai',
      'LXGW WenKai Screen',
      'KaiTi',
      'STKaiti',
      'Kaiti SC',
      'FZKai-Z03S',
      'KaiTi_GB2312',
      'Noto Serif CJK SC',
      'Source Han Serif SC'
    ],
    genericFallback: 'serif'
  },
  {
    id: 'mono',
    label: '等宽',
    cssFamily: 'var(--font-mono), var(--font-sans)',
    candidates: [
      'JetBrains Mono',
      'Noto Sans Mono CJK SC',
      'Cascadia Mono',
      'SFMono-Regular',
      'Consolas',
      'Menlo'
    ],
    genericFallback: 'monospace'
  }
]

export function isEditorFontFamilyId(value: unknown): value is EditorFontFamilyId {
  return (
    typeof value === 'string' &&
    EDITOR_FONT_PRESETS.some((preset) => preset.id === value)
  )
}

export function toLocalFontSelection(family: string): LocalFontSelection {
  return `${LOCAL_FONT_PREFIX}${family.trim()}`
}

export function parseLocalFontFamily(selection: string): string | null {
  if (!selection.startsWith(LOCAL_FONT_PREFIX)) return null
  const name = selection.slice(LOCAL_FONT_PREFIX.length).trim()
  if (!name || name.length > 120) return null
  if (/[\u0000-\u001f\u007f]/.test(name)) return null
  return name
}

export function isEditorFontSelection(value: unknown): value is EditorFontSelection {
  if (typeof value !== 'string') return false
  if (isEditorFontFamilyId(value)) return true
  return parseLocalFontFamily(value) !== null
}

export function getEditorFontPreset(id: unknown): EditorFontPreset {
  if (isEditorFontFamilyId(id)) {
    const matched = EDITOR_FONT_PRESETS.find((preset) => preset.id === id)
    if (matched) return matched
  }
  return EDITOR_FONT_PRESETS[0]!
}

export function escapeCssFontFamily(family: string): string {
  return family.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
}

export interface ResolvedEditorFont {
  cssFamily: string
  fellBackFrom: string | null
}

export function resolveEditorFontCss(
  selection: unknown,
  isFamilyHealthy?: (cssFamily: string) => boolean
): ResolvedEditorFont {
  if (typeof selection === 'string') {
    const localFamily = parseLocalFontFamily(selection)
    if (localFamily) {
      const escaped = `'${escapeCssFontFamily(localFamily)}'`
      if (isFamilyHealthy && !isFamilyHealthy(escaped)) {
        return {
          cssFamily: SAFE_SERIF_FALLBACK,
          fellBackFrom: localFamily
        }
      }
      return {
        cssFamily: `${escaped}, var(--font-sans)`,
        fellBackFrom: null
      }
    }
  }

  const preset = getEditorFontPreset(selection)
  if (preset.id === 'sans' || preset.id === 'mono' || !isFamilyHealthy) {
    return {
      cssFamily: preset.cssFamily,
      fellBackFrom: null
    }
  }

  const healthyCandidates = preset.candidates
    .map((name) => `'${escapeCssFontFamily(name)}'`)
    .filter((quoted) => isFamilyHealthy(quoted))

  if (healthyCandidates.length === 0) {
    return {
      cssFamily: preset.genericFallback,
      fellBackFrom: null
    }
  }

  return {
    cssFamily: `${healthyCandidates.join(', ')}, ${preset.genericFallback}`,
    fellBackFrom: null
  }
}
