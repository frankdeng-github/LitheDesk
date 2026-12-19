import { session } from 'electron'
import type { OfflineGuardStats } from '@shared/ipc'
import { isUrlAllowedUnderOfflineLock } from '@shared/offline-policy'

export interface OfflineGuardController {
  getStats: () => OfflineGuardStats
  setConfig: (enabled: boolean, allowLan: boolean) => void
}

export function installOfflineGuard(
  initialEnabled: boolean,
  initialAllowLan: boolean
): OfflineGuardController {
  let enabled = initialEnabled
  let allowLan = initialAllowLan
  let blockedCount = 0
  let allowedCount = 0
  let lastBlockedUrl: string | null = null
  let lastBlockedAtMs: number | null = null

  const devRendererUrl = process.env.ELECTRON_RENDERER_URL ?? ''

  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    if (!enabled) {
      allowedCount += 1
      callback({ cancel: false })
      return
    }

    const url = details.url
    if (devRendererUrl && url.startsWith(devRendererUrl)) {
      allowedCount += 1
      callback({ cancel: false })
      return
    }

    if (isUrlAllowedUnderOfflineLock(url, { allowLan })) {
      allowedCount += 1
      callback({ cancel: false })
      return
    }

    blockedCount += 1
    lastBlockedUrl = url
    lastBlockedAtMs = Date.now()
    callback({ cancel: true })
  })

  return {
    getStats: () => ({
      enabled,
      allowLan,
      blockedCount,
      allowedCount,
      lastBlockedUrl,
      lastBlockedAtMs
    }),
    setConfig: (nextEnabled: boolean, nextAllowLan: boolean) => {
      enabled = nextEnabled
      allowLan = nextAllowLan
    }
  }
}
