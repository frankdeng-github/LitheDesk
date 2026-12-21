import { dialog, ipcMain } from 'electron'
import {
  EXPORT_IPC_CHANNELS,
  type ExportOptions,
  type ExportResult
} from '@shared/contracts/export'
import { exportToDocx, exportToPdf } from '../export-service'
import { detectSystemFonts } from '../font-service'
import type { IpcHandlersContext } from '../ipc-handlers'

type ExportIpcContext = Pick<
  IpcHandlersContext,
  'bundledFontsDir' | 'getMainWindow'
>

export function registerExportIpcHandlers(ctx: ExportIpcContext): void {
  const { bundledFontsDir, getMainWindow } = ctx

  ipcMain.handle(EXPORT_IPC_CHANNELS.EXPORT_DETECT_FONTS, async () => {
    return detectSystemFonts(bundledFontsDir)
  })

  ipcMain.handle(
    EXPORT_IPC_CHANNELS.EXPORT_DOCX,
    async (_event, options: ExportOptions): Promise<ExportResult> => {
      const win = getMainWindow()
      const baseName = (options.suggestedFileName || options.title || 'document').replace(
        /\.(md|markdown|docx|pdf)$/i,
        ''
      )
      const saveOptions: Electron.SaveDialogOptions = {
        title: '导出 Word 文档 (.docx)',
        defaultPath: `${baseName}.docx`,
        filters: [{ name: 'Word 文档', extensions: ['docx'] }]
      }
      const result = win
        ? await dialog.showSaveDialog(win, saveOptions)
        : await dialog.showSaveDialog(saveOptions)
      if (result.canceled || !result.filePath) {
        return { ok: false, canceled: true, format: 'docx', durationMs: 0 }
      }
      const outPath = result.filePath.toLowerCase().endsWith('.docx')
        ? result.filePath
        : `${result.filePath}.docx`
      return exportToDocx(options.markdown, options, outPath)
    }
  )

  ipcMain.handle(
    EXPORT_IPC_CHANNELS.EXPORT_PDF,
    async (_event, options: ExportOptions): Promise<ExportResult> => {
      const win = getMainWindow()
      const baseName = (options.suggestedFileName || options.title || 'document').replace(
        /\.(md|markdown|docx|pdf)$/i,
        ''
      )
      const saveOptions: Electron.SaveDialogOptions = {
        title: '导出 PDF 文档 (.pdf)',
        defaultPath: `${baseName}.pdf`,
        filters: [{ name: 'PDF 文档', extensions: ['pdf'] }]
      }
      const result = win
        ? await dialog.showSaveDialog(win, saveOptions)
        : await dialog.showSaveDialog(saveOptions)
      if (result.canceled || !result.filePath) {
        return { ok: false, canceled: true, format: 'pdf', durationMs: 0 }
      }
      const outPath = result.filePath.toLowerCase().endsWith('.pdf')
        ? result.filePath
        : `${result.filePath}.pdf`
      return exportToPdf(options.markdown, options, outPath, bundledFontsDir)
    }
  )
}
