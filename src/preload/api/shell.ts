import { ipcRenderer } from 'electron'
import {
  SHELL_IPC_CHANNELS,
  type AppSettings,
  type MenuCommand,
  type ShellApi
} from '@shared/contracts/shell'

export const shellPreloadApi: ShellApi = {
  getSettings: () => ipcRenderer.invoke(SHELL_IPC_CHANNELS.GET_SETTINGS),
  updateSettings: (patch: Partial<AppSettings>) =>
    ipcRenderer.invoke(SHELL_IPC_CHANNELS.UPDATE_SETTINGS, patch),
  getOfflineStats: () => ipcRenderer.invoke(SHELL_IPC_CHANNELS.GET_OFFLINE_STATS),
  reportEditorReady: () => ipcRenderer.invoke(SHELL_IPC_CHANNELS.REPORT_EDITOR_READY),
  getMetrics: () => ipcRenderer.invoke(SHELL_IPC_CHANNELS.GET_METRICS),
  onMenuCommand: (callback: (command: MenuCommand) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, command: MenuCommand) => {
      callback(command)
    }
    ipcRenderer.on(SHELL_IPC_CHANNELS.MENU_COMMAND, listener)
    return () => {
      ipcRenderer.removeListener(SHELL_IPC_CHANNELS.MENU_COMMAND, listener)
    }
  }
}
