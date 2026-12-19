import { useCallback, useEffect, useState } from 'react'

export type ThemeMode = 'system' | 'light' | 'dark'

const STORAGE_KEY = 'lithedesk-color-scheme'

function applyThemeToDocument(mode: ThemeMode): void {
  const meta = document.querySelector('meta[name="color-scheme"]')
  if (meta) {
    meta.setAttribute('content', mode === 'system' ? 'light dark' : mode)
  }
  try {
    if (mode === 'system') {
      localStorage.removeItem(STORAGE_KEY)
    } else {
      localStorage.setItem(STORAGE_KEY, mode)
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function useTheme(initialMode: ThemeMode = 'system') {
  const [theme, setThemeState] = useState<ThemeMode>(initialMode)

  useEffect(() => {
    applyThemeToDocument(theme)
  }, [theme])

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next)
    applyThemeToDocument(next)
    void window.litheDesk.updateSettings({ theme: next }).catch(() => {
      // Non-fatal: UI still reflects user's selection
    })
  }, [])

  const cycleTheme = useCallback(() => {
    const order: ThemeMode[] = ['system', 'light', 'dark']
    const next = order[(order.indexOf(theme) + 1) % order.length] ?? 'system'
    setTheme(next)
  }, [theme, setTheme])

  return {
    theme,
    setTheme,
    setThemeLocal: setThemeState,
    cycleTheme
  }
}
