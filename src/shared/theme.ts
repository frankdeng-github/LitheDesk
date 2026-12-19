export type ThemeMode = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

export function resolveThemeMode(theme: ThemeMode, systemTheme: ResolvedTheme): ResolvedTheme {
  return theme === 'system' ? systemTheme : theme
}

export function nextToggleThemeMode(theme: ThemeMode, systemTheme: ResolvedTheme): ThemeMode {
  const current = resolveThemeMode(theme, systemTheme)
  const target: ResolvedTheme = current === 'dark' ? 'light' : 'dark'
  return target === systemTheme ? 'system' : target
}
