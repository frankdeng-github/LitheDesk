import { useCallback, useState } from 'react'
import type { ExportSettings } from '@shared/ipc'

export function useExportFeature() {
  const [exportSettings, setExportSettings] = useState<ExportSettings | null>(null)
  const [exportOpen, setExportOpen] = useState(false)

  const hydrateFromBootstrap = useCallback((settings: ExportSettings) => {
    setExportSettings(settings)
  }, [])

  const openExport = useCallback(() => {
    setExportOpen(true)
  }, [])

  const closeExport = useCallback(() => {
    setExportOpen(false)
  }, [])

  return {
    exportSettings,
    exportOpen,
    openExport,
    closeExport,
    hydrateFromBootstrap
  }
}
