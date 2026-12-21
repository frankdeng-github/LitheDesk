import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  UpdateAssetInfo,
  UpdateCheckResult,
  UpdateDownloadProgressEvent,
  UpdateSettings
} from '@shared/ipc'

export interface UseAppUpdateOptions {
  flushPendingSave: () => Promise<boolean>
  onError: (message: string) => void
  onInfo: (message: string) => void
}

export function useAppUpdate({ flushPendingSave, onError, onInfo }: UseAppUpdateOptions) {
  const [appVersion, setAppVersion] = useState('')
  const [updateSettings, setUpdateSettings] = useState<UpdateSettings | null>(null)
  const [updateModalOpen, setUpdateModalOpen] = useState(false)
  const [updateChecking, setUpdateChecking] = useState(false)
  const [updateInstalling, setUpdateInstalling] = useState(false)
  const [updateInstallError, setUpdateInstallError] = useState<string | null>(null)
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null)
  const [updateDownloadProgress, setUpdateDownloadProgress] =
    useState<UpdateDownloadProgressEvent | null>(null)
  const autoCheckedRef = useRef(false)

  const hydrateFromBootstrap = useCallback(
    (input: { appVersion: string; offlineLock: boolean; update: UpdateSettings | null }) => {
      setAppVersion(input.appVersion)
      setUpdateSettings(input.update)
      if (
        !autoCheckedRef.current &&
        !input.offlineLock &&
        input.update?.autoCheckOnStartup
      ) {
        autoCheckedRef.current = true
        window.setTimeout(() => {
          void window.litheDesk
            .checkForUpdates('auto')
            .then((res) => {
              if (
                res.status === 'update-available' &&
                res.latestVersion &&
                res.latestVersion !== input.update?.ignoredVersion
              ) {
                setUpdateResult(res)
                setUpdateModalOpen(true)
              }
            })
            .catch(() => {})
        }, 2000)
      }
    },
    []
  )

  useEffect(() => {
    return window.litheDesk.onUpdateDownloadProgress((event) => {
      setUpdateDownloadProgress(event)
    })
  }, [])

  const handleManualCheckUpdates = useCallback(async () => {
    setUpdateModalOpen(true)
    setUpdateChecking(true)
    setUpdateInstalling(false)
    setUpdateInstallError(null)
    setUpdateDownloadProgress(null)
    try {
      const res = await window.litheDesk.checkForUpdates('manual')
      setUpdateResult(res)
    } catch {
      setUpdateResult({
        status: 'error',
        currentVersion: appVersion,
        error: '检查更新失败，请稍后重试。'
      })
    } finally {
      setUpdateChecking(false)
    }
  }, [appVersion])

  const handleToggleAutoCheckUpdates = useCallback(
    (enabled: boolean) => {
      const next: UpdateSettings = {
        autoCheckOnStartup: enabled,
        ignoredVersion: updateSettings?.ignoredVersion ?? null
      }
      setUpdateSettings(next)
      void window.litheDesk.updateSettings({ update: next }).catch((err) => {
        onError(err instanceof Error ? err.message : '保存更新设置失败。')
      })
    },
    [onError, updateSettings]
  )

  const handleIgnoreUpdateVersion = useCallback(
    (version: string) => {
      const next: UpdateSettings = {
        autoCheckOnStartup: updateSettings?.autoCheckOnStartup ?? true,
        ignoredVersion: version
      }
      setUpdateSettings(next)
      setUpdateModalOpen(false)
      void window.litheDesk.updateSettings({ update: next }).catch(() => {})
      onInfo(`已忽略版本 v${version}，后续仍可通过「视图 → 检查更新…」手动检查。`)
    },
    [onInfo, updateSettings]
  )

  const handleStartUpdateDownload = useCallback((asset: UpdateAssetInfo) => {
    setUpdateInstalling(false)
    setUpdateInstallError(null)
    setUpdateDownloadProgress({
      state: 'downloading',
      fileName: asset.name,
      downloadedBytes: 0,
      totalBytes: asset.sizeBytes,
      packageKind: asset.kind
    })
    void window.litheDesk.downloadUpdateAsset(asset).catch(() => {})
  }, [])

  const handleInstallDownloadedUpdate = useCallback(async () => {
    await flushPendingSave()
    setUpdateInstalling(true)
    setUpdateInstallError(null)
    try {
      const res = await window.litheDesk.launchDownloadedInstaller()
      if (!res.ok) {
        setUpdateInstalling(false)
        setUpdateInstallError(res.error || '覆盖安装失败，请重试或展开下方手动命令。')
      }
    } catch (err) {
      setUpdateInstalling(false)
      setUpdateInstallError(
        err instanceof Error ? err.message : '覆盖安装失败，请重试或展开下方手动命令。'
      )
    }
  }, [flushPendingSave])

  return {
    appVersion,
    updateSettings,
    updateModalOpen,
    setUpdateModalOpen,
    updateChecking,
    updateInstalling,
    updateInstallError,
    updateResult,
    updateDownloadProgress,
    hydrateFromBootstrap,
    handleManualCheckUpdates,
    handleToggleAutoCheckUpdates,
    handleIgnoreUpdateVersion,
    handleStartUpdateDownload,
    handleInstallDownloadedUpdate
  }
}
