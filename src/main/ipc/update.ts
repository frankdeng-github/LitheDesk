import { app, ipcMain, shell } from 'electron'
import {
  UPDATE_IPC_CHANNELS,
  type UpdateAssetInfo,
  type UpdateCheckSource
} from '@shared/contracts/update'
import { RELEASES_PAGE_URL, isTrustedUpdateUrl } from '@shared/update-policy'
import type { IpcHandlersContext } from '../ipc-handlers'

type UpdateIpcContext = Pick<IpcHandlersContext, 'updateService'>

export function registerUpdateIpcHandlers(ctx: UpdateIpcContext): void {
  const { updateService } = ctx

  ipcMain.handle(UPDATE_IPC_CHANNELS.UPDATE_GET_VERSION, () => {
    return updateService.getCurrentVersion()
  })

  ipcMain.handle(
    UPDATE_IPC_CHANNELS.UPDATE_CHECK,
    async (_event, source: UpdateCheckSource) => {
      return updateService.checkForUpdates(source === 'manual' ? 'manual' : 'auto')
    }
  )

  ipcMain.handle(
    UPDATE_IPC_CHANNELS.UPDATE_DOWNLOAD_START,
    async (_event, asset: UpdateAssetInfo) => {
      return updateService.downloadAsset(asset)
    }
  )

  ipcMain.handle(UPDATE_IPC_CHANNELS.UPDATE_DOWNLOAD_ABORT, () => {
    updateService.abortDownload()
  })

  ipcMain.handle(
    UPDATE_IPC_CHANNELS.UPDATE_OPEN_RELEASE_PAGE,
    async (_event, url?: string) => {
      const target =
        typeof url === 'string' && isTrustedUpdateUrl(url) ? url : RELEASES_PAGE_URL
      await shell.openExternal(target)
    }
  )

  ipcMain.handle(UPDATE_IPC_CHANNELS.UPDATE_REVEAL_DOWNLOADED, () => {
    const last = updateService.getLastDownloaded()
    if (!last) return false
    shell.showItemInFolder(last.path)
    return true
  })

  ipcMain.handle(UPDATE_IPC_CHANNELS.UPDATE_LAUNCH_INSTALLER, async () => {
    return updateService.installDownloadedUpdate({
      onRelaunch: (execPath) => {
        app.relaunch({ execPath })
        app.exit(0)
      },
      onQuit: () => {
        app.quit()
      }
    })
  })
}
