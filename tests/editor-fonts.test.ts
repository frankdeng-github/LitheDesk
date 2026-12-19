import { describe, expect, it } from 'vitest'
import {
  DEFAULT_EDITOR_FONT_FAMILY,
  EDITOR_FONT_PRESETS,
  getEditorFontPreset,
  isEditorFontFamilyId
} from '@shared/editor-fonts'

describe('editor font presets', () => {
  it('defines 5 presets with Chinese labels and non-empty CSS stacks', () => {
    expect(EDITOR_FONT_PRESETS).toHaveLength(5)
    for (const preset of EDITOR_FONT_PRESETS) {
      expect(preset.label).toMatch(/\p{Script=Han}/u)
      expect(preset.cssFamily.trim().length).toBeGreaterThan(0)
    }
  })

  it('validates font family ids with isEditorFontFamilyId', () => {
    expect(isEditorFontFamilyId('sans')).toBe(true)
    expect(isEditorFontFamilyId('serif')).toBe(true)
    expect(isEditorFontFamilyId('fangsong')).toBe(true)
    expect(isEditorFontFamilyId('kaiti')).toBe(true)
    expect(isEditorFontFamilyId('mono')).toBe(true)
    expect(isEditorFontFamilyId('unknown')).toBe(false)
    expect(isEditorFontFamilyId('')).toBe(false)
    expect(isEditorFontFamilyId(null)).toBe(false)
    expect(isEditorFontFamilyId(123)).toBe(false)
  })

  it('falls back to default sans preset for invalid ids', () => {
    expect(DEFAULT_EDITOR_FONT_FAMILY).toBe('sans')
    expect(getEditorFontPreset('invalid-font').id).toBe('sans')
    expect(getEditorFontPreset(undefined).id).toBe('sans')
    expect(getEditorFontPreset('fangsong').id).toBe('fangsong')
    expect(getEditorFontPreset('kaiti').label).toBe('楷体')
  })
})
