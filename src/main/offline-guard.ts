import { session } from 'electron'
import type { OfflineGuardStats } from '@shared/ipc'
import { isUrlAllowedUnderOfflineLock } from '@shared/offline-policy'

export interface OfflineUrlCheckResult {
  allowed: boolean
  reason?: string
}

export interface OfflineGuardController {
  getStats: () => OfflineGuardStats
  setConfig: (enabled: boolean, allowLan: boolean) => void
  checkUrl: (url: string) => OfflineUrlCheckResult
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

  const checkUrl = (url: string): OfflineUrlCheckResult => {
    if (!enabled) {
      allowedCount += 1
      return { allowed: true }
    }

    if (devRendererUrl && url.startsWith(devRendererUrl)) {
      allowedCount += 1
      return { allowed: true }
    }

    if (isUrlAllowedUnderOfflineLock(url, { allowLan })) {
      allowedCount += 1
      return { allowed: true }
    }

    blockedCount += 1
    lastBlockedUrl = url
    lastBlockedAtMs = Date.now()
    return {
      allowed: false,
      reason: '纯离线锁已开启，已拦截非本地外部网络请求'
    }
  }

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
    },
    checkUrl
  }
}
