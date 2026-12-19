import { describe, expect, it } from 'vitest'
import { nextToggleThemeMode, resolveThemeMode } from '@shared/theme'

describe('two-state theme toggle', () => {
  it('resolves system mode using the current OS scheme', () => {
    expect(resolveThemeMode('system', 'light')).toBe('light')
    expect(resolveThemeMode('system', 'dark')).toBe('dark')
    expect(resolveThemeMode('light', 'dark')).toBe('light')
    expect(resolveThemeMode('dark', 'light')).toBe('dark')
  })

  it('toggles opposite of rendered theme and reverts to system when matching OS', () => {
    expect(nextToggleThemeMode('system', 'light')).toBe('dark')
    expect(nextToggleThemeMode('dark', 'light')).toBe('system')

    expect(nextToggleThemeMode('system', 'dark')).toBe('light')
    expect(nextToggleThemeMode('light', 'dark')).toBe('system')
  })

  it('switches to light when dark was pinned and OS later turns dark', () => {
    expect(nextToggleThemeMode('dark', 'dark')).toBe('light')
  })
})
