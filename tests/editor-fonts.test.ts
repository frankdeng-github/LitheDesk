import { describe, expect, it } from 'vitest'
import {
  DEFAULT_EDITOR_FONT_FAMILY,
  EDITOR_FONT_PRESETS,
  escapeCssFontFamily,
  getEditorFontPreset,
  isEditorFontFamilyId,
  isEditorFontSelection,
  parseLocalFontFamily,
  resolveEditorFontCss,
  toLocalFontSelection
} from '@shared/editor-fonts'

describe('editor font presets', () => {
  it('defines 5 presets with Chinese labels and non-empty CSS stacks', () => {
    expect(EDITOR_FONT_PRESETS).toHaveLength(5)
    for (const preset of EDITOR_FONT_PRESETS) {
      expect(preset.label).toMatch(/\p{Script=Han}/u)
      expect(preset.cssFamily.trim().length).toBeGreaterThan(0)
      expect(preset.candidates.length).toBeGreaterThan(0)
    }
  })

  it('validates preset ids and local font selections', () => {
    expect(isEditorFontFamilyId('sans')).toBe(true)
    expect(isEditorFontFamilyId('local:仿宋_GB2312')).toBe(false)

    expect(toLocalFontSelection(' 方正小标宋简体 ')).toBe('local:方正小标宋简体')
    expect(parseLocalFontFamily('local:方正小标宋简体')).toBe('方正小标宋简体')
    expect(parseLocalFontFamily('local:')).toBeNull()
    expect(parseLocalFontFamily('sans')).toBeNull()

    expect(isEditorFontSelection('serif')).toBe(true)
    expect(isEditorFontSelection('local:Noto Serif CJK SC')).toBe(true)
    expect(isEditorFontSelection('local:')).toBe(false)
    expect(isEditorFontSelection('unknown')).toBe(false)
    expect(isEditorFontSelection(null)).toBe(false)
  })

  it('falls back to default sans preset for invalid ids', () => {
    expect(DEFAULT_EDITOR_FONT_FAMILY).toBe('sans')
    expect(getEditorFontPreset('invalid-font').id).toBe('sans')
    expect(getEditorFontPreset(undefined).id).toBe('sans')
    expect(getEditorFontPreset('fangsong').id).toBe('fangsong')
    expect(getEditorFontPreset('kaiti').label).toBe('楷体')
  })

  it('escapes CSS font names and skips unhealthy legacy GB2312 fonts', () => {
    expect(escapeCssFontFamily("Frank's\\Font")).toBe("Frank\\'s\\\\Font")

    const fangsong = resolveEditorFontCss(
      'fangsong',
      (cssFamily) => !cssFamily.includes('FangSong_GB2312')
    )
    expect(fangsong.fellBackFrom).toBeNull()
    expect(fangsong.cssFamily).not.toContain('FangSong_GB2312')
    expect(fangsong.cssFamily).toContain('Noto Serif CJK SC')
    expect(fangsong.cssFamily.endsWith('serif')).toBe(true)

    const healthyLocal = resolveEditorFontCss('local:方正小标宋简体', () => true)
    expect(healthyLocal.fellBackFrom).toBeNull()
    expect(healthyLocal.cssFamily).toBe("'方正小标宋简体', var(--font-sans)")

    const brokenLocal = resolveEditorFontCss('local:仿宋_GB2312', () => false)
    expect(brokenLocal.fellBackFrom).toBe('仿宋_GB2312')
    expect(brokenLocal.cssFamily).toContain('Noto Serif CJK SC')
  })
})
