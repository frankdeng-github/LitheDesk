import { useCallback, useEffect, useState } from 'react'
import type { OfflineGuardStats, StartupMetrics } from '@shared/ipc'
import type { AppBootstrapData } from './bootstrap'

interface UseAppShellOptions {
  onError: (message: string) => void
}

export function useAppShell({ onError }: UseAppShellOptions) {
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [outlineOpen, setOutlineOpen] = useState(true)
  const [offlineLock, setOfflineLock] = useState(true)
  const [offlineStats, setOfflineStats] = useState<OfflineGuardStats | null>(null)
  const [metrics, setMetrics] = useState<StartupMetrics | null>(null)

  useEffect(() => {
    const id = window.setInterval(() => {
      void window.litheDesk
        .getOfflineStats()
        .then(setOfflineStats)
        .catch(() => {})
      void window.litheDesk
        .getMetrics()
        .then(setMetrics)
        .catch(() => {})
    }, 5000)
    return () => window.clearInterval(id)
  }, [])

  const refreshOfflineStats = useCallback(async () => {
    const stats = await window.litheDesk.getOfflineStats()
    setOfflineStats(stats)
  }, [])

  const toggleOfflineLock = useCallback(async () => {
    const next = !offlineLock
    setOfflineLock(next)
    try {
      await window.litheDesk.updateSettings({ offlineLock: next })
      const stats = await window.litheDesk.getOfflineStats()
      setOfflineStats(stats)
    } catch (err) {
      onError(err instanceof Error ? err.message : '更新离线安全锁状态失败。')
    }
  }, [offlineLock, onError])

  const hydrateFromBootstrap = useCallback((data: AppBootstrapData) => {
    setOfflineLock(data.settings.offlineLock)
    setOfflineStats(data.offlineStats)
    setMetrics(data.metrics)
  }, [])

  return {
    sidebarOpen,
    setSidebarOpen,
    outlineOpen,
    setOutlineOpen,
    offlineLock,
    offlineStats,
    metrics,
    toggleOfflineLock,
    refreshOfflineStats,
    hydrateFromBootstrap
  }
}
