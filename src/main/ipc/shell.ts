import { ipcMain } from 'electron'
import { SHELL_IPC_CHANNELS, type AppSettings } from '@shared/contracts/shell'
import type { IpcHandlersContext } from '../ipc-handlers'
import { loadAppSettings, updateAppSettings } from '../metadata-store'

type ShellIpcContext = Pick<
  IpcHandlersContext,
  'userDataDir' | 'offlineGuard' | 'metrics' | 'onEditorReady'
>

export function registerShellIpcHandlers(ctx: ShellIpcContext): void {
  const { userDataDir, offlineGuard, metrics } = ctx

  ipcMain.handle(SHELL_IPC_CHANNELS.GET_SETTINGS, async () => {
    return loadAppSettings(userDataDir)
  })

  ipcMain.handle(
    SHELL_IPC_CHANNELS.UPDATE_SETTINGS,
    async (_event, patch: Partial<AppSettings>) => {
      const updated = await updateAppSettings(userDataDir, patch)
      offlineGuard.setConfig(updated.offlineLock, updated.allowLan)
      return updated
    }
  )

  ipcMain.handle(SHELL_IPC_CHANNELS.GET_OFFLINE_STATS, () => {
    return offlineGuard.getStats()
  })

  ipcMain.handle(SHELL_IPC_CHANNELS.REPORT_EDITOR_READY, () => {
    if (metrics.editorReadyMs === null) {
      metrics.editorReadyMs = Date.now()
      metrics.coldStartMs = Math.max(0, metrics.editorReadyMs - metrics.appStartMs)
      metrics.rssBytes = process.memoryUsage().rss
      ctx.onEditorReady()
    }
  })

  ipcMain.handle(SHELL_IPC_CHANNELS.GET_METRICS, () => {
    metrics.rssBytes = process.memoryUsage().rss
    return { ...metrics }
  })
}
