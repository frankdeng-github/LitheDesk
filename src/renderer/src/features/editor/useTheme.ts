import { useCallback, useEffect, useState } from 'react'
import {
  nextToggleThemeMode,
  resolveThemeMode,
  type ResolvedTheme,
  type ThemeMode
} from '@shared/theme'

export { nextToggleThemeMode, resolveThemeMode, type ResolvedTheme, type ThemeMode }

const STORAGE_KEY = 'lithedesk-color-scheme'

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light'
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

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
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(getSystemTheme)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (event: MediaQueryListEvent) => {
      setSystemTheme(event.matches ? 'dark' : 'light')
    }
    setSystemTheme(mq.matches ? 'dark' : 'light')
    mq.addEventListener('change', onChange)
    return () => {
      mq.removeEventListener('change', onChange)
    }
  }, [])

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

  const toggleTheme = useCallback(() => {
    setTheme(nextToggleThemeMode(theme, systemTheme))
  }, [theme, systemTheme, setTheme])

  const resolvedTheme = resolveThemeMode(theme, systemTheme)

  return {
    theme,
    resolvedTheme,
    setTheme,
    setThemeLocal: setThemeState,
    toggleTheme
  }
}
