import { dialog, ipcMain } from 'electron'
import { REFERENCES_IPC_CHANNELS } from '@shared/contracts/references'
import type { IpcHandlersContext } from '../ipc-handlers'

type ReferencesIpcContext = Pick<
  IpcHandlersContext,
  'getMainWindow' | 'referenceManager'
>

export function registerReferencesIpcHandlers(ctx: ReferencesIpcContext): void {
  const { getMainWindow, referenceManager } = ctx

  ipcMain.handle(REFERENCES_IPC_CHANNELS.REF_ADD_FILES, async () => {
    const win = getMainWindow()
    const options: Electron.OpenDialogOptions = {
      title: '添加参考资料',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: '参考文档', extensions: ['docx', 'pdf', 'txt', 'md'] }]
    }
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) {
      return referenceManager.list()
    }
    return referenceManager.addPaths(result.filePaths)
  })

  ipcMain.handle(
    REFERENCES_IPC_CHANNELS.REF_ADD_PATHS,
    async (_event, paths: string[]) => {
      if (!Array.isArray(paths) || paths.length === 0) {
        return referenceManager.list()
      }
      return referenceManager.addPaths(paths)
    }
  )

  ipcMain.handle(REFERENCES_IPC_CHANNELS.REF_LIST, () => {
    return referenceManager.list()
  })

  ipcMain.handle(
    REFERENCES_IPC_CHANNELS.REF_TOGGLE,
    (_event, refId: string, enabled: boolean) => {
      return referenceManager.toggle(refId, Boolean(enabled))
    }
  )

  ipcMain.handle(REFERENCES_IPC_CHANNELS.REF_REMOVE, (_event, refId: string) => {
    return referenceManager.remove(refId)
  })

  ipcMain.handle(
    REFERENCES_IPC_CHANNELS.REF_RETRIEVE,
    (_event, query: string, budgetChars?: number) => {
      return referenceManager.retrieve(query ?? '', budgetChars)
    }
  )
}
