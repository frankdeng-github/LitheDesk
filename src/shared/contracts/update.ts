import type {
  PackageKind,
  UpdateAssetInfo,
  UpdateCheckResult,
  UpdateCheckSource,
  UpdateDownloadProgressEvent,
  UpdateInstallResult,
  UpdateSettings
} from '../update-policy'

export type {
  PackageKind,
  UpdateAssetInfo,
  UpdateCheckResult,
  UpdateCheckSource,
  UpdateDownloadProgressEvent,
  UpdateInstallResult,
  UpdateSettings
}

export const UPDATE_IPC_CHANNELS = {
  UPDATE_GET_VERSION: 'update:get-version',
  UPDATE_CHECK: 'update:check',
  UPDATE_DOWNLOAD_START: 'update:download-start',
  UPDATE_DOWNLOAD_ABORT: 'update:download-abort',
  UPDATE_DOWNLOAD_PROGRESS: 'update:download-progress',
  UPDATE_OPEN_RELEASE_PAGE: 'update:open-release-page',
  UPDATE_REVEAL_DOWNLOADED: 'update:reveal-downloaded',
  UPDATE_LAUNCH_INSTALLER: 'update:launch-installer'
} as const

export interface UpdateApi {
  getAppVersion: () => Promise<string>
  checkForUpdates: (source: UpdateCheckSource) => Promise<UpdateCheckResult>
  downloadUpdateAsset: (asset: UpdateAssetInfo) => Promise<{ ok: boolean; error?: string }>
  abortUpdateDownload: () => Promise<void>
  onUpdateDownloadProgress: (
    callback: (event: UpdateDownloadProgressEvent) => void
  ) => () => void
  openUpdateReleasePage: (url?: string) => Promise<void>
  revealDownloadedUpdate: () => Promise<boolean>
  launchDownloadedInstaller: () => Promise<UpdateInstallResult>
}
