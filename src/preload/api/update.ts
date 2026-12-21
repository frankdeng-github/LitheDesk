import { ipcRenderer } from 'electron'
import {
  UPDATE_IPC_CHANNELS,
  type UpdateApi,
  type UpdateAssetInfo,
  type UpdateCheckSource,
  type UpdateDownloadProgressEvent
} from '@shared/contracts/update'

export const updatePreloadApi: UpdateApi = {
  getAppVersion: () => ipcRenderer.invoke(UPDATE_IPC_CHANNELS.UPDATE_GET_VERSION),
  checkForUpdates: (source: UpdateCheckSource) =>
    ipcRenderer.invoke(UPDATE_IPC_CHANNELS.UPDATE_CHECK, source),
  downloadUpdateAsset: (asset: UpdateAssetInfo) =>
    ipcRenderer.invoke(UPDATE_IPC_CHANNELS.UPDATE_DOWNLOAD_START, asset),
  abortUpdateDownload: () => ipcRenderer.invoke(UPDATE_IPC_CHANNELS.UPDATE_DOWNLOAD_ABORT),
  onUpdateDownloadProgress: (callback: (event: UpdateDownloadProgressEvent) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: UpdateDownloadProgressEvent
    ) => {
      callback(payload)
    }
    ipcRenderer.on(UPDATE_IPC_CHANNELS.UPDATE_DOWNLOAD_PROGRESS, listener)
    return () => {
      ipcRenderer.removeListener(UPDATE_IPC_CHANNELS.UPDATE_DOWNLOAD_PROGRESS, listener)
    }
  },
  openUpdateReleasePage: (url?: string) =>
    ipcRenderer.invoke(UPDATE_IPC_CHANNELS.UPDATE_OPEN_RELEASE_PAGE, url),
  revealDownloadedUpdate: () =>
    ipcRenderer.invoke(UPDATE_IPC_CHANNELS.UPDATE_REVEAL_DOWNLOADED),
  launchDownloadedInstaller: () =>
    ipcRenderer.invoke(UPDATE_IPC_CHANNELS.UPDATE_LAUNCH_INSTALLER)
}
