import { ipcRenderer, webUtils } from 'electron'
import { EDITOR_IPC_CHANNELS, type EditorApi } from '@shared/contracts/editor'

export const editorPreloadApi: EditorApi = {
  listLocalFonts: () => ipcRenderer.invoke(EDITOR_IPC_CHANNELS.FONT_LIST_LOCAL),
  getPathForFile: (file: File) => webUtils.getPathForFile(file)
}
