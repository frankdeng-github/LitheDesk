import { ipcMain } from 'electron'
import { EDITOR_IPC_CHANNELS } from '@shared/contracts/editor'
import { listLocalEditorFonts } from '../font-service'

export function registerEditorIpcHandlers(): void {
  ipcMain.handle(EDITOR_IPC_CHANNELS.FONT_LIST_LOCAL, async () => {
    return listLocalEditorFonts()
  })
}
