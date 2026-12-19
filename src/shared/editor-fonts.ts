export type EditorFontFamilyId = 'sans' | 'serif' | 'fangsong' | 'kaiti' | 'mono'

export interface EditorFontPreset {
  id: EditorFontFamilyId
  label: string
  cssFamily: string
}

export const DEFAULT_EDITOR_FONT_FAMILY: EditorFontFamilyId = 'sans'

export const EDITOR_FONT_PRESETS: readonly EditorFontPreset[] = [
  {
    id: 'sans',
    label: '黑体（默认）',
    cssFamily: 'var(--font-sans)'
  },
  {
    id: 'serif',
    label: '宋体',
    cssFamily:
      "'Source Han Serif SC', 'Noto Serif CJK SC', 'Noto Serif SC', 'STSong', 'Songti SC', 'SimSun', serif"
  },
  {
    id: 'fangsong',
    label: '仿宋（公文）',
    cssFamily:
      "'FangSong_GB2312', 'FangSong', 'STFangsong', 'Noto Serif CJK SC', 'Source Han Serif SC', serif"
  },
  {
    id: 'kaiti',
    label: '楷体',
    cssFamily:
      "'LXGW WenKai', 'KaiTi_GB2312', 'KaiTi', 'STKaiti', 'Kaiti SC', 'Noto Serif CJK SC', serif"
  },
  {
    id: 'mono',
    label: '等宽',
    cssFamily: 'var(--font-mono), var(--font-sans)'
  }
]

export function isEditorFontFamilyId(value: unknown): value is EditorFontFamilyId {
  return (
    typeof value === 'string' &&
    EDITOR_FONT_PRESETS.some((preset) => preset.id === value)
  )
}

export function getEditorFontPreset(id: unknown): EditorFontPreset {
  if (isEditorFontFamilyId(id)) {
    const matched = EDITOR_FONT_PRESETS.find((preset) => preset.id === id)
    if (matched) return matched
  }
  return EDITOR_FONT_PRESETS[0]!
}
